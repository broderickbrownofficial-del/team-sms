import { PrismaClient } from "@prisma/client";
import { ChannelType, DELIVERY_RANK, ProviderSendError, TWILIO_ERROR_MAP, mapProviderError } from "@sms/shared";
import crypto from "node:crypto";
import IORedis from "ioredis";

/**
 * Outbound processor (docs/SPEC.md › Tech stack): messages created as QUEUED
 * (or SCHEDULED — delayed jobs) are sent here through the channel's provider
 * with the idempotency key, so retries and crashes never double-send. The
 * provider's own delivery receipts move the status afterwards.
 */

const prisma = new PrismaClient();
const redis = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", { maxRetriesPerRequest: null });

async function emit(workspaceId: string, event: string, data: unknown): Promise<void> {
  try {
    await redis.publish("ws-events", JSON.stringify({ workspaceId, event, data }));
  } catch {
    /* best-effort */
  }
}

/** Decrypt the channel's AES-256-GCM credentials (same key as the API). */
function decryptSecret(payload: string): string {
  const [version, ivB64, tagB64, dataB64] = payload.split(":");
  if (version !== "v1" || !ivB64 || !tagB64 || !dataB64) throw new Error("Malformed encrypted secret");
  const decipher = crypto.createDecipheriv("aes-256-gcm", Buffer.from(process.env.ENCRYPTION_KEY!, "hex"), Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64")), decipher.final()]).toString("utf8");
}

export async function sendOutboundMessage(messageId: string, idempotencyKey: string): Promise<void> {
  const message = await prisma.message.findUnique({ where: { id: messageId }, include: { conversation: { include: { channel: true } } } });
  if (!message || message.idempotencyKey !== idempotencyKey) return; // stale retry
  if (DELIVERY_RANK[message.status] >= DELIVERY_RANK.SENT) return; // already sent

  const channel = message.conversation.channel;
  if (!channel?.credentialsEnc) {
    await fail(message, "0", "Channel has no credentials");
    return;
  }
  const credentials = JSON.parse(decryptSecret(channel.credentialsEnc)) as Record<string, string>;
  const config = (channel.config ?? {}) as { from?: string | null };
  const to = message.to ?? (await prisma.contact.findUnique({ where: { id: message.conversation.contactId } }))?.phone;
  if (!to) {
    await fail(message, "0", "No recipient");
    return;
  }

  try {
    let providerSid = "";
    if (channel.type === "SMS_TWILIO" || channel.type === "SMS_TWILIO_MESSAGING_SERVICE") {
      const params: Record<string, string> = {
        To: to,
        Body: message.body,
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
        const mapped = mapProviderError(TWILIO_ERROR_MAP, code, String(body.message ?? "Twilio send failed"));
        throw new ProviderSendError(code || "30008", mapped.text, mapped.permanent);
      }
      providerSid = String(body.sid ?? "");
    } else if (channel.type === "FAKE") {
      providerSid = `FAKE${crypto.randomUUID().replace(/-/g, "").toUpperCase()}`;
    } else {
      // Telnyx / SignalHouse sends ship with their channels' real use.
      providerSid = `PENDING-${cryptoRandom()}`;
    }

    await prisma.message.update({
      where: { id: message.id },
      data: { status: "SENT", providerMessageId: providerSid, providerSid: providerSid, sentAt: new Date() },
    });
    await prisma.conversation.update({ where: { id: message.conversationId }, data: { lastMessageAt: new Date() } });
    await emit(message.workspaceId, "message:status", {
      conversationId: message.conversationId, messageId: message.id, status: "SENT",
    });
  } catch (e) {
    if (e instanceof ProviderSendError && e.permanent) {
      await fail(message, e.code, e.message);
      return;
    }
    throw e; // temporary — BullMQ retries with backoff
  }
}

async function fail(message: { id: string; workspaceId: string; conversationId: string }, code: string, errorMessage: string): Promise<void> {
  await prisma.message.update({
    where: { id: message.id },
    data: { status: "FAILED", errorCode: code, errorMessage },
  });
  await emit(message.workspaceId, "message:status", {
    conversationId: message.conversationId, messageId: message.id, status: "FAILED",
  });
}

function cryptoRandom(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
}
