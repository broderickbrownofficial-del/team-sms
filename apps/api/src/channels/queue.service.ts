import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { Queue } from "bullmq";
import IORedis from "ioredis";

/** Producer side of BullMQ. 200-fast webhooks enqueue; the worker processes. */
@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
    maxRetriesPerRequest: null,
    // disabled in tests without redis — producers check enabled first
    lazyConnect: true,
  });
  private readonly webhookQueue = new Queue("webhook-events", { connection: this.connection });
  private readonly importQueue = new Queue("contact-imports", { connection: this.connection });
  private readonly outboundQueue = new Queue("outbound-messages", { connection: this.connection });
  private readonly bulkQueue = new Queue("bulk-jobs", { connection: this.connection });
  readonly enabled: boolean;

  constructor() {
    this.enabled = process.env.QUEUE_DISABLED !== "1";
  }

  async enqueueImportJob(jobId: string): Promise<void> {
    if (!this.enabled) return;
    if (this.connection.status !== "ready" && this.connection.status !== "connecting") {
      this.connection.connect().catch(() => {});
    }
    try {
      await this.importQueue.add("import", { importJobId: jobId }, { attempts: 3, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: 100 });
    } catch (e) {
      // fall back to synchronous processing paths later; the job row keeps state
      console.error(`Could not enqueue import job ${jobId}: ${String(e)}`);
    }
  }

  /** Outbound replies: processed by the worker with the idempotency key. */
  async enqueueOutboundMessage(messageId: string, idempotencyKey: string): Promise<void> {
    if (!this.enabled) return;
    if (this.connection.status !== "ready" && this.connection.status !== "connecting") {
      this.connection.connect().catch(() => {});
    }
    try {
      await this.outboundQueue.add(
        "send",
        { messageId, idempotencyKey },
        { jobId: idempotencyKey, attempts: 5, backoff: { type: "exponential", delay: 3000 } },
      );
    } catch (e) {
      console.error(`Could not enqueue outbound message ${messageId}: ${String(e)}`);
    }
  }

  /** Scheduled sends: DELAYED jobs until the scheduled moment (SPEC › Compose). */
  async enqueueScheduledMessage(messageId: string, idempotencyKey: string, when: Date): Promise<void> {
    if (!this.enabled) return;
    if (this.connection.status !== "ready" && this.connection.status !== "connecting") {
      this.connection.connect().catch(() => {});
    }
    const delay = Math.max(0, when.getTime() - Date.now());
    try {
      await this.outboundQueue.add(
        "send",
        { messageId, idempotencyKey },
        { jobId: idempotencyKey, delay, attempts: 5, backoff: { type: "exponential", delay: 3000 } },
      );
    } catch (e) {
      console.error(`Could not schedule message ${messageId}: ${String(e)}`);
    }
  }

  /** Presence + job state live in this redis (the admin reads presence). */
  get redis(): IORedis {
    if (this.connection.status !== "ready" && this.connection.status !== "connecting") {
      this.connection.connect().catch(() => {});
    }
    return this.connection;
  }

  /** Publish a workspace event for the Socket.IO gateway (redis pub/sub). */
  async publishWsEvent(workspaceId: string, event: string, data: unknown): Promise<void> {
    try {
      if (this.connection.status !== "ready" && this.connection.status !== "connecting") {
        this.connection.connect().catch(() => {});
      }
      await this.connection.publish("ws-events", JSON.stringify({ workspaceId, event, data }));
    } catch {
      /* best-effort */
    }
  }

  async enqueueBulkJob(jobId: string): Promise<void> {
    if (!this.enabled) return;
    if (this.connection.status !== "ready" && this.connection.status !== "connecting") {
      this.connection.connect().catch(() => {});
    }
    try {
      await this.bulkQueue.add("fanout", { jobId }, { attempts: 3, backoff: { type: "exponential", delay: 5000 } });
    } catch (e) {
      console.error(`Could not enqueue bulk job ${jobId}: ${String(e)}`);
    }
  }

  /** A SCHEDULED campaign: a delayed start job (up to 30 days ahead). */
  async enqueueBulkJobStart(jobId: string, when: Date): Promise<void> {
    if (!this.enabled) return;
    if (this.connection.status !== "ready" && this.connection.status !== "connecting") {
      this.connection.connect().catch(() => {});
    }
    const delay = Math.max(0, when.getTime() - Date.now());
    try {
      await this.bulkQueue.add("fanout", { jobId }, { delay, attempts: 3, backoff: { type: "exponential", delay: 5000 } });
    } catch (e) {
      console.error(`Could not schedule bulk job ${jobId}: ${String(e)}`);
    }
  }

  async enqueueWebhookEvent(eventId: string): Promise<void> {
    if (!this.enabled) {
      this.logger.warn(`QUEUES disabled — webhook event ${eventId} left for a manual pass`);
      return;
    }
    if (this.connection.status !== "ready" && this.connection.status !== "connecting") {
      this.connection.connect().catch(() => {});
    }
    try {
      await this.webhookQueue.add("process", { eventId }, { attempts: 3, backoff: { type: "exponential", delay: 2000 } });
    } catch (e) {
      this.logger.error(`Could not enqueue webhook event ${eventId}: ${String(e)}`);
    }
  }

  async onModuleDestroy() {
    await this.connection.quit().catch(() => {});
  }
}
