import { ForbiddenException, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../auth/audit.service";
import { AuthService } from "../auth/auth.service";

export interface SessionLike {
  id: string;
  email: string;
  role: string;
  workspaceId: string | null;
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  // ---------- business profile ----------

  async getBusinessProfile(workspaceId: string | null) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const row = await this.prisma.workspaceSettings.findUnique({ where: { workspaceId } });
    if (row) return { businessName: row.businessName, timezone: row.timezone };
    const ws = await this.prisma.workspace.findUnique({ where: { id: workspaceId } });
    return { businessName: ws?.name ?? "Our Team", timezone: "Asia/Karachi" };
  }

  async updateBusinessProfile(session: SessionLike, input: { businessName: string; timezone: string }) {
    if (session.role === "AGENT") throw new ForbiddenException("Not authorised.");
    if (!input.businessName.trim()) throw new ForbiddenException("Business name is required.");
    const ws = session.workspaceId;
    if (!ws) throw new ForbiddenException("No workspace.");
    await this.prisma.workspaceSettings.upsert({
      where: { workspaceId: ws },
      update: { businessName: input.businessName.trim(), timezone: input.timezone },
      create: { workspaceId: ws, businessName: input.businessName.trim(), timezone: input.timezone },
    });
    await this.audit.write(ws, session.id, "business-profile", `Business profile updated to "${input.businessName}" (${input.timezone}).`);
    return { businessName: input.businessName.trim(), timezone: input.timezone };
  }

  // ---------- my profile ----------

  async updateMyProfile(session: SessionLike, patch: { displayName?: string; photoUrl?: string | null; signature?: string | null }) {
    const user = await this.prisma.user.findUnique({ where: { id: session.id } });
    if (!user) throw new ForbiddenException("Not signed in.");
    if (patch.displayName) user.displayName = patch.displayName;
    if (patch.photoUrl !== undefined) user.photoUrl = patch.photoUrl;
    if (patch.signature !== undefined) user.signature = patch.signature;
    await this.prisma.user.update({
      where: { id: user.id },
      data: { displayName: user.displayName, photoUrl: user.photoUrl, signature: user.signature },
    });
    await this.audit.write(user.workspaceId, user.id, "profile", "My profile updated.");
    return {
      id: user.id, email: user.email, displayName: user.displayName, photoUrl: user.photoUrl,
      role: user.role, status: user.status, workspaceId: user.workspaceId, signature: user.signature,
      lastSignInAt: user.lastSignInAt?.toISOString() ?? null, createdAt: user.createdAt.toISOString(),
    };
  }

  async changePassword(session: SessionLike, input: { current: string; next: string }) {
    const user = await this.prisma.user.findUnique({ where: { id: session.id } });
    if (!user?.passwordHash) throw new ForbiddenException("This login has no password (Google sign-in).");
    const ok = await this.auth.verify(user.passwordHash, input.current);
    if (!ok) throw new ForbiddenException("Current password is not correct.");
    if (!input.next || input.next.length < 8) throw new ForbiddenException("New password must be at least 8 characters.");
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await this.auth.hash(input.next) } });
    await this.audit.write(user.workspaceId, user.id, "password", "Password changed.");
  }

  // ---------- preferences (per user; notifications live here too) ----------

  private static DEFAULTS = {
    sendOnEnter: false,
    autoArchiveAfterReply: false,
    returnArchivedToInbox: true,
    autoTranslate: false,
    contactPanelDefaultTab: "Profile" as const,
    openFollowUpFormByDefault: false,
    defaultFollowUpTags: ["call back"],
    // Notifications (SPEC › Settings › Notifications)
    browserPushOnNewMessage: false,
    dailyPerformanceEmail: true,
    bulkJobEmails: true,
  };

  async getPreferences(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new ForbiddenException("Not signed in.");
    const stored = (user.preferences ?? {}) as Record<string, unknown>;
    return { ...SettingsService.DEFAULTS, ...stored };
  }

  async updatePreferences(userId: string, patch: Record<string, unknown>) {
    const current = await this.getPreferences(userId);
    const merged = { ...current, ...patch };
    await this.prisma.user.update({ where: { id: userId }, data: { preferences: merged as Prisma.InputJsonValue } });
    return merged;
  }
}
