import crypto from "node:crypto";
import { ChannelType, ProviderSendError, type ChannelProvisioning, type ChannelRuntime, type ProviderNumber, type SendResult, type SmsProvider, type SmsSendInput, type ProvisionedMessagingService } from "@sms/shared";

/**
 * SignalHouse adapter (API v2, https://v2.signalhouse.io — see their SDK docs).
 * API key auth; SMS/MMS sends; an Idempotency-Key header makes retries safe.
 * Webhooks are signed with HMAC-SHA256 over the raw body using the per-channel
 * secret we generate at connect time (x-signalhouse-signature, hex).
 */
const BASE = "https://v2.signalhouse.io";

function headers(creds: Record<string, string>, extra: Record<string, string> = {}): HeadersInit {
  return {
    "x-api-key": creds.apiKey,
    "content-type": "application/json",
    ...extra,
  };
}

async function signalhouse(creds: Record<string, string>, path: string, init?: { method?: string; body?: Record<string, unknown>; idempotencyKey?: string }): Promise<Record<string, unknown>> {
  const res = await fetch(`${BASE}${path}`, {
    method: init?.method ?? "GET",
    headers: headers(creds, init?.idempotencyKey ? { "Idempotency-Key": init.idempotencyKey } : {}),
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || json.success === false) {
    throw new ProviderSendError("0", String(json.error ?? "SignalHouse request failed"), res.status >= 400 && res.status < 500);
  }
  return (json.data ?? {}) as Record<string, unknown>;
}

export class SignalHouseProvider implements SmsProvider, ChannelProvisioning {
  readonly kind = ChannelType.SMS_SIGNALHOUSE;

  async send(input: SmsSendInput, channel: ChannelRuntime): Promise<SendResult> {
    const creds = channel.credentials ?? {};
    if (!channel.config.from) throw new ProviderSendError("0", "Channel has no sender configured", true);
    const body: Record<string, unknown> = {
      sender_phone_number: channel.config.from.replace("+", ""),
      recipient_phone_numbers: [input.to.replace("+", "")],
      message_body: input.body,
    };
    if (input.mediaUrls?.length) body.media_urls = input.mediaUrls;
    const data = await signalhouse(creds, "/messages/sms", {
      method: "POST",
      body,
      idempotencyKey: input.idempotencyKey,
    });
    return { providerMessageSid: String(data.id ?? data.message_id ?? "") };
  }

  // ---------- provisioning ----------

  async validateCredentials(credentials: Record<string, string>): Promise<void> {
    if (!credentials.apiKey) throw new ProviderSendError("0", "API key is required", true);
    await signalhouse(credentials, "/numbers");
  }

  async listNumbers(credentials: Record<string, string>): Promise<ProviderNumber[]> {
    const data = await signalhouse(credentials, "/numbers");
    const rows = (data.numbers as Array<Record<string, unknown>> | undefined) ?? (Array.isArray(data) ? (data as Array<Record<string, unknown>>) : []);
    return rows.map((r) => ({
      phone: String(r.phone_number ?? r.number ?? "").startsWith("+")
        ? String(r.phone_number ?? r.number)
        : `+${String(r.phone_number ?? r.number ?? "")}`,
      capabilities: ["SMS"],
    }));
  }

  async listMessagingServices(_credentials: Record<string, string>): Promise<ProvisionedMessagingService[]> {
    return []; // SignalHouse has no Messaging-Service equivalent yet
  }

  async setWebhookUrls(
    credentials: Record<string, string>,
    urls: { inboundUrl: string; statusCallbackUrl: string },
  ): Promise<void> {
    if (!credentials.webhookSecret) return;
    await signalhouse(credentials, "/settings/webhooks", {
      method: "PATCH",
      body: { inbound_url: urls.inboundUrl, status_url: urls.statusCallbackUrl, secret: credentials.webhookSecret },
    });
  }

  /** x-signalhouse-signature: hex HMAC-SHA256(webhookSecret, rawBody). */
  verifyWebhook(input: {
    credentials: Record<string, string>;
    url: string;
    rawBody: string;
    headers: Record<string, string | string[] | undefined>;
  }): boolean {
    const signature = String(input.headers["x-signalhouse-signature"] ?? "");
    const secret = input.credentials.webhookSecret;
    if (!signature || !secret) return false;
    const expected = crypto.createHmac("sha256", secret).update(input.rawBody, "utf8").digest("hex");
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}

/** The webhook secret is generated in the app and stored with the credentials. */
export function newWebhookSecret(): string {
  return crypto.randomBytes(24).toString("hex");
}
