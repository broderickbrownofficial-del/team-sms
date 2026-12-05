import crypto from "node:crypto";
import { ChannelType, ProviderSendError, TWILIO_ERROR_MAP, mapProviderError, type ChannelProvisioning, type ChannelRuntime, type ProviderNumber, type SendResult, type SmsProvider, type SmsSendInput, type ProvisionedMessagingService } from "@sms/shared";

/**
 * Twilio adapter: numbers AND Messaging Services, SMS + MMS.
 * REST v1 (form-encoded) with Basic auth AccountSid:AuthToken.
 * Docs: https://www.twilio.com/docs/sms + /docs/usage/webhooks/webhooks-security
 */
const BASE = "https://api.twilio.com/2010-04-01/Accounts";

function authHeaders(creds: Record<string, string>): HeadersInit {
  const token = Buffer.from(`${creds.accountSid}:${creds.authToken}`).toString("base64");
  return { authorization: `Basic ${token}` };
}

async function twilioForm(
  creds: Record<string, string>,
  path: string,
  params: Record<string, string>,
): Promise<Record<string, unknown>> {
  const res = await fetch(`${BASE}/${creds.accountSid}${path}`, {
    method: "POST",
    headers: { ...authHeaders(creds), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = String(body.code ?? "");
    const mapped = mapProviderError(TWILIO_ERROR_MAP, code, String(body.message ?? "Twilio request failed"));
    throw new ProviderSendError(code || "30008", mapped.text, mapped.permanent);
  }
  return body;
}

async function twilioGet(creds: Record<string, string>, path: string): Promise<Record<string, unknown>> {
  const res = await fetch(`${BASE}/${creds.accountSid}${path}`, { headers: authHeaders(creds) });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = String(body.code ?? "");
    throw new ProviderSendError(code || "30008", String(body.message ?? "Twilio request failed"), res.status >= 400 && res.status < 500);
  }
  return body;
}

export class TwilioProvider implements SmsProvider, ChannelProvisioning {
  readonly kind = ChannelType.SMS_TWILIO;

  async send(input: SmsSendInput, channel: ChannelRuntime): Promise<SendResult> {
    const creds = channel.credentials ?? {};
    const params: Record<string, string> = {
      To: input.to,
      Body: input.body,
      // Retries with the same idempotency key never double-send.
      IdempotencyKey: input.idempotencyKey,
    };
    if (channel.config.messagingServiceSid) {
      params.MessagingServiceSid = channel.config.messagingServiceSid;
    } else if (channel.config.from) {
      params.From = channel.config.from;
    } else {
      throw new ProviderSendError("30008", "Channel has no sender configured", true);
    }
    // MMS: one MediaUrl parameter per image.
    for (const url of input.mediaUrls ?? []) params[`MediaUrl`] = url;

    const body = await twilioForm(creds, "/Messages.json", params);
    return { providerMessageSid: String(body.sid ?? "") };
  }

  // ---------- provisioning (Channels screen) ----------

  async validateCredentials(credentials: Record<string, string>): Promise<void> {
    if (!/^AC[0-9a-fA-F]{32}$/.test(credentials.accountSid ?? "")) {
      throw new ProviderSendError("30002", "Account SID must look like AC… (32 hex chars)", true);
    }
    await twilioGet(credentials, ".json"); // fetches the account — 401 on bad token
  }

  async listNumbers(credentials: Record<string, string>): Promise<ProviderNumber[]> {
    const page = await twilioGet(credentials, "/IncomingPhoneNumbers.json?PageSize=50");
    const rows = (page.incoming_phone_numbers as Array<Record<string, unknown>> | undefined) ?? [];
    return rows.map((r) => ({
      phone: String(r.phone_number ?? ""),
      sid: String(r.sid ?? ""),
      capabilities: Object.keys((r.capabilities as Record<string, boolean> | undefined) ?? {}).filter((k) => (r.capabilities as Record<string, boolean>)[k]),
    }));
  }

  async listMessagingServices(credentials: Record<string, string>): Promise<ProvisionedMessagingService[]> {
    const page = await twilioGet(credentials, "/Messaging/Services.json?PageSize=50");
    const rows = (page.services as Array<Record<string, unknown>> | undefined) ?? [];
    return rows.map((r) => ({ sid: String(r.sid ?? ""), name: String(r.friendly_name ?? "") }));
  }

  async setWebhookUrls(
    credentials: Record<string, string>,
    urls: { inboundUrl: string; statusCallbackUrl: string },
  ): Promise<void> {
    // Number channels: SmsUrl + SmsStatusCallback on the phone number itself.
    if (credentials.numberSid) {
      await twilioForm(credentials, `/IncomingPhoneNumbers/${credentials.numberSid}.json`, {
        SmsUrl: urls.inboundUrl,
        SmsStatusCallback: urls.statusCallbackUrl,
      });
      return;
    }
    // Messaging Service channels: inbound + status callback URLs on the service.
    if (credentials.messagingServiceSid) {
      await twilioForm(
        credentials,
        `/Messaging/Services/${credentials.messagingServiceSid}.json`,
        {
          InboundRequestUrl: urls.inboundUrl,
          InboundMethod: "POST",
          StatusCallback: urls.statusCallbackUrl,
        },
      );
    }
  }

  /**
   * X-Twilio-Signature: base64(HMAC-SHA1(authToken, fullUrl + sortedParams)),
   * params sorted alphabetically and concatenated as key+value, no delimiter.
   */
  verifyWebhook(input: {
    credentials: Record<string, string>;
    url: string;
    rawBody: string;
    headers: Record<string, string | string[] | undefined>;
  }): boolean {
    const signature = String(input.headers["x-twilio-signature"] ?? "");
    if (!signature) return false;
    const params: Record<string, string> = {};
    for (const [key, value] of new URLSearchParams(input.rawBody)) params[key] = value;
    const sorted = Object.keys(params)
      .sort()
      .map((k) => `${k}${params[k]}`)
      .join("");
    const expected = crypto.createHmac("sha1", input.credentials.authToken ?? "").update(`${input.url}${sorted}`).digest("base64");
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}
