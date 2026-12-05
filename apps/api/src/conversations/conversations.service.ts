import { ForbiddenException, Injectable } from "@nestjs/common";
import { MessageStatus, Prisma } from "@prisma/client";
import { DELIVERY_RANK, type MessageStatus as SharedMessageStatus } from "@sms/shared";
import { cryptoRandomId } from "../common/ids";
import { PrismaService } from "../prisma/prisma.service";
import { QueueService } from "../channels/queue.service";
import { EventsService } from "../events/events.service";

export interface SessionLike {
  id: string;
  role: string;
  workspaceId: string | null;
}

@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly events: EventsService,
  ) {}

  // ---------- inbox / archive / trash ----------

  async list(workspaceId: string | null, params: { status?: string; assignedToUserId?: string; search?: string }) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const status = (params.status ?? "INBOX") as Prisma.EnumConversationStatusFilter;
    const where: Prisma.ConversationWhereInput = { workspaceId, status };
    if (params.assignedToUserId) where.assignedToId = params.assignedToUserId;
    let rows = await this.prisma.conversation.findMany({
      where,
      orderBy: { lastMessageAt: "desc" },
      include: {
        contact: { select: { firstName: true, lastName: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true, direction: true, status: true } },
      },
    });
    if (params.search) {
      const q = params.search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          `${r.contact.firstName ?? ""} ${r.contact.lastName ?? ""}`.toLowerCase().includes(q) ||
          (r.messages[0]?.body ?? "").toLowerCase().includes(q),
      );
    }
    return {
      items: rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId,
        contactId: r.contactId,
        status: r.status,
        assignedToUserId: r.assignedToId,
        unreadCount: r.unreadCount,
        lastMessageAt: r.lastMessageAt?.toISOString() ?? null,
        lastMessagePreview: r.messages[0]?.body ?? null,
        lastMessageDirection: r.messages[0]?.direction ?? null,
        lastMessageStatus: r.messages[0]?.status ?? null,
        archivedAt: r.archivedAt?.toISOString() ?? null,
        trashedAt: r.trashedAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      total: rows.length,
    };
  }

  async get(workspaceId: string | null, id: string) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const conv = await this.prisma.conversation.findFirst({
      where: { id, workspaceId },
      include: { contact: true },
    });
    if (!conv) return null;
    const messages = await this.prisma.message.findMany({
      where: { conversationId: id },
      orderBy: { createdAt: "asc" },
      include: { sender: { select: { displayName: true } } },
    });
    return {
      conversation: {
        ...conv,
        assignedToUserId: conv.assignedToId,
        createdAt: conv.createdAt.toISOString(),
        lastMessageAt: conv.lastMessageAt?.toISOString() ?? null,
        archivedAt: conv.archivedAt?.toISOString() ?? null,
        trashedAt: conv.trashedAt?.toISOString() ?? null,
      },
      contact: {
        ...conv.contact,
        optedOut: conv.contact.optedOutAt !== null,
        createdAt: conv.contact.createdAt.toISOString(),
      },
      messages: messages.map((m) => ({
        id: m.id,
        workspaceId: m.workspaceId,
        conversationId: m.conversationId,
        direction: m.direction,
        status: m.status,
        body: m.body,
        senderUserId: m.senderUserId,
        senderName: m.sender?.displayName ?? m.senderName,
        mediaUrls: [],
        errorCode: m.errorCode,
        errorMessage: m.errorMessage,
        scheduledAt: m.scheduledAt?.toISOString() ?? null,
        createdAt: m.createdAt.toISOString(),
      })),
    };
  }

  /** An outbound reply: QUEUED row now, provider send through the queue. */
  async sendMessage(session: SessionLike, conversationId: string, input: { body: string; mediaUrls?: string[]; autoArchive?: boolean }) {
    if (!session.workspaceId) throw new ForbiddenException("No workspace.");
    const conv = await this.prisma.conversation.findFirst({
      where: { id: conversationId, workspaceId: session.workspaceId },
    });
    if (!conv) throw new ForbiddenException("Conversation not found.");
    const idempotencyKey = `out-${cryptoRandomId()}`;
    const message = await this.prisma.message.create({
      data: {
        workspaceId: session.workspaceId,
        conversationId,
        direction: "OUTBOUND",
        status: MessageStatus.QUEUED,
        body: input.body,
        senderUserId: session.id,
        to: (await this.prisma.contact.findUnique({ where: { id: conv.contactId } }))?.phone ?? null,
        idempotencyKey,
      },
      include: { sender: { select: { displayName: true } } },
    });
    await this.prisma.conversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: message.createdAt, unreadCount: 0 },
    });
    // Send through the queue with the idempotency key (docs/SPEC.md › Tech stack).
    await this.queue.enqueueOutboundMessage(message.id, idempotencyKey);
    await this.events.emitMessageNew(session.workspaceId, conversationId, {
      ...message,
      senderName: message.sender?.displayName ?? null,
      createdAt: message.createdAt.toISOString(),
    });
    return {
      id: message.id,
      workspaceId: message.workspaceId,
      conversationId: message.conversationId,
      direction: message.direction,
      status: message.status,
      body: message.body,
      senderUserId: message.senderUserId,
      senderName: message.sender?.displayName ?? null,
      mediaUrls: [],
      errorCode: null,
      errorMessage: null,
      scheduledAt: null,
      createdAt: message.createdAt.toISOString(),
    };
  }

  async retryMessage(session: SessionLike, messageId: string) {
    if (!session.workspaceId) throw new ForbiddenException("No workspace.");
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, workspaceId: session.workspaceId },
    });
    if (!message) throw new ForbiddenException("Message not found.");
    await this.prisma.message.update({ where: { id: messageId }, data: { status: MessageStatus.QUEUED, errorCode: null, errorMessage: null } });
    const key = message.idempotencyKey ?? `out-${cryptoRandomId()}`;
    await this.queue.enqueueOutboundMessage(message.id, key);
    await this.events.emitMessageStatus(session.workspaceId, message.conversationId, messageId, "QUEUED");
  }

  async updateStatus(session: SessionLike, id: string, status: "INBOX" | "ARCHIVED" | "TRASH") {
    if (!session.workspaceId) throw new ForbiddenException("No workspace.");
    const conv = await this.prisma.conversation.findFirst({ where: { id, workspaceId: session.workspaceId } });
    if (!conv) throw new ForbiddenException("Conversation not found.");
    await this.prisma.conversation.update({
      where: { id },
      data: {
        status,
        unreadCount: 0,
        archivedAt: status === "ARCHIVED" ? new Date() : null,
        trashedAt: status === "TRASH" ? new Date() : null,
      },
    });
    await this.events.emitConversationUpdated(session.workspaceId, id);
  }

  async assign(session: SessionLike, id: string, userId: string | null) {
    if (!session.workspaceId) throw new ForbiddenException("No workspace.");
    const conv = await this.prisma.conversation.findFirst({ where: { id, workspaceId: session.workspaceId } });
    if (!conv) throw new ForbiddenException("Conversation not found.");
    await this.prisma.conversation.update({ where: { id }, data: { assignedToId: userId } });
    await this.events.emitConversationAssigned(session.workspaceId, id, userId);
  }

  async markRead(workspaceId: string | null, id: string) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    await this.prisma.conversation.updateMany({ where: { id, workspaceId }, data: { unreadCount: 0 } });
  }

  // ---------- compose + scheduled (docs/API.md › Compose) ----------

  async composeSend(session: SessionLike, input: { to: string; name?: string; body: string; mediaUrls?: string[]; scheduledAt?: string }) {
    if (!session.workspaceId) throw new ForbiddenException("No workspace.");
    // find-or-create the contact (composing is how threads start)
    let contact = await this.prisma.contact.findFirst({ where: { workspaceId: session.workspaceId, phone: input.to } });
    if (!contact) {
      contact = await this.prisma.contact.create({
        data: {
          workspaceId: session.workspaceId,
          phone: input.to,
          firstName: input.name?.split(" ")[0] ?? null,
          lastName: input.name?.split(" ").slice(1).join(" ") || null,
          consentSource: "MANUAL",
        },
      });
    }
    let conv = await this.prisma.conversation.findFirst({
      where: { workspaceId: session.workspaceId, contactId: contact.id, status: "INBOX" },
    });
    if (!conv) {
      // Prefer a CONNECTED channel (credentials on file) for new threads.
      const channel =
        (await this.prisma.channel.findFirst({
          where: { workspaceId: session.workspaceId, number: { not: null }, credentialsEnc: { not: null } },
        })) ??
        (await this.prisma.channel.findFirst({ where: { workspaceId: session.workspaceId, number: { not: null } } }));
      conv = await this.prisma.conversation.create({
        data: { workspaceId: session.workspaceId, contactId: contact.id, channelId: channel?.id ?? channelFallbackId() },
      });
    }
    const idempotencyKey = `cmp-${cryptoRandomId()}`;
    const message = await this.prisma.message.create({
      data: {
        workspaceId: session.workspaceId,
        conversationId: conv.id,
        direction: "OUTBOUND",
        status: input.scheduledAt ? MessageStatus.SCHEDULED : MessageStatus.QUEUED,
        body: input.body,
        senderUserId: session.id,
        to: input.to,
        idempotencyKey,
        scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null,
      },
      include: { sender: { select: { displayName: true } } },
    });
    if (input.scheduledAt) {
      // Scheduled messages are DELAYED BullMQ jobs (docs/SPEC.md › Compose).
      await this.queue.enqueueScheduledMessage(message.id, idempotencyKey, new Date(input.scheduledAt));
    } else {
      await this.queue.enqueueOutboundMessage(message.id, idempotencyKey);
    }
    await this.events.emitMessageNew(session.workspaceId, conv.id, {
      ...message,
      senderName: message.sender?.displayName ?? null,
      createdAt: message.createdAt.toISOString(),
    });
    return {
      id: message.id,
      workspaceId: message.workspaceId,
      conversationId: message.conversationId,
      direction: message.direction,
      status: message.status,
      body: message.body,
      senderUserId: message.senderUserId,
      senderName: message.sender?.displayName ?? null,
      mediaUrls: [],
      errorCode: null,
      errorMessage: null,
      scheduledAt: input.scheduledAt ?? null,
      createdAt: message.createdAt.toISOString(),
    };
  }

  async listSent(workspaceId: string | null) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const rows = await this.prisma.message.findMany({
      where: { workspaceId, direction: "OUTBOUND", bulkJobId: null, status: { not: MessageStatus.SCHEDULED } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return rows.map(shapeMessage);
  }

  async listScheduled(workspaceId: string | null) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const rows = await this.prisma.message.findMany({
      where: { workspaceId, status: MessageStatus.SCHEDULED },
      orderBy: { scheduledAt: "asc" },
      take: 100,
    });
    return rows.map(shapeMessage);
  }

  async cancelScheduled(workspaceId: string | null, id: string) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    await this.prisma.message.deleteMany({ where: { id, workspaceId, status: MessageStatus.SCHEDULED } });
  }
}

function channelFallbackId(): string {
  return cryptoRandomId();
}

function shapeMessage(m: {
  id: string; workspaceId: string; conversationId: string; direction: string; status: MessageStatus;
  body: string; senderUserId: string | null; senderName: string | null; errorCode: string | null;
  errorMessage: string | null; scheduledAt: Date | null; createdAt: Date;
}) {
  return {
    id: m.id,
    workspaceId: m.workspaceId,
    conversationId: m.conversationId,
    direction: m.direction,
    status: m.status as unknown as SharedMessageStatus,
    body: m.body,
    senderUserId: m.senderUserId,
    senderName: m.senderName,
    mediaUrls: [],
    errorCode: m.errorCode,
    errorMessage: m.errorMessage,
    scheduledAt: m.scheduledAt?.toISOString() ?? null,
    createdAt: m.createdAt.toISOString(),
  };
}

void DELIVERY_RANK;
