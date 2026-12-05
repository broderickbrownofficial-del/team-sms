import { PrismaClient } from "@prisma/client";
import { DELIVERY_RANK, type MessageStatus } from "@sms/shared";

/**
 * Webhook event processor (SPEC › Channels): the API saves the raw event and
 * answers 200 fast; THIS runs the work. Events were deduped at intake by the
 * provider's own event id — a WebhookEvent row exists exactly once.
 *
 * Inbound  → find-or-create contact + conversation, append the message.
 * Status   → move the message's status; NEVER moves backwards (DELIVERY_RANK).
 */

const prisma = new PrismaClient();

const TWILIO_STATUS_MAP: Record<string, MessageStatus> = {
  queued: "QUEUED",
  accepted: "QUEUED",
  sent: "SENT",
  delivering: "SENT",
  delivered: "DELIVERED",
  undelivered: "UNDELIVERED",
  failed: "FAILED",
  received: "RECEIVED",
};

export async function processWebhookEvent(eventId: string): Promise<void> {
  const event = await prisma.webhookEvent.findUnique({ where: { id: eventId } });
  if (!event || event.processedAt) return; // duplicate or already done

  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const channel = event.channelId
    ? await prisma.channel.findUnique({ where: { id: event.channelId } })
    : null;
  if (!channel) {
    await markProcessed(eventId);
    return;
  }

  if (event.kind.endsWith("status")) {
    await applyStatus(event, payload, channel.workspaceId);
  } else {
    await applyInbound(event, payload, channel);
  }
  await markProcessed(eventId);
}

async function markProcessed(id: string): Promise<void> {
  await prisma.webhookEvent.update({ where: { id }, data: { processedAt: new Date() } });
}

/** Statuses only move FORWARD (QUEUED → SENT → DELIVERED); a late "sent"
 *  receipt never drags a delivered message back (docs/SPEC.md › Channels). */
async function applyStatus(
  event: { id: string },
  payload: Record<string, unknown>,
  workspaceId: string,
): Promise<void> {
  const providerSid = String(payload.MessageSid ?? "");
  if (!providerSid) return;
  const message = await prisma.message.findFirst({
    where: { workspaceId, providerMessageId: providerSid },
  });
  if (!message) return;
  const incoming = TWILIO_STATUS_MAP[String(payload.MessageStatus ?? "").toLowerCase()];
  if (!incoming) return;
  const rankIn = DELIVERY_RANK[incoming] ?? 0;
  const rankCurrent = DELIVERY_RANK[message.status] ?? 0;
  if (rankIn <= rankCurrent) return; // never moves backwards
  await prisma.message.update({
    where: { id: message.id },
    data: {
      status: incoming,
      errorMessage: (payload.ErrorMessage as string | undefined) ?? null,
      errorCode: (payload.ErrorCode as string | undefined) ?? null,
      deliveredAt: incoming === "DELIVERED" ? new Date() : message.deliveredAt,
    },
  });
  if (incoming === "DELIVERED") {
    const conv = await prisma.message.findUnique({ where: { id: message.id }, select: { conversationId: true } });
    if (conv) {
      await prisma.message.updateMany({ where: { conversationId: conv.conversationId }, data: {} });
    }
  }
}

async function applyInbound(
  event: { id: string; channelId: string | null },
  payload: Record<string, unknown>,
  channel: { workspaceId: string; id: string },
): Promise<void> {
  const from = String(payload.From ?? "");
  const to = String(payload.To ?? "");
  const body = String(payload.Body ?? "");
  if (!from || !body) return;

  // Find-or-create the contact (the same number per workspace = one contact).
  const phone = from.startsWith("+") ? from : `+${from}`;
  let contact = await prisma.contact.findFirst({
    where: { workspaceId: channel.workspaceId, phone },
  });
  if (!contact) {
    contact = await prisma.contact.create({
      data: {
        workspaceId: channel.workspaceId,
        phone,
        consentSource: "INBOUND_TEXT",
        consentAt: new Date(),
      },
    });
  }

  // Find-or-create the open conversation with this contact.
  let conversation = await prisma.conversation.findFirst({
    where: { workspaceId: channel.workspaceId, contactId: contact.id, status: "INBOX" },
  });
  if (!conversation) {
    conversation = await prisma.conversation.create({
      data: {
        workspaceId: channel.workspaceId,
        contactId: contact.id,
        channelId: channel.id,
      },
    });
  }

  const providerMessageId = String(payload.MessageSid ?? "");
  const createdAt = payload.Timestamp ? new Date(String(payload.Timestamp)) : new Date();
  const message = await prisma.message.upsert({
    where: { providerMessageId },
    update: {},
    create: {
      workspaceId: channel.workspaceId,
      conversationId: conversation.id,
      direction: "INBOUND",
      status: "RECEIVED",
      body,
      to,
      providerMessageId,
      createdAt,
    },
  });

  await prisma.conversation.update({
    where: { id: conversation.id },
    data: {
      unreadCount: { increment: 1 },
      lastMessageAt: message.createdAt,
      lastMessagePreview: body.slice(0, 120),
    },
  });
}

/** A raw event can also be re-run by hand (ops). */
if (require.main === module) {
  const id = process.argv[2];
  if (!id) {
    console.error("usage: node process-webhook.js <webhookEventId>");
    process.exit(1);
  }
  processWebhookEvent(id)
    .then(() => {
      console.log("processed", id);
      return prisma.$disconnect();
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
