import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
  RawBodyRequest,
  Req,
} from "@nestjs/common";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import type { ChannelProvisioning, SmsProvider } from "@sms/shared";
import type { Request } from "express";
import { PrismaService } from "../prisma/prisma.service";
import { QueueService } from "../channels/queue.service";
import { ProviderRegistry } from "../providers/provider.registry";
import { decryptSecret } from "../common/crypto";

/**
 * Provider webhook intake (docs/API.md › Channels). The provider's signature
 * IS the auth: a bad signature is rejected with 403 before anything is stored.
 * We save the raw WebhookEvent, answer 200 fast, and let a BullMQ job do the
 * work. Duplicates are ignored on the provider's own event id.
 */
@Controller("v1/webhooks")
export class WebhookController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: ProviderRegistry,
    private readonly queue: QueueService,
  ) {}

  @Post(":provider/:channelId")
  @HttpCode(200)
  async receive(
    @Param("provider") provider: string,
    @Param("channelId") channelId: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body() body: Record<string, unknown>,
  ): Promise<{ received: true; duplicate?: boolean }> {
    return this.handle(provider, channelId, req, headers, body, "inbound");
  }

  @Post(":provider/status/:channelId")
  @HttpCode(200)
  async receiveStatus(
    @Param("provider") provider: string,
    @Param("channelId") channelId: string,
    @Req() req: RawBodyRequest<Request>,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body() body: Record<string, unknown>,
  ): Promise<{ received: true; duplicate?: boolean }> {
    return this.handle(provider, channelId, req, headers, body, "status");
  }

  private async handle(
    provider: string,
    channelId: string,
    req: RawBodyRequest<Request>,
    headers: Record<string, string | string[] | undefined>,
    body: Record<string, unknown>,
    kind: "inbound" | "status",
  ): Promise<{ received: true; duplicate?: boolean }> {
    const channel = await this.prisma.channel.findUnique({ where: { id: channelId } });
    if (!channel) throw new NotFoundException("Unknown channel.");
    if (!channel.credentialsEnc) throw new ForbiddenException("Channel has no credentials.");
    const credentials = JSON.parse(decryptSecret(channel.credentialsEnc)) as Record<string, string>;

    const adapter = this.registry.get(channel.type) as SmsProvider & Partial<ChannelProvisioning>;
    if (typeof adapter.verifyWebhook !== "function") throw new ForbiddenException("Provider cannot verify webhooks.");
    const url = `${req.protocol}://${req.headers.host}${req.originalUrl}`;
    const ok = adapter.verifyWebhook({
      credentials,
      url,
      rawBody: req.rawBody?.toString("utf8") ?? "",
      headers,
    });
    if (!ok) throw new ForbiddenException("Bad webhook signature.");

    // The provider's own event id dedupes retries (WebhookEvent.providerEventId).
    const providerEventId = this.eventId(provider, body);
    try {
      const event = await this.prisma.webhookEvent.create({
        data: {
          workspaceId: channel.workspaceId,
          channelId: channel.id,
          kind: `${provider}:${kind}`,
          providerEventId,
          payload: body as object,
        },
      });
      await this.queue.enqueueWebhookEvent(event.id);
      return { received: true };
    } catch {
      // Unique violation on providerEventId = a duplicate delivery: ignored.
      return { received: true, duplicate: true };
    }
  }

  /** The provider's own event/message id — our dedupe key. */
  private eventId(provider: string, body: Record<string, unknown>): string {
    if (provider === "twilio") {
      // A status receipt shares the MessageSid with earlier receipts — the
      // STATUS is what makes this a NEW event (retries replay the same one).
      const status = body.MessageStatus ? `:${body.MessageStatus}` : "";
      return String(body.MessageSid ?? body.CallSid ?? cryptoRandom()) + status;
    }
    if (provider === "telnyx") {
      const data = body.data as Record<string, unknown> | undefined;
      return String(data?.id ?? cryptoRandom());
    }
    if (provider === "signalhouse") {
      return String(body.message_id ?? body.id ?? cryptoRandom());
    }
    return cryptoRandom();
  }
}

function cryptoRandom(): string {
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
