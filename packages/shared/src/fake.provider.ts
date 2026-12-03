import { ChannelType, ProviderSendError, type ChannelRuntime, type SendResult, type SmsProvider, type SmsSendInput } from "./provider";

/**
 * In-memory provider for development and tests. Never touches the network.
 * Set FAKE_FAILURE_RATE (0..1) to simulate permanent and temporary errors.
 */
export class FakeProvider implements SmsProvider {
  readonly kind = ChannelType.FAKE;

  async send(input: SmsSendInput, _channel: ChannelRuntime): Promise<SendResult> {
    void _channel;
    await new Promise((resolve) => setTimeout(resolve, 25));

    const rate = Number(process.env.FAKE_FAILURE_RATE ?? 0);
    if (rate > 0 && Math.random() < rate) {
      const permanent = Math.random() < 0.5;
      throw new ProviderSendError(
        permanent ? "30006" : "30005",
        "FakeProvider simulated failure",
        permanent,
      );
    }

    const sid = `FAKE${crypto.randomUUID().replace(/-/g, "").toUpperCase()}`;
    return { providerMessageSid: sid };
  }
}
