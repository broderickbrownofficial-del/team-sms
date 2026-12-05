import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Role } from "@prisma/client";
import { AuditService } from "../auth/audit.service";
import { AuthService } from "../auth/auth.service";
import { RequestWithUser, SessionGuard } from "../auth/session.guard";
import { PrismaService } from "../prisma/prisma.service";

/** Admins invite/disable Agents only; only the Owner manages Admins (SPEC › Access). */
function assertCanManageRole(actorRole: string, targetRole: string): void {
  if (actorRole === "OWNER") return;
  if (actorRole === "ADMIN" && targetRole === "AGENT") return;
  throw new ForbiddenException("Only the Owner can manage Admins.");
}

function httpError(status: number, message: string): never {
  throw new HttpException(message, status);
}

/** Pre-auth endpoints: reading an invite by token and accepting it happen
 *  BEFORE any session exists (SPEC › Access). */
@Controller("v1/invites")
export class InvitePublicController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  @Get("by-token/:token")
  async getInviteByToken(@Param("token") token: string) {
    const invite = await this.prisma.invite.findUnique({ where: { tokenHash: token } });
    if (!invite || invite.status !== "PENDING" || invite.expiresAt.getTime() < Date.now()) return null;
    return { email: invite.email, role: invite.role };
  }

  @Post("accept")
  @HttpCode(204)
  async acceptInvite(@Body() body: { token: string; password: string }) {
    const invite = await this.prisma.invite.findUnique({ where: { tokenHash: body.token } });
    if (!invite || invite.status !== "PENDING" || invite.expiresAt.getTime() < Date.now()) {
      httpError(404, "This invite link is not valid any more.");
    }
    if (!body.password || body.password.length < 8) httpError(400, "Password must be at least 8 characters.");
    const passwordHash = await this.auth.hash(body.password);
    // One login, one workspace: the accepted invite places the login there.
    const user = await this.prisma.user.upsert({
      where: { email: invite.email },
      update: { passwordHash, workspaceId: invite.workspaceId, role: invite.role, status: "ACTIVE" },
      create: {
        email: invite.email,
        displayName: invite.email.split("@")[0],
        passwordHash,
        workspaceId: invite.workspaceId,
        role: invite.role,
        status: "ACTIVE",
      },
    });
    await this.prisma.membership.upsert({
      where: { userId: user.id },
      update: { workspaceId: invite.workspaceId, role: invite.role, status: "ACTIVE" },
      create: { userId: user.id, workspaceId: invite.workspaceId, role: invite.role, lastSignInAt: null },
    });
    await this.prisma.invite.update({ where: { id: invite.id }, data: { status: "ACCEPTED", acceptedAt: new Date() } });
    await this.audit.write(invite.workspaceId, user.id, "invite-accept", `${invite.email} accepted the invite.`);
  }
}

@UseGuards(SessionGuard)
@Controller("v1")
export class TeamController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  private me(req: RequestWithUser): { id: string; role: string; workspaceId: string | null } {
    return { id: req.user.id, role: req.user.role, workspaceId: req.user.workspaceId };
  }

  private async teamMember(req: RequestWithUser, userId: string) {
    const me = this.me(req);
    const target = await this.prisma.membership.findFirst({
      where: { userId, workspaceId: me.workspaceId ?? undefined },
      include: { user: true },
    });
    if (!target) throw new ForbiddenException("Member not found in this workspace.");
    return target;
  }

  // ---------- team (Settings › Team, admin panel) ----------

  @Get("team")
  async listTeam(@Req() req: RequestWithUser) {
    const me = this.me(req);
    const rows = await this.prisma.membership.findMany({
      where: { workspaceId: me.workspaceId ?? undefined },
      include: { user: true },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((m) => this.membershipRow(m));
  }

  @Patch("team/:userId/role")
  @HttpCode(204)
  async changeMemberRole(@Req() req: RequestWithUser, @Param("userId") userId: string, @Body() body: { role: Role }) {
    const me = this.me(req);
    if (userId === me.id && body.role !== me.role) httpError(400, "You cannot change your own role.");
    const target = await this.teamMember(req, userId);
    assertCanManageRole(me.role, target.role);
    assertCanManageRole(me.role, body.role);
    await this.prisma.membership.update({ where: { id: target.id }, data: { role: body.role } });
    await this.prisma.user.update({ where: { id: userId }, data: { role: body.role } });
    await this.audit.write(me.workspaceId, me.id, "role-change", `${target.user.displayName} role changed to ${body.role.toLowerCase()}.`);
  }

  @Patch("team/:userId/status")
  @HttpCode(204)
  async setMemberDisabled(@Req() req: RequestWithUser, @Param("userId") userId: string, @Body() body: { disabled: boolean }) {
    const me = this.me(req);
    if (userId === me.id && body.disabled) httpError(400, "You cannot disable yourself.");
    const target = await this.teamMember(req, userId);
    assertCanManageRole(me.role, target.role);
    const status = body.disabled ? "DISABLED" : "ACTIVE";
    await this.prisma.membership.update({ where: { id: target.id }, data: { status } });
    await this.prisma.user.update({ where: { id: userId }, data: { status } });
    if (body.disabled) await this.auth.killSessions(userId); // disable = immediate logout
    await this.audit.write(me.workspaceId, me.id, body.disabled ? "disable" : "enable", `${target.user.displayName} was ${body.disabled ? "disabled" : "enabled"}.`);
  }

  @Post("team/:userId/password-reset")
  @HttpCode(204)
  async resetMemberPassword(@Req() req: RequestWithUser, @Param("userId") userId: string) {
    const me = this.me(req);
    const target = await this.teamMember(req, userId);
    assertCanManageRole(me.role, target.role);
    await this.auth.killSessions(userId);
    await this.audit.write(me.workspaceId, me.id, "password-reset", `Password reset email sent to ${target.user.email}.`);
  }

  @Post("team/:userId/sign-out-all")
  @HttpCode(204)
  async signOutMemberEverywhere(@Req() req: RequestWithUser, @Param("userId") userId: string) {
    const me = this.me(req);
    const target = await this.teamMember(req, userId);
    assertCanManageRole(me.role, target.role);
    await this.auth.killSessions(userId);
    await this.audit.write(me.workspaceId, me.id, "sign-out", `${target.user.displayName} signed out of all devices.`);
  }

  // ---------- invites (single-use, 48 h) ----------

  @Get("invites")
  async listInvites(@Req() req: RequestWithUser) {
    const me = this.me(req);
    const rows = await this.prisma.invite.findMany({
      where: { workspaceId: me.workspaceId ?? undefined, status: "PENDING" },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((i) => this.inviteRow(i));
  }

  @Post("team/invite")
  @HttpCode(200)
  async inviteMember(@Req() req: RequestWithUser, @Body() body: { email: string; role: Role }) {
    const me = this.me(req);
    if (me.role === "AGENT") throw new ForbiddenException("Not authorised.");
    if (body.role !== "AGENT" && me.role !== "OWNER") {
      throw new ForbiddenException("Only the Owner can invite Admins.");
    }
    const clean = body.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email: clean } });
    if (existing && existing.workspaceId === me.workspaceId) httpError(409, "That person is already on the team.");
    if (existing?.workspaceId) httpError(409, "That login already belongs to another workspace.");
    const pending = await this.prisma.invite.findFirst({
      where: { email: clean, status: "PENDING", workspaceId: me.workspaceId ?? undefined, expiresAt: { gt: new Date() } },
    });
    if (pending) httpError(409, "An invite for that email is already pending.");
    const invite = await this.prisma.invite.create({
      data: {
        workspaceId: me.workspaceId!,
        email: clean,
        role: body.role,
        tokenHash: crypto.randomUUID() + crypto.randomUUID(),
        expiresAt: new Date(Date.now() + 48 * 3_600_000),
        invitedById: me.id,
      },
    });
    await this.audit.write(me.workspaceId, me.id, "invite", `${clean} invited as ${body.role.toLowerCase()}.`);
    return this.inviteRow(invite);
  }

  @Post("invites/:id/resend")
  @HttpCode(204)
  async resendInvite(@Req() req: RequestWithUser, @Param("id") id: string) {
    const me = this.me(req);
    const invite = await this.prisma.invite.findFirst({ where: { id, workspaceId: me.workspaceId ?? undefined } });
    if (!invite) throw new ForbiddenException("Invite not found.");
    assertCanManageRole(me.role, invite.role);
    await this.prisma.invite.update({
      where: { id },
      data: { status: "PENDING", expiresAt: new Date(Date.now() + 48 * 3_600_000) },
    });
    await this.audit.write(me.workspaceId, me.id, "invite-resend", `${invite.email} invite re-sent.`);
  }

  @Delete("invites/:id")
  @HttpCode(204)
  async cancelInvite(@Req() req: RequestWithUser, @Param("id") id: string) {
    const me = this.me(req);
    const invite = await this.prisma.invite.findFirst({ where: { id, workspaceId: me.workspaceId ?? undefined } });
    if (!invite) throw new ForbiddenException("Invite not found.");
    assertCanManageRole(me.role, invite.role);
    await this.prisma.invite.update({ where: { id }, data: { status: "REVOKED" } });
    await this.audit.write(me.workspaceId, me.id, "invite-cancel", `${invite.email} invite revoked.`);
  }

  // ---------- shapes ----------

  private membershipRow(m: {
    id: string;
    workspaceId: string;
    role: Role;
    status: string;
    lastSignInAt: Date | null;
    user: { id: string; email: string; displayName: string; photoUrl: string | null; status: string; lastSignInAt: Date | null };
  }) {
    return {
      id: m.id,
      workspaceId: m.workspaceId,
      user: { id: m.user.id, email: m.user.email, displayName: m.user.displayName, photoUrl: m.user.photoUrl },
      role: m.role,
      status: m.status,
      lastSignInAt: m.lastSignInAt ?? m.user.lastSignInAt,
    };
  }

  private inviteRow(i: {
    id: string;
    email: string;
    role: Role;
    status: string;
    workspaceId: string;
    invitedById: string | null;
    createdAt: Date;
    expiresAt: Date;
    acceptedAt: Date | null;
  }) {
    return {
      id: i.id,
      email: i.email,
      role: i.role,
      status: i.status,
      workspaceId: i.workspaceId,
      invitedByUserId: i.invitedById,
      invitedAt: i.createdAt,
      expiresAt: i.expiresAt,
      acceptedAt: i.acceptedAt,
    };
  }
}
