export const ChannelType = {
  FAKE: "FAKE",
  TWILIO_NUMBER: "TWILIO_NUMBER",
  TWILIO_MESSAGING_SERVICE: "TWILIO_MESSAGING_SERVICE",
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
