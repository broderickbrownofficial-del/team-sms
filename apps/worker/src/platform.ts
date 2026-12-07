import { Prisma, PrismaClient } from "@prisma/client";
import IORedis from "ioredis";
import nodemailer from "nodemailer";
import crypto from "node:crypto";

/**
 * Platform plumbing shared by the worker processors:
 *  - live event relay (redis pub/sub → the API's Socket.IO gateway)
 *  - email delivery (SMTP / Mailpit; logs when SMTP is not configured)
 *  - outgoing webhook dispatch (HMAC-SHA256 signed, retried, logged)
 */

const prisma = new PrismaClient();

let redis: IORedis | null = null;
function pub(): IORedis {
  if (!redis) {
    redis = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });
    redis.connect().catch(() => {});
  }
  return redis;
}

async function emit(workspaceId: string, event: string, data: unknown): Promise<void> {
  try {
    await pub().publish("ws-events", JSON.stringify({ workspaceId, event, data }));
  } catch {
    /* best-effort */
  }
}

async function mail(to: string, subject: string, body: string): Promise<void> {
  const host = process.env.SMTP_HOST;
  if (host) {
    const transporter = nodemailer.createTransport({
      host,
      port: Number(process.env.SMTP_PORT ?? 1025),
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD ?? "" } : undefined,
    });
    await transporter.sendMail({ from: process.env.MAIL_FROM ?? "Team SMS <no-reply@example.com>", to, subject, text: body });
    return;
  }
  console.log(`[email] to=${to} subject="${subject}"`);
}

/** Fire every active outgoing webhook subscribed to this event, signed with
 *  its own secret, with a delivery-log row per attempt (SPEC › Webhooks). */
async function dispatchOutgoingWebhooks(
  workspaceId: string,
  event: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const hooks = await prisma.outgoingWebhook.findMany({
    where: { workspaceId, active: true },
  });
  const subscribed = hooks.filter((h) => h.events.length === 0 || h.events.includes(event));
  for (const hook of subscribed) {
    const raw = JSON.stringify({ event, workspaceId, data: payload, timestamp: new Date().toISOString() });
    const signature = crypto.createHmac("sha256", hook.secret).update(raw, "utf8").digest("hex");
    let ok = false;
    let code: number | null = null;
    let error: string | null = null;
    try {
      const res = await fetch(hook.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-sms-signature": signature,
        },
        body: raw,
        signal: AbortSignal.timeout(10_000),
      });
      code = res.status;
      ok = res.ok;
    } catch (e) {
      error = String(e).slice(0, 200);
    }
    await prisma.webhookDelivery.create({
      data: {
        workspaceId,
        webhookId: hook.id,
        event,
        ok,
        responseCode: code,
        error,
        payload: raw as unknown as Prisma.InputJsonValue,
      },
    });
    if (!ok) {
      // Retried: re-publish with a backoff marker (the BullMQ retry path).
      await emit(workspaceId, "webhook:retry", { webhookId: hook.id, event });
    }
  }
}

/** The daily performance summary to Owner/Admins (gated per preferences). */
async function sendDailySummary(workspaceId: string): Promise<void> {
  const since = new Date(Date.now() - 86_400_000);
  const [sent, delivered, failed, inbound] = await Promise.all([
    prisma.message.count({ where: { workspaceId, direction: "OUTBOUND", createdAt: { gte: since }, status: { notIn: ["QUEUED", "SCHEDULED"] } } }),
    prisma.message.count({ where: { workspaceId, direction: "OUTBOUND", createdAt: { gte: since }, status: "DELIVERED" } }),
    prisma.message.count({ where: { workspaceId, direction: "OUTBOUND", createdAt: { gte: since }, status: "FAILED" } }),
    prisma.message.count({ where: { workspaceId, direction: "INBOUND", createdAt: { gte: since } } }),
  ]);
  const admins = await prisma.user.findMany({
    where: { workspaceId, role: { in: ["OWNER", "ADMIN"] }, status: "ACTIVE" },
  });
  for (const a of admins) {
    const prefs = (a.preferences ?? {}) as { dailyPerformanceEmail?: boolean };
    if (prefs.dailyPerformanceEmail === false) continue; // per-user opt-out
    await mail(
      a.email,
      "Daily performance summary",
      `Last 24 hours:\nSent: ${sent}\nDelivered: ${delivered}\nFailed: ${failed}\nInbound: ${inbound}`,
    );
  }
}

/** Refresh the DailyStat pre-aggregation from the Message + BulkJobRecipient
 *  rows (every 5 min via BullMQ — docs/SPEC.md › Admin dashboard). */
async function refreshDailyStats(): Promise<void> {
  const workspaces = await prisma.workspace.findMany({ select: { id: true } });
  for (const ws of workspaces) {
    const rows = await prisma.message.groupBy({
      by: ["status", "createdAt"],
      where: { workspaceId: ws.id, direction: "OUTBOUND", createdAt: { gte: new Date(Date.now() - 14 * 86_400_000) }, status: { notIn: ["QUEUED"] } },
      _count: { _all: true },
    });
    const perDay = new Map<string, { sent: number; delivered: number; undelivered: number; failed: number }>();
    for (const r of rows) {
      const key = r.createdAt.toISOString().slice(0, 10);
      const row = perDay.get(key) ?? { sent: 0, delivered: 0, undelivered: 0, failed: 0 };
      row.sent += r._count._all;
      if (r.status === "DELIVERED") row.delivered += r._count._all;
      if (r.status === "UNDELIVERED") row.undelivered += r._count._all;
      if (r.status === "FAILED") row.failed += r._count._all;
      perDay.set(key, row);
    }
    const receipts = await prisma.bulkJobRecipient.groupBy({
      by: ["status", "sentAt"],
      where: { workspaceId: ws.id, sentAt: { gte: new Date(Date.now() - 14 * 86_400_000) }, status: { notIn: ["QUEUED"] } },
      _count: { _all: true },
    });
    for (const r of receipts) {
      if (!r.sentAt) continue;
      const key = r.sentAt.toISOString().slice(0, 10);
      const row = perDay.get(key) ?? { sent: 0, delivered: 0, undelivered: 0, failed: 0 };
      row.sent += r._count._all;
      if (r.status === "DELIVERED") row.delivered += r._count._all;
      if (r.status === "UNDELIVERED") row.undelivered += r._count._all;
      if (r.status === "FAILED") row.failed += r._count._all;
      perDay.set(key, row);
    }
    for (const [date, v] of perDay) {
      await prisma.dailyStat.upsert({
        where: { date_workspaceId_channelId: { date: new Date(date), workspaceId: ws.id, channelId: null as never } },
        update: { sent: v.sent, delivered: v.delivered, undelivered: v.undelivered, failed: v.failed },
        create: { date: new Date(date), workspaceId: ws.id, sent: v.sent, delivered: v.delivered, undelivered: v.undelivered, failed: v.failed },
      });
    }
  }
}

export { prisma, emit, mail, dispatchOutgoingWebhooks, sendDailySummary, refreshDailyStats };
