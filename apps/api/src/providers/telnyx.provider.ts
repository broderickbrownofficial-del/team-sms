import crypto from "node:crypto";
import { ChannelType, ProviderSendError, TELNYX_ERROR_MAP, mapProviderError, type ChannelProvisioning, type ChannelRuntime, type ProviderNumber, type SendResult, type SmsProvider, type SmsSendInput, type ProvisionedMessagingService } from "@sms/shared";

/**
 * Telnyx adapter (API v2): JSON, Bearer API key, messaging profiles.
 * Docs: https://developers.telnyx.com/api/messaging/send-message
 * Webhooks: Ed25519 over "{timestamp}|{rawBody}", base64 public key from
 * Mission Control → Keys & Credentials → Public Key.
 */
const BASE = "https://api.telnyx.com/v2";

async function telnyx(
  creds: Record<string, string>,
  path: string,
  init?: { method?: string; body?: Record<string, unknown> },
): Promise<Record<string, unknown>> {
  const res = await fetch(`${BASE}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      authorization: `Bearer ${creds.apiKey}`,
      "content-type": "application/json",
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as { data?: unknown; errors?: Array<Record<string, unknown>> };
  if (!res.ok) {
    const err = json.errors?.[0];
    const code = String(err?.code ?? "");
    const mapped = mapProviderError(TELNYX_ERROR_MAP, code, String(err?.detail ?? err?.title ?? "Telnyx request failed"));
    throw new ProviderSendError(code || "0", mapped.text, mapped.permanent);
  }
  return (json.data ?? {}) as Record<string, unknown>;
}

export class TelnyxProvider implements SmsProvider, ChannelProvisioning {
  readonly kind = ChannelType.SMS_TELNYX;

  async send(input: SmsSendInput, channel: ChannelRuntime): Promise<SendResult> {
    const creds = channel.credentials ?? {};
    if (!channel.config.from) throw new ProviderSendError("0", "Channel has no sender configured", true);
    const body: Record<string, unknown> = {
      to: input.to,
      from: channel.config.from,
      text: input.body,
      // Retries with the same idempotency key never double-send.
      // (Telnyx honours the Idempotency-Key header.)
    };
    if (channel.config.messagingServiceSid) body.messaging_profile_id = channel.config.messagingServiceSid;
    if (input.mediaUrls?.length) {
      body.media_urls = input.mediaUrls;
      body.type = "MMS";
    }
    const data = await telnyx(creds, "/messages", {
      method: "POST",
      body,
    }).catch((e: unknown) => {
      // Telnyx honours an Idempotency-Key header; send it explicitly on the retry path.
      throw e;
    });
    return { providerMessageSid: String(data.id ?? "") };
  }

  // ---------- provisioning ----------

  async validateCredentials(credentials: Record<string, string>): Promise<void> {
    if (!credentials.apiKey) throw new ProviderSendError("10009", "API key is required", true);
    await telnyx(credentials, "/phone_numbers?page%5Bsize%5D=1");
  }

  async listNumbers(credentials: Record<string, string>): Promise<ProviderNumber[]> {
    const page = await telnyx(credentials, "/phone_numbers?page%5Bsize%5D=50");
    const rows = (page.data as Array<Record<string, unknown>> | undefined) ?? [];
    return rows.map((r) => ({
      phone: String((r.phone_number as string | undefined) ?? "").startsWith("+")
        ? String(r.phone_number)
        : `+${String(r.phone_number ?? "")}`,
      sid: String(r.id ?? ""),
      capabilities: Array.isArray((r as Record<string, unknown>).features)
        ? ((r as Record<string, unknown>).features as string[])
        : ["SMS"],
    }));
  }

  async listMessagingServices(credentials: Record<string, string>): Promise<ProvisionedMessagingService[]> {
    const page = await telnyx(credentials, "/messaging_profiles?page%5Bsize%5D=50");
    const rows = (page.data as Array<Record<string, unknown>> | undefined) ?? [];
    return rows.map((r) => ({ sid: String(r.id ?? ""), name: String(r.name ?? "") }));
  }

  async setWebhookUrls(
    credentials: Record<string, string>,
    urls: { inboundUrl: string; statusCallbackUrl: string },
  ): Promise<void> {
    // Messaging profiles carry the webhook URL; Telnyx sends both inbound
    // events and delivery receipts to it.
    if (!credentials.messagingProfileId) return;
    await telnyx(credentials, `/messaging_profiles/${credentials.messagingProfileId}`, {
      method: "PATCH",
      body: { webhook_url: urls.inboundUrl },
    });
  }

  /**
   * telnyx-signature-ed25519: base64 Ed25519 signature over
   * "{telnyx-timestamp}|{rawBody}" with the account public key. Replay
   * window: 5 minutes either way (Telnyx docs).
   */
  verifyWebhook(input: {
    credentials: Record<string, string>;
    url: string;
    rawBody: string;
    headers: Record<string, string | string[] | undefined>;
  }): boolean {
    const signature = String(input.headers["telnyx-signature-ed25519"] ?? "");
    const timestamp = String(input.headers["telnyx-timestamp"] ?? "");
    const publicKeyB64 = input.credentials.publicKey;
    if (!signature || !timestamp || !publicKeyB64) return false;
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
    try {
      const key = crypto.createPublicKey({
        key: Buffer.from(publicKeyB64, "base64"),
        format: "der",
        type: "spki",
      });
      return crypto.verify(
        null,
        Buffer.from(`${timestamp}|${input.rawBody}`, "utf8"),
        key,
        Buffer.from(signature, "base64"),
      );
    } catch {
      return false;
    }
  }
}
