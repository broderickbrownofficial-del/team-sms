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

/** Live relay to the API's Socket.IO gateway (redis pub/sub). */
import IORedis from "ioredis";
const redis = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null, lazyConnect: true });
redis.connect().catch(() => {});
async function emit(workspaceId: string, event: string, data: unknown): Promise<void> {
  try {
    await redis.publish("ws-events", JSON.stringify({ workspaceId, event, data }));
  } catch {
    /* best-effort */
  }
}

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
      errorMessage: incoming === "FAILED" || incoming === "UNDELIVERED" ? ((payload.ErrorMessage as string | undefined) ?? null) : null,
      errorCode: incoming === "FAILED" || incoming === "UNDELIVERED" ? ((payload.ErrorCode as string | undefined) ?? null) : null,
      deliveredAt: incoming === "DELIVERED" ? new Date() : message.deliveredAt,
    },
  });
  await emit(workspaceId, "message:status", {
    conversationId: message.conversationId, messageId: message.id, status: incoming,
  });
}

const OPT_OUT_KEYWORDS = ["STOP", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"];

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

  // ---------- compliance keywords FIRST (docs/SPEC.md › Auto actions) ----------
  const word = body.trim().toUpperCase();
  if (OPT_OUT_KEYWORDS.includes(word)) {
    await optOut(contact.id, channel.workspaceId, word, body, channel.id, payload.MessageSid);
    return; // nothing else runs for an opt-out
  }
  if (word === "START") {
    await reSubscribe(contact.id, channel.workspaceId);
    // fall through: the message still shows in the thread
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
  // Live: every signed-in teammate's inbox gets the new message.
  await emit(channel.workspaceId, "message:new", {
    conversationId: conversation.id,
    message: {
      id: message.id,
      direction: "INBOUND",
      body,
      contactName: `${contact.firstName ?? ""} ${contact.lastName ?? ""}`.trim() || phone,
    },
  });

  // HELP always gets an automatic reply with the business name + opt-out text.
  if (word === "HELP") {
    const settings = await prisma.workspaceSettings.findUnique({ where: { workspaceId: channel.workspaceId } });
    const businessName = settings?.businessName ?? "Our team";
    await prisma.message.create({
      data: {
        workspaceId: channel.workspaceId,
        conversationId: conversation.id,
        direction: "OUTBOUND",
        status: "SENT",
        body: `${businessName}: reply STOP to stop, HELP for help. Msg&data rates may apply. Reply STOP to opt out.`,
        to: phone,
        providerMessageId: `help-${event.id}`,
      },
    });
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: new Date() },
    });
  }
}

/** STOP / UNSUBSCRIBE / CANCEL / END / QUIT: opted out forever (until START). */
async function optOut(
  contactId: string,
  workspaceId: string,
  keyword: string,
  rawText: string,
  channelId: string | null,
  providerEventId: unknown,
): Promise<void> {
  const now = new Date();
  await prisma.contact.update({
    where: { id: contactId },
    data: { optedOutAt: now, optOutKeyword: keyword },
  });
  await prisma.optOutEvent.create({
    data: { workspaceId, contactId, channelId, keyword, rawText, source: "INBOUND_KEYWORD" },
  });
  // Auto archive on opt-out (always-on rule).
  await prisma.conversation.updateMany({
    where: { workspaceId, contactId, status: "INBOX" },
    data: { status: "ARCHIVED", archivedAt: now, unreadCount: 0 },
  });
  // The opt-out text itself still lands in the thread for the audit trail
  // (only when a conversation already exists — a first STOP has none yet).
  const thread = await prisma.conversation.findFirst({ where: { workspaceId, contactId }, select: { id: true } });
  if (thread) {
    await prisma.message
      .upsert({
        where: { providerMessageId: String(providerEventId ?? `optout-${contactId}-${now.getTime()}`) },
        update: {},
        create: {
          workspaceId,
          conversationId: thread.id,
          direction: "INBOUND",
          status: "RECEIVED",
          body: rawText,
          providerMessageId: String(providerEventId ?? `optout-${contactId}-${now.getTime()}`),
        },
      })
      .catch(() => {});
  }
}

/** START re-subscribes: clears the opt-out (SPEC › Access notes; SMS compliance). */
async function reSubscribe(contactId: string, workspaceId: string): Promise<void> {
  await prisma.contact.update({
    where: { id: contactId },
    data: { optedOutAt: null, optOutKeyword: null },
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
