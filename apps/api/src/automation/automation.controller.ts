import { BadRequestException, Body, Controller, ForbiddenException, Get, Headers, HttpCode, NotFoundException, Param, Patch, Post, Req, UnauthorizedException, UseGuards } from "@nestjs/common";
import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import type { Request } from "express";
import type { RequestWithUser } from "../auth/session.guard";
import { SessionGuard } from "../auth/session.guard";
import { PrismaService } from "../prisma/prisma.service";
import { QueueService } from "../channels/queue.service";

/** Auto action rules (SPEC › Auto actions), internal chat, and the public
 *  API-key send-message endpoint (docs/SPEC.md › Settings › API). */
@UseGuards(SessionGuard)
@Controller("v1")
export class AutomationController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
  ) {}

  private ws(req: RequestWithUser): string {
    if (!req.user?.workspaceId) throw new ForbiddenException("No workspace.");
    return req.user.workspaceId;
  }

  private async ensureRules(workspaceId: string): Promise<void> {
    // The defaults mirror the mock (docs/SPEC.md › Auto actions).
    const defaults = [
      { type: "AFTER_HOURS_REPLY", enabled: false },
      { type: "AUTO_ARCHIVE_ON_OPTOUT", enabled: true },
      { type: "BLOCK_ON_ERROR", enabled: true },
      { type: "BLOCK_ON_KEYWORD", enabled: false },
      { type: "MOVE_ON_REPLY", enabled: false },
    ];
    for (const d of defaults) {
      this.prisma.autoAction
        .upsert({
          where: { workspaceId_type: { workspaceId, type: d.type as never } },
          update: {},
          create: { workspaceId, type: d.type as never, enabled: d.enabled },
        })
        .catch(() => {});
    }
  }

  // ---------- auto actions ----------

  @Get("auto-actions")
  async listAutoActions(@Req() req: RequestWithUser) {
    const ws = this.ws(req);
    await this.ensureRules(ws);
    const rows = await this.prisma.autoAction.findMany({ where: { workspaceId: ws } });
    return rows.map((r) => ({
      id: r.id, workspaceId: r.workspaceId, type: r.type, label: this.labelFor(r.type),
      enabled: r.enabled, config: r.config,
    }));
  }

  @Patch("auto-actions/:type")
  async updateAutoAction(
    @Req() req: RequestWithUser,
    @Param("type") type: string,
    @Body() body: { enabled?: boolean; config?: Record<string, unknown> },
  ) {
    const ws = this.ws(req);
    await this.ensureRules(ws);
    const rule = await this.prisma.autoAction.findUnique({
      where: { workspaceId_type: { workspaceId: ws, type: type as never } },
    });
    if (!rule) throw new NotFoundException("Rule not found.");
    if (req.user.role === "AGENT") throw new ForbiddenException("Not authorised.");
    const updated = await this.prisma.autoAction.update({
      where: { id: rule.id },
      data: {
        enabled: body.enabled ?? rule.enabled,
        config: (body.config ?? rule.config) as Prisma.InputJsonValue,
      },
    });
    await this.prisma.autoActionLog.create({
      data: { workspaceId: ws, type: updated.type, at: new Date(), detail: `Rule ${updated.enabled ? "enabled" : "disabled"} (settings updated).` },
    });
    return {
      id: updated.id, workspaceId: updated.workspaceId, type: updated.type,
      label: this.labelFor(updated.type), enabled: updated.enabled, config: updated.config,
    };
  }

  @Get("auto-actions/log")
  async listAutoActionLog(@Req() req: RequestWithUser) {
    const ws = this.ws(req);
    await this.ensureRules(ws);
    const rows = await this.prisma.autoActionLog.findMany({
      where: { workspaceId: ws },
      orderBy: { at: "desc" },
      take: 50,
    });
    return rows.map((r) => ({ id: r.id, workspaceId: r.workspaceId, type: r.type, at: r.at.toISOString(), detail: r.detail }));
  }

  private labelFor(type: string): string {
    const labels: Record<string, string> = {
      AFTER_HOURS_REPLY: "After-hours auto reply",
      AUTO_ARCHIVE_ON_OPTOUT: "Auto archive on opt-out",
      BLOCK_ON_ERROR: "Block contact on error",
      BLOCK_ON_KEYWORD: "Block on keyword",
      MOVE_ON_REPLY: "Move contact on reply",
      FALLBACK_CHANNEL: "Fallback channel on error",
      RECURRING_MESSAGING: "Recurring messaging",
    };
    return labels[type] ?? type;
  }

  // ---------- internal chat ----------

  @Get("chat")
  async listInternalChat(@Req() req: RequestWithUser) {
    const ws = this.ws(req);
    const rows = await this.prisma.internalMessage.findMany({
      where: { workspaceId: ws },
      orderBy: { createdAt: "asc" },
      take: 200,
    });
    return rows.map((m) => ({
      id: m.id, workspaceId: m.workspaceId, authorId: m.authorId,
      authorName: m.authorName, body: m.body, mediaUrls: [], createdAt: m.createdAt.toISOString(),
    }));
  }

  @Post("chat")
  @HttpCode(200)
  async sendInternalChat(@Req() req: RequestWithUser, @Body() body: { body: string }) {
    const ws = this.ws(req);
    if (!body.body?.trim()) throw new BadRequestException("Write a message.");
    const m = await this.prisma.internalMessage.create({
      data: {
        workspaceId: ws,
        authorId: req.user.id,
        authorName: req.user.displayName,
        body: body.body,
      },
    });
    this.queue.publishWsEvent(ws, "chat:new", {
      id: m.id, workspaceId: ws, authorId: m.authorId, authorName: m.authorName,
      body: m.body, mediaUrls: [], createdAt: m.createdAt.toISOString(),
    });
    return {
      id: m.id, workspaceId: m.workspaceId, authorId: m.authorId, authorName: m.authorName,
      body: m.body, mediaUrls: [], createdAt: m.createdAt.toISOString(),
    };
  }

}

/** Public endpoint authenticated with X-API-Key (docs/SPEC.md › Settings › API). */
@Controller("v1/api")
export class ApiSendController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
  ) {}

  @Post("send-message")
  @HttpCode(200)
  async apiSendMessage(
    @Headers("x-api-key") apiKeyHeader: string | undefined,
    @Body() body: { to: string; body: string },
  ) {
    if (!apiKeyHeader) throw new UnauthorizedException("X-API-Key is required.");
    const keyHash = crypto.createHash("sha256").update(apiKeyHeader.trim()).digest("hex");
    const key = await this.prisma.apiKey.findUnique({ where: { keyHash } });
    if (!key || key.disabledAt) throw new UnauthorizedException("Invalid API key.");
    await this.prisma.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } });
    const workspaceId = key.workspaceId;
    if (!body.to || !body.body?.trim()) throw new BadRequestException("to and body are required.");

    let contact = await this.prisma.contact.findFirst({ where: { workspaceId, phone: body.to } });
    if (!contact) {
      contact = await this.prisma.contact.create({
        data: { workspaceId, phone: body.to, consentSource: "API", consentAt: new Date() },
      });
    }
    if (contact.optedOutAt) throw new ForbiddenException("That number opted out — it can never be messaged.");
    if (contact.blocked) throw new ForbiddenException("That number is blocked.");

    let conv = await this.prisma.conversation.findFirst({
      where: { workspaceId, contactId: contact.id, status: "INBOX" },
    });
    if (!conv) {
      const channel = await this.prisma.channel.findFirst({ where: { workspaceId, number: { not: null } } })
        ?? (await this.prisma.channel.findFirst({ where: { workspaceId } }));
      if (!channel) throw new BadRequestException("No channel connected yet — connect a number in the Channels screen.");
      conv = await this.prisma.conversation.create({
        data: { workspaceId, contactId: contact.id, channelId: channel.id },
      });
    }
    const message = await this.prisma.message.create({
      data: {
        workspaceId,
        conversationId: conv.id,
        direction: "OUTBOUND",
        status: "QUEUED",
        body: body.body,
        senderName: "API",
        to: body.to,
        idempotencyKey: `api-${crypto.randomUUID()}`,
      },
    });
    this.queue.publishWsEvent(workspaceId, "message:new", {
      conversationId: conv.id,
      message: { id: message.id, direction: "OUTBOUND", body: message.body, senderName: "API" },
    });
    return {
      id: message.id,
      conversationId: conv.id,
      status: message.status,
      to: message.to,
      body: message.body,
      createdAt: message.createdAt.toISOString(),
    };
  }
}
