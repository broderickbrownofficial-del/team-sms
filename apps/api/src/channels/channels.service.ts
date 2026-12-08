import { ForbiddenException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ChannelStatus, ChannelType, Prisma, RegistrationStatus } from "@prisma/client";
import { type ChannelProviderType, type Channel as SharedChannel } from "@sms/shared";
import { AuditService } from "../auth/audit.service";
import { decryptSecret, encryptSecret } from "../common/crypto";
import { PrismaService } from "../prisma/prisma.service";
import { ProviderRegistry } from "../providers/provider.registry";

export interface SessionLike {
  id: string;
  role: string;
  workspaceId: string | null;
}

type ChannelRow = Prisma.ChannelGetPayload<{}>;

/** Channel shape for the web app (@sms/shared Channel). */
function channelRow(c: ChannelRow): SharedChannel {
  const config = (c.config ?? {}) as Record<string, unknown>;
  const isBulk = c.type === ("SMS_TWILIO_MESSAGING_SERVICE" as ChannelType);
  return {
    id: c.id,
    workspaceId: c.workspaceId,
    kind: isBulk ? "BULK_SERVICE" : "NUMBER",
    type: c.type as unknown as SharedChannel["type"],
    label: c.name,
    number: c.number,
    messagingServiceSid: c.messagingServiceSid,
    channelKey: `${c.type === ("SMS_TELNYX" as ChannelType) ? "tlnx" : "twlo"}_${c.number?.replace("+", "") ?? c.id}`,
    accountSid: null, // credentials never leave the API
    authToken: null,
    senders: [],
    forwardingNumber: (config.forwardingNumber as string | null) ?? null,
    alphanumericSender: (config.alphanumericSender as string | null) ?? null,
    registrationStatus: c.registrationStatus as SharedChannel["registrationStatus"],
    status: c.status as SharedChannel["status"],
    createdAt: c.createdAt.toISOString(),
  };
}

@Injectable()
export class ChannelsService {
  private readonly logger = new Logger(ChannelsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly registry: ProviderRegistry,
    private readonly audit: AuditService,
  ) {}

  private requireManager(role: string): void {
    if (role === "AGENT") throw new ForbiddenException("Not authorised.");
  }

  private decrypted(channel: ChannelRow): Record<string, string> {
    return channel.credentialsEnc ? (JSON.parse(decryptSecret(channel.credentialsEnc)) as Record<string, string>) : {};
  }

  async list(session: { id: string; role: string; workspaceId: string | null }): Promise<SharedChannel[]> {
    const where: Prisma.ChannelWhereInput = { workspaceId: session.workspaceId ?? undefined };
    // Agents only see channels they are allowed to use (SPEC › Channels);
    // Owner/Admin see every channel in the workspace.
    if (session.role === "AGENT") where.users = { some: { userId: session.id } };
    const rows = await this.prisma.channel.findMany({ where, orderBy: { createdAt: "asc" } });
    return rows.map((c) => channelRow(c));
  }

  async get(session: { id: string; role: string; workspaceId: string | null }, id: string): Promise<SharedChannel> {
    const where: Prisma.ChannelWhereInput = { id, workspaceId: session.workspaceId ?? undefined };
    if (session.role === "AGENT") where.users = { some: { userId: session.id } };
    const c = await this.prisma.channel.findFirst({ where });
    if (!c) throw new NotFoundException("Channel not found.");
    return channelRow(c);
  }

  /**
   * Connect: validate the credentials against the provider FIRST, then store
   * them AES-256-GCM encrypted, then set the provider's webhook URLs (SPEC ›
   * Channels). One number channel + one optional bulk service per workspace.
   */
  async connect(
    session: SessionLike,
    input: {
      type: ChannelProviderType;
      label?: string;
      accountSid?: string;
      authToken?: string;
      apiKey?: string;
      publicKey?: string;
      number?: string;
      messagingServiceSid?: string;
    },
    baseUrl: string,
  ): Promise<SharedChannel> {
    this.requireManager(session.role);
    if (!session.workspaceId) throw new ForbiddenException("No workspace.");
    const provisioning = this.registry.provisioning(input.type);
    if (!provisioning) throw new Error(`Provider ${input.type} is not available yet`);

    const credentials: Record<string, string> = {};
    if (input.type === "SMS_TWILIO" || input.type === "SMS_TWILIO_MESSAGING_SERVICE") {
      credentials.accountSid = input.accountSid ?? "";
      credentials.authToken = input.authToken ?? "";
    } else if (input.type === "SMS_TELNYX") {
      credentials.apiKey = input.apiKey ?? "";
      if (input.publicKey) credentials.publicKey = input.publicKey;
    } else if (input.type === "SMS_SIGNALHOUSE") {
      credentials.apiKey = input.apiKey ?? "";
      credentials.webhookSecret = this.registry.newWebhookSecret();
    }

    // Validate BEFORE storing anything (docs/API.md › connectChannel).
    await provisioning.validateCredentials(credentials);

    // Resolve the number / messaging service and remember its sid for webhook setup.
    let number = input.number ?? null;
    let messagingServiceSid = input.messagingServiceSid ?? null;
    if (input.type === "SMS_TWILIO_MESSAGING_SERVICE") {
      if (!messagingServiceSid) throw new Error("Messaging Service SID is required (MG…).");
      credentials.messagingServiceSid = messagingServiceSid;
    } else if (number) {
      const numbers = await provisioning.listNumbers(credentials);
      const match = numbers.find((n) => n.phone === number);
      if (!match) throw new Error("That number is not on this account.");
      if (match.sid) credentials.numberSid = match.sid;
    }

    // Exactly one number channel + one optional bulk Messaging Service per workspace.
    const existing = await this.prisma.channel.findMany({ where: { workspaceId: session.workspaceId } });
    const isBulk = input.type === "SMS_TWILIO_MESSAGING_SERVICE";
    if (isBulk && existing.some((c) => c.type === ("SMS_TWILIO_MESSAGING_SERVICE" as ChannelType))) {
      throw new ForbiddenException("This workspace already has a bulk Messaging Service channel.");
    }
    if (!isBulk && existing.some((c) => c.type !== ("SMS_TWILIO_MESSAGING_SERVICE" as ChannelType))) {
      throw new ForbiddenException("One number per workspace — this workspace already has a number channel.");
    }

    // Set the inbound + status webhooks on the provider automatically.
    const typeSlug = input.type.toLowerCase().replace(/_/g, "-");
    try {
      await provisioning.setWebhookUrls(credentials, {
        inboundUrl: `${baseUrl}/api/v1/webhooks/${typeSlug}/${"{channelId}"}`,
        statusCallbackUrl: `${baseUrl}/api/v1/webhooks/${typeSlug}/status/{channelId}`,
      });
    } catch (e) {
      this.logger.warn(`Webhook setup failed for ${input.type}: ${String(e)}`);
    }

    // Only the encrypted blob is stored; plaintext credentials never persist.
    const channel = await this.prisma.channel.create({
      data: {
        workspaceId: session.workspaceId,
        type: input.type as unknown as ChannelType,
        name: input.label ?? (isBulk ? "Bulk Messaging Service" : `SMS (${number ?? "number"})`),
        number: isBulk ? null : number,
        messagingServiceSid: isBulk ? messagingServiceSid : null,
        credentialsEnc: encryptSecret(JSON.stringify(credentials)),
        registrationStatus: RegistrationStatus.PENDING,
      },
    });
    // The creator may use the channel; owners/admins are allowed implicitly.
    await this.prisma.channelUser.create({ data: { channelId: channel.id, userId: session.id } }).catch(() => {});
    await this.audit.write(session.workspaceId, session.id, "channel", `${channel.name} connected.`);
    return channelRow(channel);
  }

  async updateDetails(session: SessionLike, id: string, patch: { label?: string; number?: string }): Promise<SharedChannel> {
    this.requireManager(session.role);
    const channel = await this.prisma.channel.findFirst({ where: { id, workspaceId: session.workspaceId ?? undefined } });
    if (!channel) throw new NotFoundException("Channel not found.");
    const config = (channel.config ?? {}) as Record<string, unknown>;
    if (patch.number !== undefined) {
      if (channel.type === ("SMS_TWILIO_MESSAGING_SERVICE" as ChannelType)) {
        throw new ForbiddenException("Bulk channels have no number.");
      }
      config.from = patch.number;
      await this.prisma.channel.update({ where: { id }, data: { number: patch.number, config: config as Prisma.InputJsonValue } });
      await this.prisma.workspace.update({ where: { id: session.workspaceId! }, data: { number: patch.number } });
      await this.audit.write(session.workspaceId, session.id, "channel", `Channel ${channel.name} number updated.`);
    }
    if (patch.label !== undefined) {
      await this.prisma.channel.update({ where: { id }, data: { name: patch.label.trim() || channel.name } });
      await this.audit.write(session.workspaceId, session.id, "channel", "Channel renamed.");
    }
    return this.get(session, id);
  }

  /** Re-encrypt fresh credentials; masked values ("••••") keep the stored ones. */
  async updateAuth(
    session: SessionLike,
    id: string,
    patch: { accountSid?: string; authToken?: string; apiKey?: string; publicKey?: string },
  ): Promise<SharedChannel> {
    this.requireManager(session.role);
    const channel = await this.prisma.channel.findFirst({ where: { id, workspaceId: session.workspaceId ?? undefined } });
    if (!channel) throw new NotFoundException("Channel not found.");
    const credentials = this.decrypted(channel);
    const MASK = "••••";
    if (patch.accountSid && patch.accountSid !== MASK) credentials.accountSid = patch.accountSid;
    if (patch.authToken && patch.authToken !== MASK) credentials.authToken = patch.authToken;
    if (patch.apiKey && patch.apiKey !== MASK) credentials.apiKey = patch.apiKey;
    if (patch.publicKey && patch.publicKey !== MASK) credentials.publicKey = patch.publicKey;
    const provisioning = this.registry.provisioning(channel.type);
    if (provisioning) await provisioning.validateCredentials(credentials);
    await this.prisma.channel.update({
      where: { id },
      data: { credentialsEnc: encryptSecret(JSON.stringify(credentials)) },
    });
    await this.audit.write(session.workspaceId, session.id, "channel-auth", `Channel ${channel.name} credentials updated.`);
    return this.get(session, id);
  }

  async delete(session: SessionLike, id: string, confirmNumber?: string): Promise<void> {
    this.requireManager(session.role);
    const channel = await this.prisma.channel.findFirst({ where: { id, workspaceId: session.workspaceId ?? undefined } });
    if (!channel) throw new NotFoundException("Channel not found.");
    if (channel.number && confirmNumber !== channel.number) {
      throw new Error("Type the channel's number exactly to confirm.");
    }
    await this.prisma.channel.delete({ where: { id } });
    await this.audit.write(session.workspaceId, session.id, "channel", `Channel ${channel.name} deleted.`);
  }

  async setCallForwarding(session: SessionLike, id: string, number: string | null): Promise<void> {
    this.requireManager(session.role);
    const channel = await this.prisma.channel.findFirst({ where: { id, workspaceId: session.workspaceId ?? undefined } });
    if (!channel) throw new NotFoundException("Channel not found.");
    if (number !== null && !/^\+1\d{10}$/.test(number)) throw new Error("Enter a valid US number (E.164).");
    const config = (channel.config ?? {}) as Record<string, unknown>;
    config.forwardingNumber = number;
    await this.prisma.channel.update({ where: { id }, data: { config: config as Prisma.InputJsonValue } });
    await this.audit.write(session.workspaceId, session.id, "channel", `Call forwarding ${number ? "set" : "cleared"} on ${channel.name}.`);
  }

  async setAlphanumericSender(session: SessionLike, id: string, sender: string | null): Promise<void> {
    this.requireManager(session.role);
    const channel = await this.prisma.channel.findFirst({ where: { id, workspaceId: session.workspaceId ?? undefined } });
    if (!channel) throw new NotFoundException("Channel not found.");
    if (sender !== null && (sender.length < 3 || sender.length > 11)) {
      throw new Error("Alphanumeric sender IDs are 3–11 characters.");
    }
    const config = (channel.config ?? {}) as Record<string, unknown>;
    config.alphanumericSender = sender;
    await this.prisma.channel.update({ where: { id }, data: { config: config as Prisma.InputJsonValue } });
    await this.audit.write(session.workspaceId, session.id, "channel", `Alphanumeric sender set on ${channel.name}.`);
  }

  /** Numbers on the account whose credentials were pasted in the form. */
  async listAvailableNumbersWith(
    session: SessionLike,
    type: ChannelProviderType,
    credentials: { accountSid?: string; authToken?: string; apiKey?: string },
  ): Promise<string[]> {
    this.requireManager(session.role);
    const provisioning = this.registry.provisioning(type);
    if (!provisioning) throw new Error(`Provider ${type} is not available yet`);
    const creds: Record<string, string> = {};
    if (credentials.accountSid) creds.accountSid = credentials.accountSid;
    if (credentials.authToken) creds.authToken = credentials.authToken;
    if (credentials.apiKey) creds.apiKey = credentials.apiKey;
    const numbers = await provisioning.listNumbers(creds);
    return numbers.map((n) => n.phone);
  }

  async listAvailableNumbers(session: SessionLike, type: ChannelProviderType): Promise<string[]> {
    this.requireManager(session.role);
    const provisioning = this.registry.provisioning(type);
    if (!provisioning) throw new Error(`Provider ${type} is not available yet`);
    // The credentials come from the FIRST channel of that provider in this
    // workspace (the Channels screen stores one account per provider).
    const sameProvider = await this.prisma.channel.findFirst({
      where: { workspaceId: session.workspaceId ?? undefined, type: type as unknown as ChannelType, credentialsEnc: { not: null } },
    });
    if (!sameProvider) return [];
    const numbers = await provisioning.listNumbers(this.decrypted(sameProvider));
    return numbers.map((n) => n.phone);
  }
}
