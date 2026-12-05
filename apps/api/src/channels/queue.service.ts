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
  readonly enabled: boolean;

  constructor() {
    this.enabled = process.env.QUEUE_DISABLED !== "1";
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
