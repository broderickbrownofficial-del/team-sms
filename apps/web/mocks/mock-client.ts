import { sleep, mulberry32 } from "./util";
import { seed } from "./seed";
import type { Invite, Membership, Role } from "@sms/shared";
import { ApiError, type ApiClient, type ListContactsParams, type ListConversationsParams } from "../lib/api/types";

/** Chance a read call "fails" so loading and error states get exercised. */
export let FAKE_ERROR_RATE = 0.04;

export function setFakeErrorRate(rate: number): void {
  FAKE_ERROR_RATE = rate;
}

/** Dev credentials + lock behaviour (shortened so the lock is easy to see). */
const DEV_PASSWORD = "password123";
const MAX_ATTEMPTS = 5;
const LOCK_MS = 60_000;
const NOT_AUTHORISED = "Not authorised. Check your email and password.";

interface InviteRow extends Invite {
  token: string;
}

export class MockApiClient implements ApiClient {
  private rng = mulberry32(2026);

  /** Mutable copies — mutations below persist for the browser session. */
  private users = seed.users.map((u) => ({ ...u }));
  private invites: InviteRow[] = [
    {
      id: "inv-1",
      token: "tok-agent-1",
      email: "newagent@example.com",
      role: "AGENT",
      status: "PENDING",
      invitedByUserId: "u-admin",
      invitedAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
      expiresAt: new Date(Date.now() + 2 * 86_400_000).toISOString(),
      acceptedAt: null,
    },
    {
      id: "inv-2",
      token: "tok-admin-1",
      email: "newadmin@example.com",
      role: "ADMIN",
      status: "PENDING",
      invitedByUserId: "u-owner",
      invitedAt: new Date(Date.now() - 86_400_000).toISOString(),
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      acceptedAt: null,
    },
  ];

  private signedIn = true;
  private currentUserId = seed.users[0].id;
  private codes = new Map<string, { code: string; expiresAt: number }>();
  private failedAttempts = 0;
  private lockedUntil = 0;

  private async tick() {
    await sleep(120 + Math.random() * 260);
    if (Math.random() < FAKE_ERROR_RATE) {
      throw new ApiError(503, "Simulated network error from the mock client");
    }
  }

  private me() {
    return this.users.find((u) => u.id === this.currentUserId) ?? null;
  }

  // ---------- auth ----------

  private checkLock() {
    if (Date.now() < this.lockedUntil) {
      const s = Math.ceil((this.lockedUntil - Date.now()) / 1000);
      throw new ApiError(423, `Too many attempts. Try again in ${s}s.`);
    }
  }

  private failAttempt() {
    this.failedAttempts++;
    if (this.failedAttempts >= MAX_ATTEMPTS) {
      this.lockedUntil = Date.now() + LOCK_MS;
      this.failedAttempts = 0;
      throw new ApiError(423, `Too many attempts. Locked for ${LOCK_MS / 1000}s.`);
    }
  }

  private issueCode(email: string): string {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    this.codes.set(email.toLowerCase(), { code, expiresAt: Date.now() + 10 * 60_000 });
    return code;
  }

  async getMe() {
    await this.tick();
    const me = this.me();
    return this.signedIn && me ? { ...me } : null;
  }

  async signIn(email: string, password: string) {
    await this.tick();
    this.checkLock();
    const user = this.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user || user.status === "DISABLED" || password !== DEV_PASSWORD) {
      // Unknown email and wrong password get the exact same message (no probing).
      this.failAttempt();
      throw new ApiError(401, NOT_AUTHORISED);
    }
    this.failedAttempts = 0;
    return { codeHint: this.issueCode(user.email) };
  }

  async signInWithGoogle(email: string) {
    await this.tick();
    this.checkLock();
    const user = this.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user || user.status === "DISABLED") {
      // Google sign-in only works for an email the Owner added.
      this.failAttempt();
      throw new ApiError(401, NOT_AUTHORISED);
    }
    this.failedAttempts = 0;
    return { codeHint: this.issueCode(user.email) };
  }

  async verifySignInCode(email: string, code: string) {
    await this.tick();
    this.checkLock();
    const entry = this.codes.get(email.trim().toLowerCase());
    const valid = entry && entry.expiresAt > Date.now() && entry.code === code.trim();
    if (!valid) {
      this.failAttempt();
      throw new ApiError(401, NOT_AUTHORISED);
    }
    this.codes.delete(email.trim().toLowerCase());
    const user = this.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (user) user.lastSignInAt = new Date().toISOString();
    this.signedIn = true;
  }

  async signOut() {
    await this.tick();
    this.signedIn = false;
  }

  // ---------- accept invite ----------

  async getInviteByToken(token: string) {
    await this.tick();
    const invite = this.invites.find((i) => i.token === token);
    if (!invite || invite.status !== "PENDING" || new Date(invite.expiresAt).getTime() < Date.now()) {
      return null;
    }
    return { email: invite.email, role: invite.role };
  }

  async acceptInvite(token: string, input: { password: string }) {
    await this.tick();
    const invite = this.invites.find((i) => i.token === token);
    if (!invite || invite.status !== "PENDING" || new Date(invite.expiresAt).getTime() < Date.now()) {
      throw new ApiError(404, "This invite link is not valid any more.");
    }
    if (input.password.length < 8) {
      throw new ApiError(400, "Password must be at least 8 characters.");
    }
    invite.status = "ACCEPTED";
    invite.acceptedAt = new Date().toISOString();
    this.users.push({
      id: `u-${invite.id}`,
      email: invite.email,
      displayName: invite.email.split("@")[0] + " (invited)",
      photoUrl: null,
      role: invite.role,
      status: "ACTIVE",
      lastSignInAt: null,
      createdAt: new Date().toISOString(),
    });
  }

  // ---------- team management ----------

  private requireTeamManager() {
    const me = this.me();
    if (!me) throw new ApiError(401, NOT_AUTHORISED);
    if (me.role === "AGENT") throw new ApiError(403, "Not authorised.");
    return me;
  }

  /** Only the Owner touches Admin rows (add, change, remove Admins). */
  private requireOwnerFor(targetRole: Role) {
    const me = this.me();
    if (me && targetRole !== "AGENT" && me.role !== "OWNER") {
      throw new ApiError(403, "Only the Owner can manage Admins.");
    }
    return me;
  }

  async listTeam() {
    await this.tick();
    const rows: Membership[] = this.users.map((u, i) => ({
      id: `mem-${i + 1}`,
      user: { id: u.id, email: u.email, displayName: u.displayName, photoUrl: u.photoUrl },
      role: u.role,
      status: u.status,
      lastSignInAt: u.lastSignInAt,
    }));
    return rows;
  }

  async listInvites() {
    await this.tick();
    return this.invites
      .filter((i) => i.status === "PENDING")
      .map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        status: i.status,
        invitedByUserId: i.invitedByUserId,
        invitedAt: i.invitedAt,
        expiresAt: i.expiresAt,
        acceptedAt: i.acceptedAt,
      }));
  }

  async inviteMember(email: string, role: Role) {
    await this.tick();
    const me = this.requireTeamManager();
    if (role === "ADMIN" && me.role !== "OWNER") {
      throw new ApiError(403, "Only the Owner can invite Admins.");
    }
    const clean = email.trim().toLowerCase();
    if (this.users.some((u) => u.email.toLowerCase() === clean)) {
      throw new ApiError(409, "That person is already on the team.");
    }
    if (this.invites.some((i) => i.status === "PENDING" && i.email.toLowerCase() === clean)) {
      throw new ApiError(409, "An invite for that email is already pending.");
    }
    const invite: InviteRow = {
      id: `inv-${Date.now()}`,
      token: `tok-${Math.random().toString(36).slice(2, 10)}`,
      email: clean,
      role,
      status: "PENDING",
      invitedByUserId: me.id,
      invitedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 48 * 3_600_000).toISOString(),
      acceptedAt: null,
    };
    this.invites.push(invite);
    return {
      id: invite.id,
      email: invite.email,
      role: invite.role,
      status: invite.status,
      invitedByUserId: invite.invitedByUserId,
      invitedAt: invite.invitedAt,
      expiresAt: invite.expiresAt,
      acceptedAt: invite.acceptedAt,
    };
  }

  async resendInvite(id: string) {
    await this.tick();
    const invite = this.invites.find((i) => i.id === id);
    if (!invite) throw new ApiError(404, "Invite not found.");
    this.requireOwnerFor(invite.role);
    invite.expiresAt = new Date(Date.now() + 48 * 3_600_000).toISOString();
    invite.status = "PENDING";
  }

  async cancelInvite(id: string) {
    await this.tick();
    const invite = this.invites.find((i) => i.id === id);
    if (!invite) throw new ApiError(404, "Invite not found.");
    this.requireOwnerFor(invite.role);
    invite.status = "REVOKED";
  }

  async changeMemberRole(userId: string, role: Role) {
    await this.tick();
    const me = this.requireTeamManager();
    const target = this.users.find((u) => u.id === userId);
    if (!target) throw new ApiError(404, "Member not found.");
    this.requireOwnerFor(target.role);
    this.requireOwnerFor(role);
    if (target.id === me.id && role !== me.role) {
      throw new ApiError(400, "You cannot change your own role.");
    }
    target.role = role;
  }

  async setMemberDisabled(userId: string, disabled: boolean) {
    await this.tick();
    const me = this.requireTeamManager();
    const target = this.users.find((u) => u.id === userId);
    if (!target) throw new ApiError(404, "Member not found.");
    this.requireOwnerFor(target.role);
    if (target.id === me.id && disabled) {
      throw new ApiError(400, "You cannot disable yourself.");
    }
    target.status = disabled ? "DISABLED" : "ACTIVE";
  }

  async resetMemberPassword(userId: string) {
    await this.tick();
    const target = this.users.find((u) => u.id === userId);
    if (!target) throw new ApiError(404, "Member not found.");
    this.requireOwnerFor(target.role);
  }

  async signOutMemberEverywhere(userId: string) {
    await this.tick();
    const target = this.users.find((u) => u.id === userId);
    if (!target) throw new ApiError(404, "Member not found.");
    this.requireOwnerFor(target.role);
  }

  async devSetRole(role: Role) {
    await sleep(80);
    const me = this.me();
    if (me) me.role = role;
  }

  // ---------- entities (unchanged) ----------

  async listConversations(params: ListConversationsParams = {}) {
    let rows = seed.conversations.filter((c) =>
      params.status ? c.status === params.status : c.status === "INBOX",
    );
    if (params.channelId) rows = rows.filter((c) => c.channelId === params.channelId);
    if (params.assignedToUserId) rows = rows.filter((c) => c.assignedToUserId === params.assignedToUserId);
    if (params.search) {
      const byId = new Map(seed.contacts.map((c) => [c.id, c]));
      rows = rows.filter((c) => {
        const contact = byId.get(c.contactId);
        return (
          matchSearch(contact ? `${contact.firstName} ${contact.lastName}` : null, params.search!) ||
          matchSearch(c.lastMessagePreview, params.search!)
        );
      });
    }
    rows = [...rows].sort((a, b) => ((a.lastMessageAt ?? "") < (b.lastMessageAt ?? "") ? 1 : -1));
    await this.tick();
    return { items: structuredClone(rows), total: rows.length };
  }

  async getConversation(id: string) {
    await this.tick();
    const conversation = seed.conversations.find((c) => c.id === id);
    if (!conversation) return null;
    const contact = seed.contacts.find((c) => c.id === conversation.contactId)!;
    const messages = seed.messages
      .filter((m) => m.conversationId === id)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    return structuredClone({ conversation, contact, messages });
  }

  async listContacts(params: ListContactsParams = {}) {
    let rows = seed.contacts;
    if (params.listId) rows = rows.filter((c) => c.listIds.includes(params.listId!));
    if (params.search) {
      rows = rows.filter(
        (c) =>
          matchSearch(`${c.firstName ?? ""} ${c.lastName ?? ""}`, params.search!) ||
          matchSearch(c.phone, params.search!),
      );
    }
    await this.tick();
    return { items: structuredClone(rows), total: rows.length };
  }

  async getContact(id: string) {
    await this.tick();
    const contact = seed.contacts.find((c) => c.id === id);
    if (!contact) return null;
    return structuredClone({
      contact,
      notes: seed.notes.filter((n) => n.contactId === id),
      followUps: seed.followUps.filter((f) => f.contactId === id),
    });
  }

  async listChannels() {
    await this.tick();
    return structuredClone(seed.channels);
  }

  async listTemplates() {
    await this.tick();
    return structuredClone(seed.templates);
  }

  async listBulkJobs() {
    await this.tick();
    return structuredClone([...seed.bulkJobs].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)));
  }

  async getBulkJob(id: string) {
    await this.tick();
    const job = seed.bulkJobs.find((j) => j.id === id);
    if (!job) return null;
    return structuredClone({ job, recipients: seed.bulkRecipients.filter((r) => r.jobId === id) });
  }

  async listAutoActions() {
    await this.tick();
    return structuredClone(seed.autoActions);
  }

  async listInternalChat() {
    await this.tick();
    return structuredClone([...seed.internalChat].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)));
  }

  async getAdminStats(rangeDays: number) {
    await this.tick();
    return structuredClone(seed.adminStats(rangeDays || 30));
  }
}

function matchSearch(haystack: string | null, needle: string): boolean {
  return (haystack ?? "").toLowerCase().includes(needle.toLowerCase());
}
