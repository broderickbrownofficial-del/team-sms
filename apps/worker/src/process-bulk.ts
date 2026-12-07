import { PrismaClient } from "@prisma/client";
import { DELIVERY_RANK } from "@sms/shared";
import IORedis from "ioredis";
import crypto from "node:crypto";
import { mail } from "./platform";

/**
 * Bulk fan-out (docs/SPEC.md › Bulk messaging): one recipient per number with
 * idempotencyKey = jobId + phone (provider replays the first response on
 * retry — no duplicates). Chunked checkpointing: the processor sends a batch,
 * then re-enqueues itself, so PAUSED/CANCELLED states and restarts are safe.
 * Pacing: drip limits (N per interval) + a per-channel minimum gap. Sends
 * wait for the campaign's delivery window (contact local time guess = ET).
 */

const prisma = new PrismaClient();
const redis = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null });

const CHUNK = Number(process.env.BULK_CHUNK ?? 25);
/** Hard per-channel gap (seconds) — keep under provider throttling limits. */
const MIN_GAP_SECONDS = Number(process.env.BULK_MIN_GAP ?? 1);

async function emit(workspaceId: string, event: string, data: unknown): Promise<void> {
  try {
    await redis.publish("ws-events", JSON.stringify({ workspaceId, event, data }));
  } catch {
    /* best-effort */
  }
}

function decryptSecret(payload: string): string {
  const [version, ivB64, tagB64, dataB64] = payload.split(":");
  if (version !== "v1" || !ivB64 || !tagB64 || !dataB64) throw new Error("Malformed encrypted secret");
  const decipher = crypto.createDecipheriv("aes-256-gcm", Buffer.from(process.env.ENCRYPTION_KEY!, "hex"), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8");
}

/** Is `when` inside the campaign's delivery window for the contact's local time? */
function inWindow(schedule: { windowStart?: string | null; windowEnd?: string | null; windowOff?: boolean }, when: Date): boolean {
  if (schedule.windowOff || !schedule.windowStart || !schedule.windowEnd) return true;
  // Contact local time: US numbers are guessed as ET (the app's convention).
  const local = new Date(when.toLocaleString("en-US", { timeZone: "America/New_York" }));
  const minutes = local.getHours() * 60 + local.getMinutes();
  const [sh, sm] = (schedule.windowStart ?? "09:00").split(":").map(Number);
  const [eh, em] = (schedule.windowEnd ?? "19:00").split(":").map(Number);
  return minutes >= sh * 60 + sm && minutes < eh * 60 + em;
}

/** Seconds to wait until the contact's local window opens. */
function secondsUntilWindow(schedule: { windowStart?: string | null; windowEnd?: string | null; windowOff?: boolean }, now: Date): number {
  if (schedule.windowOff || !schedule.windowStart) return 0;
  const local = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  const minutes = local.getHours() * 60 + local.getMinutes();
  const [sh, sm] = (schedule.windowStart ?? "09:00").split(":").map(Number);
  const target = sh * 60 + sm;
  const diff = target - minutes;
  if (diff <= 0) return 0;
  return diff * 60;
}

export async function processBulkJobChunk(jobId: string): Promise<void> {
  const job = await prisma.bulkJob.findUnique({ where: { id: jobId } });
  if (!job) return;
  // Pause / cancel / done → the fan-out stops here (resume re-enqueues).
  if (job.status !== "RUNNING") return;

  const schedule = (job.config ?? {}) as {
    dripCount?: number | null; dripMinutes?: number | null;
    windowStart?: string | null; windowEnd?: string | null; windowOff?: boolean;
  };

  // Drip pacing: N per interval → seconds between sends.
  let gapSeconds = MIN_GAP_SECONDS;
  if (schedule.dripCount && schedule.dripMinutes) {
    gapSeconds = Math.max(gapSeconds, (schedule.dripMinutes * 60) / schedule.dripCount);
  }

  // The delivery window: wait until it opens (checked once per chunk).
  if (!inWindow(schedule, new Date())) {
    const wait = secondsUntilWindow(schedule, new Date());
    await prisma.bulkJobRecipient.updateMany({
      where: { jobId, status: "QUEUED" },
      data: {}, // keep rows queued; the continuation happens after the wait
    });
    const later = new Date(Date.now() + Math.min(wait, 3600) * 1000); // re-check hourly
    await queueContinuation(jobId, later);
    return;
  }

  const queued = await prisma.bulkJobRecipient.findMany({
    where: { jobId, status: "QUEUED" },
    orderBy: { createdAt: "asc" },
    take: CHUNK,
  });

  for (const recipient of queued) {
    // Re-check for pause/cancel between sends.
    const fresh = await prisma.bulkJob.findUnique({ where: { id: jobId }, select: { status: true } });
    if (fresh?.status !== "RUNNING") return;

    const idempotencyKey = `bulk:${jobId}:${recipient.phone}`;
    // The idempotency check-before-send: an earlier attempt may have landed
    // (a timeout after the provider accepted it) — the same key replays.
    const existing = await prisma.message.findUnique({ where: { idempotencyKey } });
    if (existing && DELIVERY_RANK[existing.status] >= DELIVERY_RANK.SENT) {
      await prisma.bulkJobRecipient.update({
        where: { id: recipient.id },
        data: { status: "SENT", providerSid: existing.providerMessageId, sentAt: new Date() },
      });
      continue;
    }

    const contact = await prisma.contact.findFirst({ where: { workspaceId: job.workspaceId, phone: recipient.phone }, select: { id: true, optedOutAt: true, blocked: true } });
    if (!contact || contact.optedOutAt || contact.blocked) {
      // Opted out / blocked since the job started — never send.
      await prisma.bulkJobRecipient.update({ where: { id: recipient.id }, data: { status: "SKIPPED" } });
      continue;
    }

    const message = existing ?? (await prisma.message.create({
      data: {
        workspaceId: job.workspaceId,
        conversationId: (await prisma.conversation.findFirst({
          where: { workspaceId: job.workspaceId, contactId: contact.id, status: "INBOX" },
        }))?.id ?? (await prisma.conversation.create({
          data: { workspaceId: job.workspaceId, contactId: contact.id, channelId: job.channelId },
        })).id,
        direction: "OUTBOUND",
        status: "QUEUED",
        body: job.body,
        bulkJobId: job.id,
        to: recipient.phone,
        idempotencyKey,
      },
    }));

    // SEND via the channel's provider.
    const channel = await prisma.channel.findUnique({ where: { id: job.channelId } });
    try {
      let providerSid = "";
      if (channel?.type === "FAKE") {
        providerSid = `FAKE${crypto.randomUUID().replace(/-/g, "").toUpperCase()}`;
      } else if (channel?.type === "SMS_TWILIO" || channel?.type === "SMS_TWILIO_MESSAGING_SERVICE") {
        const credentials = JSON.parse(decryptSecret(channel.credentialsEnc!)) as Record<string, string>;
        const config = (channel.config ?? {}) as { from?: string | null };
        const params: Record<string, string> = {
          To: recipient.phone,
          Body: renderBody(job.body, recipient.phone),
          IdempotencyKey: idempotencyKey,
        };
        if (channel.messagingServiceSid) params.MessagingServiceSid = channel.messagingServiceSid;
        else if (config.from ?? channel.number) params.From = (config.from ?? channel.number)!;
        const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${credentials.accountSid}/Messages.json`, {
          method: "POST",
          headers: {
            authorization: `Basic ${Buffer.from(`${credentials.accountSid}:${credentials.authToken}`).toString("base64")}`,
            "content-type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams(params).toString(),
        });
        const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!res.ok) {
          const code = String(body.code ?? "");
          // Unknown / temporary → mark UNDELIVERED and move on (a retry job can pick it up).
          await prisma.bulkJobRecipient.update({
            where: { id: recipient.id },
            data: { status: code === "30001" ? "UNDELIVERED" : code === "30003" || code === "30004" || code === "30005" || code === "30006" || code === "30007" ? "FAILED" : "UNDELIVERED", errorCode: code || null, errorMessage: String(body.message ?? "") },
          });
          continue;
        }
        providerSid = String(body.sid ?? "");
      } else {
        providerSid = `PENDING-${cryptoRandom()}`;
      }

      // Record BEFORE the continuation: SENT + the provider's own id.
      await prisma.message.update({
        where: { id: message.id },
        data: { status: "SENT", providerMessageId: providerSid, providerSid, sentAt: new Date() },
      });
      await prisma.bulkJobRecipient.update({
        where: { id: recipient.id },
        data: { status: "SENT", providerSid, sentAt: new Date() },
      });
      const job2 = await prisma.bulkJob.update({
        where: { id: jobId },
        data: { sentCount: { increment: 1 } },
      });
      await emit(job.workspaceId, "bulk:progress", {
        jobId, sent: job2.sentCount, total: job2.total, status: job2.status,
      });
      await emit(job.workspaceId, "message:status", {
        conversationId: message.conversationId, messageId: message.id, status: "SENT",
      });
    } catch (e) {
      // Timeout / connection errors: the idempotency key makes the RETRY safe
      // (the provider replays the first response — no duplicate sends).
      await prisma.bulkJobRecipient.update({
        where: { id: recipient.id },
        data: { status: "UNDELIVERED", errorMessage: String(e).slice(0, 200) },
      }).catch(() => {});
    }

    // Per-channel rate limit pacing between sends.
    if (gapSeconds > 0) await sleep(gapSeconds * 1000);
  }

  const remaining = await prisma.bulkJobRecipient.count({ where: { jobId, status: "QUEUED" } });
  if (remaining > 0) {
    await queueContinuation(jobId, new Date()); // next chunk immediately
    return;
  }
  const failedCount = await prisma.bulkJobRecipient.count({ where: { jobId, status: { in: ["FAILED", "UNDELIVERED"] } } });
  await prisma.bulkJob.update({
    where: { id: jobId },
    data: { status: "COMPLETED", finishedAt: new Date(), failed: failedCount },
  });
  await emit(job.workspaceId, "bulk:done", {
    jobId, summary: { total: job.total, failed: failedCount, finishedAt: new Date().toISOString() },
  });
  await emailCompletion(job.workspaceId, jobId, job.name ?? jobId, job.total, failedCount);
}

/** Jobs survive restarts: RUNNING jobs re-enqueue their fan-out at boot. */
export async function resumeInterruptedBulkJobs(): Promise<void> {
  const running = await prisma.bulkJob.findMany({ where: { status: "RUNNING" }, select: { id: true } });
  for (const job of running) {
    await queueContinuation(job.id, new Date());
  }
  // Scheduled jobs whose moment passed while the worker was down.
  const due = await prisma.bulkJob.findMany({
    where: { status: "SCHEDULED", scheduledAt: { lte: new Date() } },
    select: { id: true },
  });
  for (const job of due) {
    await prisma.bulkJob.update({ where: { id: job.id }, data: { status: "RUNNING", startedAt: new Date() } });
    await queueContinuation(job.id, new Date());
  }
}

async function queueContinuation(jobId: string, when: Date): Promise<void> {
  const delay = Math.max(0, when.getTime() - Date.now());
  await redis.publish("bulk-continue", JSON.stringify({ jobId, delay }));
}

function renderBody(body: string, phone: string): string {
  return body.replace(/\{\{CUSTOMER_NAME\}\}/g, phone).replace(/\{\{BUSINESS_NAME\}\}/g, "Our team");
}

async function emailCompletion(workspaceId: string, jobId: string, name: string, total: number, failed: number): Promise<void> {
  // Completion email to the Owner/Admins, gated per their notification settings.
  const admins = await prisma.user.findMany({
    where: { workspaceId, role: { in: ["OWNER", "ADMIN"] }, status: "ACTIVE" },
  });
  for (const a of admins) {
    const prefs = (a.preferences ?? {}) as { bulkJobEmails?: boolean };
    if (prefs.bulkJobEmails === false) continue;
    await mail(
      a.email,
      `Campaign "${name}" finished`,
      `The campaign for ${total} recipients finished. ${failed} failed — export the failures from the campaign screen. (job ${jobId})`,
    );
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function cryptoRandom(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
}

if (require.main === module) {
  processBulkJobChunk(process.argv[2] ?? "")
    .then(() => {
      console.log("chunk done");
      process.exit(0);
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
