import { Injectable } from "@nestjs/common";
import { Queue } from "bullmq";
import IORedis from "ioredis";
import { PrismaService } from "../prisma/prisma.service";

/** Live event relay: worker/redis pub/sub → Socket.IO rooms (Redis adapter). */
@Injectable()
export class EventsService {
  private publisher: IORedis | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private pub(): IORedis {
    if (!this.publisher) {
      this.publisher = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
        maxRetriesPerRequest: null,
        lazyConnect: true,
      });
      this.publisher.connect().catch(() => {});
    }
    return this.publisher;
  }

  private async emit(workspaceId: string | null, event: string, data: unknown): Promise<void> {
    if (!workspaceId) return;
    try {
      await this.pub().publish("ws-events", JSON.stringify({ workspaceId, event, data }));
    } catch {
      /* best-effort */
    }
  }

  /** A new message lands in a conversation (both parties' browsers). */
  async emitMessageNew(workspaceId: string | null, conversationId: string, message: unknown): Promise<void> {
    await this.emit(workspaceId, "message:new", { conversationId, message });
  }

  async emitMessageStatus(workspaceId: string | null, conversationId: string, messageId: string, status: string): Promise<void> {
    await this.emit(workspaceId, "message:status", { conversationId, messageId, status });
  }

  async emitConversationAssigned(workspaceId: string | null, conversationId: string, userId: string | null): Promise<void> {
    await this.emit(workspaceId, "conversation:assigned", { conversationId, userId });
  }

  async emitConversationUpdated(workspaceId: string | null, conversationId: string): Promise<void> {
    await this.emit(workspaceId, "conversation:updated", { conversationId });
  }

  async emitBulkProgress(workspaceId: string, data: { jobId: string; sent: number; total: number; status: string }): Promise<void> {
    await this.emit(workspaceId, "bulk:progress", data);
  }

  async emitBulkDone(workspaceId: string, data: { jobId: string; summary: unknown }): Promise<void> {
    await this.emit(workspaceId, "bulk:done", data);
  }

  /** Socket payloads reach here from the gateway's redis subscriber. */
  async userForSocket(token: string | undefined) {
    const session = token
      ? await this.prisma.session.findUnique({ where: { tokenHash: token }, include: { user: true } })
      : null;
    if (!session || session.expiresAt.getTime() < Date.now() || session.user.status !== "ACTIVE") return null;
    return { id: session.user.id, workspaceId: session.user.workspaceId };
  }
}
