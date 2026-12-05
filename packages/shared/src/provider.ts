export const ChannelType = {
  FAKE: "FAKE",
  TWILIO_NUMBER: "TWILIO_NUMBER",
  TWILIO_MESSAGING_SERVICE: "TWILIO_MESSAGING_SERVICE",
  SMS_TWILIO: "SMS_TWILIO",
  SMS_TWILIO_MESSAGING_SERVICE: "SMS_TWILIO_MESSAGING_SERVICE",
  SMS_TELNYX: "SMS_TELNYX",
  SMS_SIGNALHOUSE: "SMS_SIGNALHOUSE",
  TELNYX: "TELNYX",
} as const;

export type ChannelType = (typeof ChannelType)[keyof typeof ChannelType];

export interface ChannelSendConfig {
  from?: string | null;
  messagingServiceSid?: string | null;
}

export interface ChannelRuntime {
  id: string;
  name: string;
  type: ChannelType;
  /** Decrypted credentials, never persisted or logged. */
  credentials?: Record<string, string>;
  config: ChannelSendConfig;
}

export interface SmsSendInput {
  to: string;
  body: string;
  mediaUrls?: string[];
  /** Unique key that makes retries and crashes safe (no double sends). */
  idempotencyKey: string;
}

export interface SendResult {
  providerMessageSid: string;
}

export interface SmsProvider {
  readonly kind: ChannelType;
  send(input: SmsSendInput, channel: ChannelRuntime): Promise<SendResult>;
}

// ---------- Provisioning (validate credentials, list numbers, webhooks) ----------

export interface ProviderNumber {
  phone: string;
  /** e.g. ["SMS", "MMS"] */
  capabilities?: string[];
  sid?: string;
}

export interface ProvisionedMessagingService {
  sid: string;
  name: string;
}

/** What a real provider adapter can do at connect time (Channels screen). */
export interface ChannelProvisioning {
  /** Throws when the credentials are wrong — nothing is stored until this passes. */
  validateCredentials(credentials: Record<string, string>): Promise<void>;
  listNumbers(credentials: Record<string, string>): Promise<ProviderNumber[]>;
  listMessagingServices?(credentials: Record<string, string>): Promise<ProvisionedMessagingService[]>;
  /** Point the provider's inbound + delivery-status webhooks at our receivers. */
  setWebhookUrls(
    credentials: Record<string, string>,
    urls: { inboundUrl: string; statusCallbackUrl: string },
  ): Promise<void>;
  /** True when the request really came from the provider (bad signature → reject). */
  verifyWebhook(input: {
    credentials: Record<string, string>;
    url: string;
    rawBody: string;
    headers: Record<string, string | string[] | undefined>;
  }): boolean;
}

/** Twilio error codes → our message statuses (docs/SPEC.md › Channels). */
export const TWILIO_ERROR_MAP: Record<string, { status: "UNDELIVERED" | "FAILED"; permanent: boolean; text: string }> = {
  "30001": { status: "UNDELIVERED", permanent: false, text: "Queue overflow" },
  "30002": { status: "FAILED", permanent: true, text: "Account suspended" },
  "30003": { status: "UNDELIVERED", permanent: true, text: "Phone unreachable" },
  "30004": { status: "FAILED", permanent: true, text: "Message blocked" },
  "30005": { status: "FAILED", permanent: true, text: "Landline or unreachable destination" },
  "30006": { status: "FAILED", permanent: true, text: "Landline or blocked number" },
  "30007": { status: "FAILED", permanent: true, text: "Filtered by carrier" },
  "30008": { status: "UNDELIVERED", permanent: false, text: "Unknown error" },
};

/** Telnyx error codes → our statuses (Telnyx API docs). */
export const TELNYX_ERROR_MAP: Record<string, { status: "UNDELIVERED" | "FAILED"; permanent: boolean; text: string }> = {
  "10009": { status: "FAILED", permanent: true, text: "Unauthorised — bad API key" },
  "10015": { status: "FAILED", permanent: true, text: "No messaging profile found" },
  "40002": { status: "FAILED", permanent: true, text: "Blocked as spam" },
  "40003": { status: "FAILED", permanent: true, text: "Blocked content" },
  "40322": { status: "FAILED", permanent: true, text: "Blocked content" },
  "40318": { status: "UNDELIVERED", permanent: false, text: "Message queue full" },
  "41004": { status: "UNDELIVERED", permanent: false, text: "Number not enabled for messaging" },
};

/** Map any provider failure onto our statuses. Unknown codes: retryable. */
export function mapProviderError(
  map: Record<string, { status: "UNDELIVERED" | "FAILED"; permanent: boolean; text: string }>,
  code: string | null | undefined,
  fallbackText: string,
): { status: "UNDELIVERED" | "FAILED"; permanent: boolean; text: string } {
  if (code && map[code]) return map[code];
  return { status: "UNDELIVERED", permanent: false, text: fallbackText };
}

export class ProviderSendError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly permanent: boolean,
  ) {
    super(`[${code}] ${message}`);
    this.name = "ProviderSendError";
  }
}

/** Statuses a delivery receipt may move a message to. Never moves backwards. */
export const DELIVERY_RANK: Record<string, number> = {
  QUEUED: 0,
  SCHEDULED: 0,
  SENT: 1,
  DELIVERED: 2,
  UNDELIVERED: 1,
  FAILED: 1,
};

export function canMoveStatus(from: string, to: string): boolean {
  return (DELIVERY_RANK[to] ?? 0) > (DELIVERY_RANK[from] ?? 0);
}
