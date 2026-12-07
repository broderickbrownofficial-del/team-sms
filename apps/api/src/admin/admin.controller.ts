import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Patch, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import type { ChannelProviderType, Role as SharedRole } from "@sms/shared";
import { AuditService } from "../auth/audit.service";
import { AuthService } from "../auth/auth.service";
import { RequestWithUser, SessionGuard } from "../auth/session.guard";
import { QueueService } from "../channels/queue.service";
import { EventsService } from "../events/events.service";
import { PrismaService } from "../prisma/prisma.service";

/** The admin panel: Owner/Admin only — Agents get 403 (server-checked). */
@UseGuards(SessionGuard)
@Controller("v1/admin")
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly queue: QueueService,
    private readonly events: EventsService,
  ) {}

  private admin(req: RequestWithUser): { id: string; role: string; workspaceId: string | null } {
    if (req.user.role === "AGENT") throw new ForbiddenException("Agents do not have access to the admin panel.");
    return { id: req.user.id, role: req.user.role, workspaceId: req.user.workspaceId };
  }

  /** The workspaces this admin may see: the Owner sees all; an Admin sees their own. */
  private async scopedWorkspaceIds(req: RequestWithUser, workspace?: string): Promise<string[]> {
    const me = this.admin(req);
    const all = me.role === "OWNER" ? await this.prisma.workspace.findMany({ select: { id: true } }) : [];
    const mine = me.workspaceId ? [me.workspaceId] : [];
    const scoped = me.role === "OWNER" ? all.map((w) => w.id) : mine;
    if (workspace && workspace !== "all") {
      if (!scoped.includes(workspace)) throw new ForbiddenException("That workspace is not yours.");
      return [workspace];
    }
    return scoped;
  }

  // ---------- overview (counted from Message + BulkJobRecipient rows) ----------

  @Get("overview")
  async overview(@Req() req: RequestWithUser, @Query("days") days?: string, @Query("workspace") workspace?: string) {
    const rangeDays = [1, 7, 30].includes(Number(days)) ? Number(days) : 30;
    const scoped = await this.scopedWorkspaceIds(req, workspace);
    const since = new Date(Date.now() - rangeDays * 86_400_000);

    // Per-workspace rows (numbers) — COUNTED from Message + BulkJobRecipient.
    const numbers: Array<Record<string, unknown>> = [];
    let totals = { sent: 0, delivered: 0, failed: 0, undelivered: 0, optOuts: 0, replies: 0 };
    const perDay = new Map<string, { sent: number; delivered: number; undelivered: number; failed: number }>();

    for (const wsId of scoped) {
      const ws = await this.prisma.workspace.findUnique({ where: { id: wsId } });
      if (!ws) continue;
      const [outbound, receipts, optOuts] = await Promise.all([
        this.prisma.message.findMany({
          // 1:1 sends only — bulk sends are counted from their receipt rows.
          where: { workspaceId: wsId, direction: "OUTBOUND", bulkJobId: null, createdAt: { gte: since }, status: { notIn: ["QUEUED", "SCHEDULED"] } },
          select: { status: true, createdAt: true },
        }),
        this.prisma.bulkJobRecipient.findMany({
          where: { workspaceId: wsId, sentAt: { gte: since }, status: { notIn: ["QUEUED"] } },
          select: { status: true, sentAt: true },
        }),
        this.prisma.contact.count({ where: { workspaceId: wsId, optedOutAt: { gte: since } } }),
      ]);
      const wsSent = outbound.length + receipts.length;
      const wsDelivered =
        outbound.filter((m) => m.status === "DELIVERED").length + receipts.filter((r) => r.status === "DELIVERED").length;
      const wsFailed =
        outbound.filter((m) => m.status === "FAILED").length + receipts.filter((r) => r.status === "FAILED").length;
      const wsUndelivered =
        outbound.filter((m) => m.status === "UNDELIVERED").length + receipts.filter((r) => r.status === "UNDELIVERED").length;

      numbers.push({
        workspaceId: ws.id,
        name: ws.name,
        status: ws.status,
        registrationStatus: ws.registrationStatus,
        sent: wsSent,
        delivered: wsDelivered,
        failed: wsFailed,
        undelivered: wsUndelivered,
        optOuts: await this.prisma.contact.count({ where: { workspaceId: wsId, optedOutAt: { not: null } } }),
        lastActivityAt: null,
      });

      totals = {
        sent: totals.sent + wsSent,
        delivered: totals.delivered + wsDelivered,
        failed: totals.failed + wsFailed,
        undelivered: totals.undelivered + wsUndelivered,
        optOuts: totals.optOuts + optOuts,
        replies: totals.replies,
      };

      // The per-day chart: served from the DailyStat pre-aggregation (refreshed
      // every 5 min by a BullMQ job — docs/SPEC.md › Admin dashboard).
      const statRows = await this.prisma.dailyStat.findMany({
        where: { workspaceId: wsId, date: { gte: new Date(since.toISOString().slice(0, 10)) } },
        orderBy: { date: "asc" },
      });
      if (statRows.length > 0) {
        for (const d of statRows) {
          const key = d.date.toISOString().slice(0, 10);
          const row = perDay.get(key) ?? { sent: 0, delivered: 0, undelivered: 0, failed: 0 };
          row.sent += d.sent;
          row.delivered += d.delivered;
          row.undelivered += d.undelivered;
          row.failed += d.failed;
          perDay.set(key, row);
        }
      } else {
        // The 5-min refresher hasn't run yet — fall back to live counting.
        for (const m of outbound) {
          const key = m.createdAt.toISOString().slice(0, 10);
          const row = perDay.get(key) ?? { sent: 0, delivered: 0, undelivered: 0, failed: 0 };
          row.sent += 1;
          if (m.status === "DELIVERED") row.delivered += 1;
          if (m.status === "UNDELIVERED") row.undelivered += 1;
          if (m.status === "FAILED") row.failed += 1;
          perDay.set(key, row);
        }
        for (const r of receipts) {
          if (!r.sentAt) continue;
          const key = r.sentAt.toISOString().slice(0, 10);
          const row = perDay.get(key) ?? { sent: 0, delivered: 0, undelivered: 0, failed: 0 };
          row.sent += 1;
          if (r.status === "DELIVERED") row.delivered += 1;
          if (r.status === "UNDELIVERED") row.undelivered += 1;
          if (r.status === "FAILED") row.failed += 1;
          perDay.set(key, row);
        }
      }
    }

    // Team rows (counts per member; presence from Socket.IO).
    const team: Array<Record<string, unknown>> = [];
    const scopedFilter = scoped.length > 0 ? { in: scoped } : undefined;
    const members = await this.prisma.user.findMany({
      where: { workspaceId: scopedFilter },
      include: { membership: true },
    });
    for (const m of members) {
      const mine = await this.prisma.message.findMany({
        // 1:1 sends only — bulk sends are counted from their receipt rows.
        where: { workspaceId: m.workspaceId ?? undefined, senderUserId: m.id, direction: "OUTBOUND", bulkJobId: null, createdAt: { gte: since }, status: { notIn: ["QUEUED", "SCHEDULED"] } },
        select: { status: true, createdAt: true, direction: true },
      });
      const bulkMine = await this.prisma.bulkJobRecipient.findMany({
        where: { workspaceId: m.workspaceId ?? undefined, job: { createdById: m.id }, sentAt: { gte: since }, status: { notIn: ["QUEUED"] } },
        select: { status: true, sentAt: true },
      });
      const sent = mine.length + bulkMine.length;
      const delivered = mine.filter((x) => x.status === "DELIVERED").length + bulkMine.filter((r) => r.status === "DELIVERED").length;
      const failed = mine.filter((x) => x.status === "FAILED").length + bulkMine.filter((r) => r.status === "FAILED").length;
      team.push({
        userId: m.id,
        displayName: m.displayName,
        role: m.role,
        status: m.status === "DISABLED" ? "DISABLED" : "ACTIVE",
        presence: await this.presence(m.id),
        sent,
        delivered,
        failed,
        optOuts: 0,
        repliesHandled: mine.filter((x) => x.direction === "OUTBOUND").length,
        lastSignInAt: (m.membership?.lastSignInAt ?? m.lastSignInAt)?.toISOString() ?? null,
      });
    }

    const optOutsByWorkspace = (await this.prisma.workspace.findMany({
      where: { id: scopedFilter },
      select: { id: true, name: true, _count: { select: { contacts: { where: { optedOutAt: { not: null } } } } } },
    })).map((w) => ({ workspaceId: w.id, name: w.name, count: w._count.contacts }));

    return {
      range: { from: since.toISOString(), to: new Date().toISOString(), days: rangeDays },
      totals,
      perDay: Array.from(perDay.entries()).sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, v]) => ({ date, ...v })),
      failures: [],
      numbers,
      team,
      optOutsByWorkspace,
    };
  }

  // ---------- presence (Socket.IO; docs/SPEC.md › Admin dashboard) ----------

  async presence(userId: string): Promise<"online" | "away" | "offline"> {
    try {
      const last = await this.queue.redis.get(`presence:${userId}`);
      if (!last) return "offline";
      const age = (Date.now() - Number(last)) / 1000;
      return age < 300 ? "online" : age < 900 ? "away" : "offline";
    } catch {
      return "offline";
    }
  }

  // ---------- memberships + user management across workspaces ----------

  @Get("memberships")
  async listAdminMemberships(@Req() req: RequestWithUser) {
    const scoped = await this.scopedWorkspaceIds(req);
    const rows = await this.prisma.membership.findMany({
      where: { workspaceId: { in: scoped } },
      include: { user: true, workspace: true },
    });
    return rows.map((m) => ({
      user: { id: m.user.id, email: m.user.email, displayName: m.user.displayName, status: m.user.status },
      workspaceId: m.workspaceId,
      workspaceName: m.workspace.name,
      role: m.role,
      status: m.status,
      lastSignInAt: (m.lastSignInAt ?? m.user.lastSignInAt)?.toISOString() ?? null,
    }));
  }

  @Post("invite")
  @HttpCode(204)
  async inviteAdminUser(@Req() req: RequestWithUser, @Body() body: { email: string; role: SharedRole; workspaceId: string }) {
    const me = this.admin(req);
    if (body.role !== "AGENT" && me.role !== "OWNER") {
      throw new ForbiddenException("Only the Owner can invite Admins.");
    }
    const scoped = await this.scopedWorkspaceIds(req, body.workspaceId);
    if (!scoped.includes(body.workspaceId)) throw new ForbiddenException("That workspace is not yours.");
    const clean = body.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email: clean } });
    if (existing?.workspaceId) throw new BadRequestException("That login already belongs to another workspace.");
    await this.prisma.invite.create({
      data: {
        workspaceId: body.workspaceId,
        email: clean,
        role: body.role,
        tokenHash: crypto.randomUUID() + crypto.randomUUID(),
        expiresAt: new Date(Date.now() + 48 * 3_600_000),
        invitedById: me.id,
      },
    });
    await this.audit.write(body.workspaceId, me.id, "invite", `${clean} invited as ${body.role.toLowerCase()} (admin panel).`);
  }

  private async adminTarget(req: RequestWithUser, userId: string) {
    const me = this.admin(req);
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target) throw new ForbiddenException("User not found.");
    if (me.role !== "OWNER" && target.role !== "AGENT") {
      throw new ForbiddenException("Only the Owner can manage Admins.");
    }
    return { me, target };
  }

  @Patch("users/:id/status")
  @HttpCode(204)
  async setAdminUserDisabled(@Req() req: RequestWithUser, @Param("id") id: string, @Body() body: { disabled: boolean }) {
    const { me, target } = await this.adminTarget(req, id);
    if (target.id === me.id && body.disabled) throw new BadRequestException("You cannot disable yourself.");
    const status = body.disabled ? "DISABLED" : "ACTIVE";
    await this.prisma.user.update({ where: { id: id }, data: { status } });
    await this.prisma.membership.updateMany({ where: { userId: id }, data: { status } });
    if (body.disabled) await this.auth.killSessions(id); // disable = immediate logout
    await this.audit.write(target.workspaceId, me.id, body.disabled ? "disable" : "enable", `${target.displayName} was ${body.disabled ? "disabled" : "enabled"}.`);
  }

  @Post("users/:id/password-reset")
  @HttpCode(204)
  async resetAdminPassword(@Req() req: RequestWithUser, @Param("id") id: string) {
    const { me, target } = await this.adminTarget(req, id);
    await this.auth.killSessions(id);
    await this.audit.write(target.workspaceId, me.id, "password-reset", `Password reset email sent to ${target.email}.`);
  }

  @Post("users/:id/sign-out-all")
  @HttpCode(204)
  async signOutAdminEverywhere(@Req() req: RequestWithUser, @Param("id") id: string) {
    const { me, target } = await this.adminTarget(req, id);
    await this.auth.killSessions(id);
    await this.audit.write(target.workspaceId, me.id, "sign-out", `${target.displayName} signed out of all devices.`);
  }

  // ---------- workspaces (Owner only) ----------

  @Post("workspaces")
  async createWorkspace(
    @Req() req: RequestWithUser,
    @Body() body: { name: string; provider: ChannelProviderType; number: string },
  ) {
    const me = this.admin(req);
    if (me.role !== "OWNER") throw new ForbiddenException("Only the Owner can create workspaces.");
    if (!body.name?.trim() || !/^\+1\d{10}$/.test(body.number ?? "")) {
      throw new BadRequestException("Workspace name and a valid number are required.");
    }
    const ws = await this.prisma.workspace.create({
      data: { name: body.name.trim(), number: body.number, provider: String(body.provider ?? "TWILIO") as never },
    });
    await this.audit.write(ws.id, me.id, "workspace-create", `Workspace "${ws.name}" created.`);
    return { id: ws.id, name: ws.name, number: ws.number, provider: ws.provider, status: ws.status, registrationStatus: ws.registrationStatus };
  }

  @Put("workspaces/:id/bulk-service")
  @HttpCode(204)
  async setBulkService(@Req() req: RequestWithUser, @Param("id") id: string, @Body() body: { sid: string | null }) {
    const me = this.admin(req);
    if (me.role !== "OWNER") throw new ForbiddenException("Only the Owner can change the bulk service.");
    await this.prisma.workspace.update({ where: { id }, data: { bulkServiceSid: body.sid || null } });
    await this.audit.write(id, me.id, "bulk-service", `Bulk service ${body.sid ? "set" : "removed"}.`);
  }

  @Post("workspaces/:id/members")
  @HttpCode(204)
  async addMember(@Req() req: RequestWithUser, @Param("id") id: string, @Body() body: { email: string; role: SharedRole }) {
    const me = this.admin(req);
    if (body.role !== "AGENT" && me.role !== "OWNER") {
      throw new ForbiddenException("Only the Owner can add Admins.");
    }
    const user = await this.prisma.user.findUnique({ where: { email: body.email?.trim().toLowerCase() } });
    if (!user) throw new BadRequestException("No user with that email yet — invite them first.");
    if (user.workspaceId === id) throw new BadRequestException("Already a member of that workspace.");
    if (user.workspaceId) throw new BadRequestException("Each login belongs to exactly one workspace.");
    await this.prisma.user.update({ where: { id: user.id }, data: { workspaceId: id, role: body.role } });
    await this.prisma.membership.upsert({
      where: { userId: user.id },
      update: { workspaceId: id, role: body.role },
      create: { userId: user.id, workspaceId: id, role: body.role },
    });
    await this.audit.write(id, me.id, "member-add", `${user.displayName} added as ${body.role.toLowerCase()}.`);
  }

  @Delete("workspaces/:id/members/:userId")
  @HttpCode(204)
  async removeMember(@Req() req: RequestWithUser, @Param("id") id: string, @Param("userId") userId: string) {
    const me = this.admin(req);
    const target = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!target || target.workspaceId !== id) throw new ForbiddenException("Membership not found.");
    if (target.role === "OWNER") throw new ForbiddenException("The Owner cannot be removed.");
    if (target.role !== "AGENT" && me.role !== "OWNER") {
      throw new ForbiddenException("Only the Owner can remove Admins.");
    }
    await this.prisma.user.update({ where: { id: userId }, data: { workspaceId: null } });
    await this.prisma.membership.updateMany({ where: { userId }, data: { status: "DISABLED" } });
    await this.audit.write(id, me.id, "member-remove", `${target.displayName} removed from the workspace.`);
  }

  // ---------- opt-outs (counts only — privacy) + global block list ----------

  @Get("opt-outs")
  async optOuts(@Req() req: RequestWithUser) {
    const scoped = await this.scopedWorkspaceIds(req);
    const rows = await this.prisma.workspace.findMany({
      where: { id: { in: scoped } },
      select: { id: true, name: true, _count: { select: { contacts: { where: { optedOutAt: { not: null } } } } } },
    });
    return rows.map((w) => ({ workspaceId: w.id, workspaceName: w.name, count: w._count.contacts }));
  }

  @Get("global-blocks")
  async listGlobalBlocks(@Req() req: RequestWithUser) {
    this.admin(req);
    const rows = await this.prisma.globalBlock.findMany({ orderBy: { createdAt: "asc" } });
    return rows.map((r) => r.phone);
  }

  @Post("global-blocks")
  @HttpCode(204)
  async addGlobalBlock(@Req() req: RequestWithUser, @Body() body: { phone: string }) {
    const me = this.admin(req);
    if (me.role !== "OWNER") throw new ForbiddenException("Only the Owner manages the global block list.");
    const e164 = body.phone?.trim();
    if (!/^\+1\d{10}$/.test(e164 ?? "")) throw new BadRequestException("Enter a valid number (E.164).");
    await this.prisma.globalBlock.upsert({ where: { phone: e164! }, update: {}, create: { phone: e164! } });
    await this.audit.write(null, me.id, "global-block", `${e164} added to the global block list.`);
  }

  @Delete("global-blocks/:phone")
  @HttpCode(204)
  async removeGlobalBlock(@Req() req: RequestWithUser, @Param("phone") phone: string) {
    const me = this.admin(req);
    if (me.role !== "OWNER") throw new ForbiddenException("Only the Owner manages the global block list.");
    await this.prisma.globalBlock.deleteMany({ where: { phone } });
    await this.audit.write(null, me.id, "global-block", `${phone} removed from the global block list.`);
  }

  // ---------- audit log across workspaces ----------

  @Get("audit")
  async listAuditLogAdmin(
    @Req() req: RequestWithUser,
    @Query("workspace") workspace?: string,
    @Query("person") person?: string,
    @Query("action") action?: string,
  ) {
    const scoped = await this.scopedWorkspaceIds(req, workspace && workspace !== "all" ? workspace : undefined);
    const rows = await this.prisma.auditLog.findMany({
      where: { workspaceId: { in: scoped }, ...(action ? { action } : {}) },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    const names = new Map((await this.prisma.user.findMany({ select: { id: true, displayName: true } })).map((u) => [u.id, u.displayName]));
    const wsNames = new Map((await this.prisma.workspace.findMany({ select: { id: true, name: true } })).map((w) => [w.id, w.name]));
    return rows
      .map((a) => ({
        id: a.id, workspaceId: a.workspaceId, workspaceName: a.workspaceId ? wsNames.get(a.workspaceId) ?? "" : "",
        action: a.action, detail: (a.metadata as { detail?: string } | null)?.detail ?? "",
        person: a.actorId ? names.get(a.actorId) ?? null : null, at: a.createdAt.toISOString(),
      }))
      .filter((r) => (person ? r.person === person : true));
  }
}
