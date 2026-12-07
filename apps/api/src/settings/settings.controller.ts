import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import crypto from "node:crypto";
import { AuditService } from "../auth/audit.service";
import { AuthService } from "../auth/auth.service";
import { RequestWithUser, SessionGuard } from "../auth/session.guard";
import { PrismaService } from "../prisma/prisma.service";
import { SettingsService } from "./settings.service";

@UseGuards(SessionGuard)
@Controller("v1")
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private ws(req: RequestWithUser): string {
    if (!req.user.workspaceId) throw new ForbiddenException("No workspace.");
    return req.user.workspaceId;
  }

  private manager(req: RequestWithUser): void {
    if (req.user.role === "AGENT") throw new ForbiddenException("Not authorised.");
  }

  // ---------- settings ----------

  @Get("settings/business")
  async getBusinessProfile(@Req() req: RequestWithUser) {
    return this.settings.getBusinessProfile(req.user.workspaceId);
  }

  @Put("settings/business")
  async updateBusinessProfile(
    @Req() req: RequestWithUser,
    @Body() body: { businessName: string; timezone: string },
  ) {
    return this.settings.updateBusinessProfile(req.user, body);
  }

  @Patch("me")
  async updateMyProfile(
    @Req() req: RequestWithUser,
    @Body() body: { displayName?: string; photoUrl?: string | null; signature?: string | null },
  ) {
    return this.settings.updateMyProfile(req.user, body);
  }

  @Post("me/password")
  @HttpCode(204)
  async changePassword(@Req() req: RequestWithUser, @Body() body: { current: string; next: string }) {
    await this.settings.changePassword(req.user, body);
  }


  @Get("me/preferences")
  async getPreferences(@Req() req: RequestWithUser) {
    return this.settings.getPreferences(req.user.id);
  }

  @Patch("me/preferences")
  async updatePreferences(@Req() req: RequestWithUser, @Body() body: Record<string, unknown>) {
    return this.settings.updatePreferences(req.user.id, body);
  }

  // ---------- API keys (hashed; the full key is shown exactly once) ----------

  @Get("keys")
  async listApiKeys(@Req() req: RequestWithUser) {
    this.manager(req);
    const rows = await this.prisma.apiKey.findMany({
      where: { workspaceId: this.ws(req), disabledAt: null },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((k) => ({
      id: k.id,
      label: k.label,
      prefix: k.prefix,
      createdAt: k.createdAt.toISOString(),
      lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
      revokedAt: k.disabledAt?.toISOString() ?? null,
    }));
  }

  @Post("keys")
  @HttpCode(200)
  async createApiKey(@Req() req: RequestWithUser, @Body() body: { label?: string }) {
    this.manager(req);
    // sk_live_… — only the SHA-256 hash is stored; the full key is returned ONCE.
    const secret = `sk_live_${crypto.randomBytes(24).toString("hex")}`;
    const keyHash = crypto.createHash("sha256").update(secret).digest("hex");
    const info = await this.prisma.apiKey.create({
      data: {
        workspaceId: this.ws(req),
        label: body.label?.trim() || "Default key",
        keyHash,
        prefix: secret.slice(0, 12),
        createdById: req.user.id,
      },
    });
    await this.audit.write(this.ws(req), req.user.id, "api-key", `API key "${info.label}" created (${info.prefix}…).`);
    return {
      info: {
        id: info.id, label: info.label, prefix: info.prefix,
        createdAt: info.createdAt.toISOString(), lastUsedAt: null, revokedAt: null,
      },
      key: secret,
    };
  }

  @Delete("keys/:id")
  @HttpCode(204)
  async revokeApiKey(@Req() req: RequestWithUser, @Param("id") id: string) {
    this.manager(req);
    const key = await this.prisma.apiKey.findFirst({ where: { id, workspaceId: this.ws(req) } });
    if (!key) throw new NotFoundException("Key not found.");
    await this.prisma.apiKey.update({ where: { id }, data: { disabledAt: new Date() } });
    await this.audit.write(this.ws(req), req.user.id, "api-key", `API key "${key.label ?? key.prefix}" revoked.`);
  }

  // ---------- outgoing webhooks (signed; deliveries logged + retried) ----------

  @Get("webhooks")
  async listWebhooks(@Req() req: RequestWithUser) {
    const rows = await this.prisma.outgoingWebhook.findMany({
      where: { workspaceId: this.ws(req) },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((w) => ({
      id: w.id, url: w.url, events: w.events, active: w.active, createdAt: w.createdAt.toISOString(),
    }));
  }

  @Post("webhooks")
  @HttpCode(200)
  async createWebhook(@Req() req: RequestWithUser, @Body() body: { url: string; events: string[] }) {
    this.manager(req);
    if (!/^https:\/\//.test(body.url?.trim() ?? "")) throw new ForbiddenException("Enter a valid https:// URL.");
    const secret = `whsec_${crypto.randomBytes(18).toString("hex")}`;
    const w = await this.prisma.outgoingWebhook.create({
      data: { workspaceId: this.ws(req), url: body.url.trim(), secret, events: body.events ?? [] },
    });
    await this.audit.write(this.ws(req), req.user.id, "webhook", `Webhook created for ${w.url}.`);
    return {
      info: { id: w.id, url: w.url, events: w.events, active: w.active, createdAt: w.createdAt.toISOString() },
      secret,
    };
  }

  @Patch("webhooks/:id")
  @HttpCode(204)
  async setWebhookActive(@Req() req: RequestWithUser, @Param("id") id: string, @Body() body: { active: boolean }) {
    const w = await this.prisma.outgoingWebhook.findFirst({ where: { id, workspaceId: this.ws(req) } });
    if (!w) throw new NotFoundException("Webhook not found.");
    await this.prisma.outgoingWebhook.update({ where: { id }, data: { active: body.active } });
  }

  @Delete("webhooks/:id")
  @HttpCode(204)
  async deleteWebhook(@Req() req: RequestWithUser, @Param("id") id: string) {
    const w = await this.prisma.outgoingWebhook.findFirst({ where: { id, workspaceId: this.ws(req) } });
    if (!w) throw new NotFoundException("Webhook not found.");
    await this.prisma.outgoingWebhook.delete({ where: { id } });
    await this.audit.write(this.ws(req), req.user.id, "webhook", "Webhook deleted.");
  }

  // ---------- audit log ----------

  @Get("audit")
  async listAuditLog(@Req() req: RequestWithUser, @Query("action") action?: string) {
    const raw = await this.prisma.auditLog.findMany({
      where: { workspaceId: this.ws(req), ...(action ? { action } : {}) },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    const rows = await Promise.all(
      raw.map(async (a) => ({
        id: a.id, workspaceId: a.workspaceId, action: a.action,
        detail: (a.metadata as { detail?: string } | null)?.detail ?? "",
        person: a.actorId ? ((await this.prisma.user.findUnique({ where: { id: a.actorId } }))?.displayName ?? null) : null,
        targetType: a.targetType, targetId: a.targetId,
        at: a.createdAt.toISOString(),
      })),
    );
    return rows;
  }

  // ---------- workspace delete ----------

  @Post("workspace/delete")
  @HttpCode(202)
  async requestWorkspaceDelete(@Req() req: RequestWithUser, @Body() body: { confirmName: string }) {
    if (req.user.role !== "OWNER") throw new ForbiddenException("Only the Owner can delete the workspace.");
    const ws = await this.prisma.workspace.findUnique({ where: { id: this.ws(req) } });
    if (body.confirmName !== ws?.name) throw new ForbiddenException("Type the workspace name exactly to confirm.");
    await this.audit.write(ws.id, req.user.id, "workspace-delete", "Workspace deletion requested (mock).");
  }
}
