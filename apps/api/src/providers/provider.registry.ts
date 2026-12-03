import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import {
  ChannelType,
  FakeProvider,
  type ChannelRuntime,
  type SmsProvider,
} from "@sms/shared";
import { decryptSecret } from "../common/crypto";

/**
 * Registry of provider adapters. Every channel type is an adapter behind the
 * same interface, so later providers don't change the inbox, contacts or
 * campaigns. Twilio arrives in build step 4; Telnyx later.
 */
@Injectable()
export class ProviderRegistry {
  private readonly providers = new Map<string, SmsProvider>([
    [ChannelType.FAKE, new FakeProvider()],
  ]);

  get(kind: string): SmsProvider {
    const provider = this.providers.get(kind);
    if (!provider) {
      throw new ServiceUnavailableException(`Provider ${kind} is not available yet`);
    }
    return provider;
  }

  register(kind: string, provider: SmsProvider): void {
    this.providers.set(kind, provider);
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
