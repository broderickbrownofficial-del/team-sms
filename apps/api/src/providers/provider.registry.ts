import { Injectable } from "@nestjs/common";
import { ChannelType, FakeProvider, type ChannelProvisioning, type ChannelRuntime, type SmsProvider } from "@sms/shared";
import { decryptSecret } from "../common/crypto";
import { SignalHouseProvider, newWebhookSecret } from "./signalhouse.provider";
import { TelnyxProvider } from "./telnyx.provider";
import { TwilioProvider } from "./twilio.provider";

/**
 * Registry of provider adapters. Every channel type is an adapter behind the
 * same interface, so later providers don't change the inbox, contacts or
 * campaigns. Each adapter also knows how to provision its own credentials:
 * validate, list numbers and set webhook URLs (SPEC › Channels).
 */
@Injectable()
export class ProviderRegistry {
  private readonly providers = new Map<string, SmsProvider & Partial<ChannelProvisioning>>([
    [ChannelType.FAKE, new FakeProvider()],
    [ChannelType.SMS_TWILIO, new TwilioProvider()],
    [ChannelType.SMS_TWILIO_MESSAGING_SERVICE, new TwilioProvider()],
    [ChannelType.SMS_TELNYX, new TelnyxProvider()],
    [ChannelType.SMS_SIGNALHOUSE, new SignalHouseProvider()],
  ]);

  get(kind: string): SmsProvider {
    const provider = this.providers.get(kind);
    if (!provider) {
      throw new Error(`Provider ${kind} is not available yet`);
    }
    return provider;
  }

  /** Provisioning capability, or null for providers that don't support it. */
  provisioning(kind: string): ChannelProvisioning | null {
    const provider = this.providers.get(kind);
    if (!provider || typeof provider.validateCredentials !== "function") return null;
    return provider as ChannelProvisioning;
  }

  register(kind: string, provider: SmsProvider): void {
    this.providers.set(kind, provider);
  }

  /** A fresh secret for per-channel webhook signing (SignalHouse). */
  newWebhookSecret(): string {
    return newWebhookSecret();
  }

  /**
   * Resolve the adapter for a channel and hand it a runtime with decrypted
   * credentials. Decryption happens here and never leaves this object.
   */
  forChannel(channel: {
    id: string;
    name: string;
    type: string;
    credentialsEnc?: string | null;
    config?: unknown;
  }): { provider: SmsProvider; runtime: ChannelRuntime } {
    const provider = this.get(channel.type);
    const credentials = channel.credentialsEnc
      ? (JSON.parse(decryptSecret(channel.credentialsEnc)) as Record<string, string>)
      : undefined;
    const config = (channel.config ?? {}) as Record<string, unknown>;
    return {
      provider,
      runtime: {
        id: channel.id,
        name: channel.name,
        type: channel.type as ChannelRuntime["type"],
        credentials,
        config: {
          from: (config.from as string | null) ?? null,
          messagingServiceSid: (config.messagingServiceSid as string | null) ?? null,
        },
      },
    };
  }
}
