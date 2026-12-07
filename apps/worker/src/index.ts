import "dotenv/config";
import { initErrorTracking } from "./error-tracking";

initErrorTracking();
import { Job, Queue, Worker } from "bullmq";
import IORedis from "ioredis";
import { QUEUES, type BulkJobData, type OutboundJobData } from "@sms/shared";
import { processWebhookEvent } from "./process-webhook";
import { processImportJob } from "./process-import";
import { sendOutboundMessage } from "./send-outbound";
import { processBulkJobChunk, resumeInterruptedBulkJobs } from "./process-bulk";
import { mail, prisma, refreshDailyStats, sendDailySummary } from "./platform";

/**
 * Background worker in its own container, so bulk sends survive restarts and
 * browser closes. Processors fill in as build steps land:
 *   - webhook-events: inbound messages + delivery receipts  [channels step]
 *   - outbound-messages: single sends (compose / auto actions) [step 6-7]
 *   - bulk-jobs: bulk send fan-out with throttling and pause    [step 8]
 *   - email: notifications via SMTP/Mailpit                     [step 10]
 */

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
const bulkQueue = new Queue(QUEUES.bulk, { connection });

function log(queue: string, job: Job): void {
  console.log(`[${new Date().toISOString()}] ${queue} job ${job.id} received:`, job.data);
}

new Worker<{ eventId: string }>(
  "webhook-events",
  async (job) => {
    log("webhook-events", job);
    await processWebhookEvent(job.data.eventId);
  },
  { connection },
);

new Worker<{ importJobId: string }>(
  "contact-imports",
  async (job) => {
    log("contact-imports", job);
    await processImportJob(job.data.importJobId);
  },
  { connection },
);

new Worker<{ messageId: string; idempotencyKey: string }>(
  QUEUES.outbound,
  async (job) => {
    log(QUEUES.outbound, job);
    await sendOutboundMessage(job.data.messageId, job.data.idempotencyKey);
  },
  { connection },
);

new Worker<BulkJobData>(
  QUEUES.bulk,
  async (job) => {
    log(QUEUES.bulk, job);
    await processBulkJobChunk(job.data.jobId);
  },
  { connection },
);

// Notifications: campaign emails + the daily performance summary.
new Worker<import("@sms/shared").EmailJobData>(
  QUEUES.email,
  async (job) => {
    log(QUEUES.email, job);
    await mail(job.data.to, job.data.subject, job.data.body);
  },
  { connection },
);

// The daily summary: a repeatable job at 08:00 UTC, deduped by its jobId.
const summaryQueue = new Queue(QUEUES.maintenance, { connection });
summaryQueue
  .add(
    "daily-summary",
    {},
    { repeat: { pattern: "0 8 * * *" }, jobId: "daily-summary" },
  )
  .catch(() => {});
new Worker(QUEUES.maintenance, async (job) => {
  if (job.name === "daily-stats") {
    await refreshDailyStats().catch((e) => console.error("daily stats refresh failed:", e));
    return;
  }
  const workspaces = await prisma.workspace.findMany({ select: { id: true } });
  for (const ws of workspaces) {
    await sendDailySummary(ws.id).catch((e) => console.error("daily summary failed:", e));
  }
}, { connection });

// Pre-aggregate the admin dashboard numbers every 5 minutes (SPEC › Admin dashboard).
summaryQueue
  .add("daily-stats", {}, { repeat: { pattern: "*/5 * * * *" }, jobId: "daily-stats" })
  .catch(() => {});

// Jobs survive restarts: resume RUNNING + due-SCHEDULED campaigns at boot.
resumeInterruptedBulkJobs().catch((e) => console.error("resume failed:", e));
// The first paint of the admin chart, before the 5-min repeatable kicks in.
refreshDailyStats().catch((e) => console.error("boot stats refresh failed:", e));

// Continuations (chunk re-enqueues + window waits) ride a tiny relay channel
// on its OWN connection — a subscribed connection can't run BullMQ's blocking commands.
const continuationSub = new IORedis(redisUrl, { maxRetriesPerRequest: null });
continuationSub.subscribe("bulk-continue");
continuationSub.on("message", (_channel: string, message: string) => {
  try {
    const { jobId, delay } = JSON.parse(message) as { jobId: string; delay: number };
    setTimeout(() => {
      void bulkQueue.add("fanout", { jobId }, { attempts: 3 }).catch(() => {});
    }, delay);
  } catch {
    /* ignore */
  }
});

console.log("Worker connected to", redisUrl);
console.log("Queues: webhook-events,", Object.values(QUEUES).join(", "));

async function shutdown() {
  console.log("Worker shutting down…");
  await connection.quit();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
