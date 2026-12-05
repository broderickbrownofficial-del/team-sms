import "dotenv/config";
import { Job, Worker } from "bullmq";
import IORedis from "ioredis";
import { QUEUES, type BulkJobData, type OutboundJobData } from "@sms/shared";
import { processWebhookEvent } from "./process-webhook";
import { processImportJob } from "./process-import";
import { sendOutboundMessage } from "./send-outbound";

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
    // Step 8: iterate recipients, respect throttle + quiet hours, update
    // per-recipient status, support pause/resume/cancel from the API.
  },
  { connection },
);

console.log("Worker connected to", redisUrl);
console.log("Queues: webhook-events,", Object.values(QUEUES).join(", "));

async function shutdown() {
  console.log("Worker shutting down…");
  await connection.quit();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
