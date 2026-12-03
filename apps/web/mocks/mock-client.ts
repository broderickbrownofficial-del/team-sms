import { normalizePhone } from "@sms/shared";
import { sleep, mulberry32 } from "./util";
import { seed } from "./seed";
import type {
  Contact,
  ConversationStatus,
  FollowUp,
  Invite,
  Membership,
  Message,
  Note,
  Role,
  Segment,
  SegmentConditions,
} from "@sms/shared";
import {
  ApiError,
  type ApiClient,
  type ImportProgress,
  type ImportSummary,
  type IncomingEvent,
  type ListContactsParams,
  type ListConversationsParams,
} from "../lib/api/types";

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
  private incomingHandlers = new Set<(e: IncomingEvent) => void>();
  private liveTimer: ReturnType<typeof setInterval> | null = null;
  private liveIndex = 0;
  private messageSeq = 10_000;

  constructor() {
    // Fake-live: every 20s a new inbound message lands so unread dots and
    // toasts move. Browser only — never during prerender.
    if (typeof window !== "undefined") {
      this.liveTimer = setInterval(() => this.simulateInbound(), 20_000);
    }
  }

  private emit(event: IncomingEvent) {
    for (const h of this.incomingHandlers) h(event);
  }

  private simulateInbound() {
    const inbox = seed.conversations.filter((c) => c.status === "INBOX");
    if (inbox.length === 0) return;
    const conv = inbox[this.liveIndex++ % inbox.length];
    const contact = seed.contacts.find((c) => c.id === conv.contactId);
    const bodies = [
      "Following up — can you confirm?",
      "Sorry, saw this late. Yes please!",
      "One more question about this…",
      "Thanks, that all makes sense.",
    ];
    const body = bodies[this.liveIndex % bodies.length];
    seed.messages.push({
      id: `m-live-${this.messageSeq++}`,
      conversationId: conv.id,
      to: contact?.phone ?? null,
      channelId: conv.channelId,
      direction: "INBOUND",
      status: "RECEIVED",
      body,
      senderUserId: null,
      senderName: null,
      mediaUrls: [],
      errorCode: null,
      errorMessage: null,
      scheduledAt: null,
      createdAt: new Date().toISOString(),
    });
    conv.unreadCount += 1;
    conv.lastMessageAt = new Date().toISOString();
    conv.lastMessagePreview = body;
    this.emit({ type: "incoming", conversationId: conv.id, contactName: contact ? `${contact.firstName} ${contact.lastName}`.trim() : undefined, body });
  }

  onIncoming(handler: (event: IncomingEvent) => void) {
    this.incomingHandlers.add(handler);
    return () => this.incomingHandlers.delete(handler);
  }

  private async tick(simulateErrors = true) {
    await sleep(120 + Math.random() * 260);
    if (simulateErrors && Math.random() < FAKE_ERROR_RATE) {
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
    await this.tick(false);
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
      signature: null,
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

  // ---------- inbox actions ----------

  private findConversation(id: string) {
    const conv = seed.conversations.find((c) => c.id === id);
    if (!conv) throw new ApiError(404, "Conversation not found.");
    return conv;
  }

  async sendMessage(conversationId: string, input: { body: string; mediaUrls?: string[]; autoArchive?: boolean }) {
    await this.tick();
    const conv = this.findConversation(conversationId);
    const me = this.me();
    const message: Message = {
      id: `m-out-${this.messageSeq++}`,
      conversationId,
      to: seed.contacts.find((c) => c.id === conv.contactId)?.phone ?? null,
      channelId: conv.channelId,
      scheduledAt: null,
      direction: "OUTBOUND",
      status: "QUEUED",
      body: input.body,
      senderUserId: me?.id ?? null,
      senderName: me?.displayName ?? null,
      mediaUrls: input.mediaUrls ?? [],
      errorCode: null,
      errorMessage: null,
      createdAt: new Date().toISOString(),
    };
    seed.messages.push(message);
    conv.unreadCount = 0;
    conv.lastMessageAt = message.createdAt;
    conv.lastMessagePreview = input.body;
    if (input.autoArchive) conv.status = "ARCHIVED";

    // Mock delivery pipeline: QUEUED → SENT → DELIVERED (or UNDELIVERED).
    setTimeout(() => {
      message.status = "SENT";
      this.emit({ type: "status", conversationId });
    }, 1200);
    setTimeout(() => {
      message.status = Math.random() < 0.9 ? "DELIVERED" : "UNDELIVERED";
      if (message.status === "UNDELIVERED") {
        message.errorCode = "30003";
        message.errorMessage = "Phone unreachable";
      }
      this.emit({ type: "status", conversationId });
    }, 3000);
    return structuredClone(message);
  }

  async retryMessage(messageId: string) {
    await this.tick();
    const message = seed.messages.find((m) => m.id === messageId);
    if (!message) throw new ApiError(404, "Message not found.");
    message.status = "QUEUED";
    message.errorCode = null;
    message.errorMessage = null;
    const convId = message.conversationId ?? "";
    this.emit({ type: "status", conversationId: convId });
    setTimeout(() => {
      message.status = "SENT";
      this.emit({ type: "status", conversationId: convId });
    }, 1200);
    setTimeout(() => {
      message.status = "DELIVERED";
      this.emit({ type: "status", conversationId: convId });
    }, 3000);
  }

  async updateConversationStatus(id: string, status: ConversationStatus) {
    await this.tick();
    const conv = this.findConversation(id);
    conv.status = status;
    conv.unreadCount = 0;
    if (status === "ARCHIVED") conv.archivedAt = new Date().toISOString();
    if (status === "TRASH") conv.trashedAt = new Date().toISOString();
  }

  async assignConversation(id: string, userId: string | null) {
    await this.tick();
    this.findConversation(id).assignedToUserId = userId;
  }

  async toggleContactBlock(contactId: string) {
    await this.tick();
    const contact = seed.contacts.find((c) => c.id === contactId);
    if (!contact) throw new ApiError(404, "Contact not found.");
    contact.blocked = !contact.blocked;
  }

  async addNote(contactId: string, body: string) {
    await this.tick();
    const me = this.me();
    const note: Note = {
      id: `n-${Date.now()}`,
      contactId,
      authorId: me?.id ?? null,
      authorName: me?.displayName ?? null,
      body,
      createdAt: new Date().toISOString(),
    };
    seed.notes.push(note);
    return structuredClone(note);
  }

  async addFollowUp(contactId: string, input: { note: string; dueAt: string }) {
    await this.tick();
    const me = this.me();
    const followUp: FollowUp = {
      id: `f-${Date.now()}`,
      contactId,
      conversationId: null,
      ownerId: me?.id ?? "u-owner",
      dueAt: input.dueAt,
      note: input.note,
      tags: [],
      status: "PENDING",
      createdAt: new Date().toISOString(),
    };
    seed.followUps.push(followUp);
    return structuredClone(followUp);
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

  // ---------- contacts, lists & segments ----------

  private lists = seed.lists.map((l) => ({ ...l }));
  private segments = seed.segments.map((s) => ({ ...s, filters: { ...s.filters } }));

  /** Message-time index for "last messaged"/"replied" conditions. */
  private messageIndex = (() => {
    const lastOutbound = new Map<string, number>();
    const lastInbound = new Map<string, number>();
    for (const m of seed.messages) {
      if (!m.to) continue;
      const t = new Date(m.createdAt).getTime();
      if (m.direction === "OUTBOUND") {
        lastOutbound.set(m.to, Math.max(lastOutbound.get(m.to) ?? 0, t));
      } else {
        lastInbound.set(m.to, Math.max(lastInbound.get(m.to) ?? 0, t));
      }
    }
    return { lastOutbound, lastInbound };
  })();

  private matchesSegment(contact: Contact, f: SegmentConditions): boolean {
    if (f.listId && !contact.listIds.includes(f.listId)) return false;
    if (f.tag && !contact.tags.includes(f.tag)) return false;
    if (f.customFieldKey) {
      const value = contact.customFields[f.customFieldKey] ?? "";
      if (value !== (f.customFieldValue ?? "")) return false;
    }
    const now = Date.now();
    if (f.notMessagedInDays) {
      const last = this.messageIndex.lastOutbound.get(contact.phone) ?? 0;
      if (now - last < f.notMessagedInDays * 86_400_000) return false;
    }
    if (f.replied === "EVER" && !this.messageIndex.lastInbound.has(contact.phone)) return false;
    if (f.replied === "NEVER" && this.messageIndex.lastInbound.has(contact.phone)) return false;
    return true;
  }

  async listLists() {
    await this.tick();
    return structuredClone(
      this.lists.map((l) => ({
        ...l,
        contactCount: seed.contacts.filter((c) => c.listIds.includes(l.id)).length,
      })),
    );
  }

  async createList(name: string) {
    await this.tick();
    if (!name.trim()) throw new ApiError(400, "List name is required.");
    const list = {
      id: `l-${Date.now()}`,
      name: name.trim(),
      contactCount: 0,
      createdAt: new Date().toISOString(),
    };
    this.lists.push(list);
    return structuredClone(list);
  }

  async listSegments() {
    await this.tick();
    return structuredClone(
      this.segments.map((s) => ({
        ...s,
        contactCount: seed.contacts.filter((c) => this.matchesSegment(c, s.filters)).length,
      })),
    );
  }

  async saveSegment(name: string, filters: SegmentConditions) {
    await this.tick();
    if (!name.trim()) throw new ApiError(400, "Segment name is required.");
    const segment: Segment = {
      id: `seg-${Date.now()}`,
      name: name.trim(),
      filters,
      createdAt: new Date().toISOString(),
    };
    this.segments.push(segment);
    return structuredClone(segment);
  }

  async deleteSegment(id: string) {
    await this.tick();
    this.segments = this.segments.filter((s) => s.id !== id);
  }

  async countSegment(filters: SegmentConditions) {
    await this.tick();
    return seed.contacts.filter((c) => this.matchesSegment(c, filters)).length;
  }

  async updateContact(
    id: string,
    patch: {
      firstName?: string | null;
      lastName?: string | null;
      tags?: string[];
      blocked?: boolean;
      customFields?: Record<string, string>;
      consentSource?: NonNullable<Contact["consentSource"]>;
      consentAt?: string;
    },
  ) {
    await this.tick();
    const contact = seed.contacts.find((c) => c.id === id);
    if (!contact) throw new ApiError(404, "Contact not found.");
    if (patch.firstName !== undefined) contact.firstName = patch.firstName;
    if (patch.lastName !== undefined) contact.lastName = patch.lastName;
    if (patch.tags) contact.tags = patch.tags;
    if (patch.blocked !== undefined) {
      contact.blocked = patch.blocked;
      contact.blockedAt = patch.blocked ? new Date().toISOString() : null;
    }
    if (patch.customFields) contact.customFields = patch.customFields;
    if (patch.consentSource) contact.consentSource = patch.consentSource;
    if (patch.consentAt) contact.consentAt = patch.consentAt;
    return structuredClone(contact);
  }

  async addContactsToList(listId: string, contactIds: string[]) {
    await this.tick();
    const list = this.lists.find((l) => l.id === listId);
    if (!list) throw new ApiError(404, "List not found.");
    let added = 0;
    for (const id of contactIds) {
      const contact = seed.contacts.find((c) => c.id === id);
      if (contact && !contact.listIds.includes(listId)) {
        contact.listIds.push(listId);
        added++;
      }
    }
    void added;
  }

  async importContacts(input: {
    listId?: string | null;
    rows: Array<{ name?: string; phone: string; custom?: Record<string, string> }>;
    onProgress?: (p: ImportProgress) => void;
  }): Promise<ImportSummary> {
    await this.tick();
    const total = input.rows.length;
    const progress = { processed: 0, total, added: 0, duplicates: 0, invalid: 0, optedOut: 0 };
    const list = input.listId ? this.lists.find((l) => l.id === input.listId) : null;

    // Background-job simulation: process in chunks, reporting progress.
    const CHUNK = 50;
    return new Promise<ImportSummary>((resolve) => {
      let i = 0;
      const step = () => {
        const end = Math.min(i + CHUNK, total);
        for (; i < end; i++) {
          const row = input.rows[i];
          const e164 = normalizePhone(row.phone);
          if (!e164) {
            progress.invalid++;
          } else {
            const existing = seed.contacts.find((c) => c.phone === e164);
            if (existing?.optedOut) {
              progress.optedOut++;
            } else if (existing) {
              progress.duplicates++;
            } else {
              const [firstName, ...rest] = (row.name ?? "").split(" ");
              seed.contacts.push({
                id: `c-imp-${Date.now()}-${i}`,
                phone: e164,
                firstName: firstName || null,
                lastName: rest.join(" ") || null,
                customFields: row.custom ?? {},
                tags: [],
                blocked: false,
                blockedAt: null,
                optedOut: false,
                optedOutAt: null,
                optOutKeyword: null,
                consentSource: "IMPORT",
                consentAt: new Date().toISOString(),
                listIds: list ? [list.id] : [],
                createdAt: new Date().toISOString(),
              });
              progress.added++;
            }
          }
          progress.processed = i + 1;
        }
        input.onProgress?.({ ...progress });
        if (i < total) {
          setTimeout(step, 150);
        } else {
          resolve({ ...progress, finishedAt: new Date().toISOString() });
        }
      };
      if (total === 0) {
        resolve({ ...progress, finishedAt: new Date().toISOString() });
      } else {
        setTimeout(step, 150);
      }
    });
  }

  // ---------- compose & templates ----------

  private templates = seed.templates.map((t) => ({ ...t }));
  private sent: Message[] = [];
  private scheduled: Message[] = [];

  async lookupContact(phone: string) {
    await this.tick();
    const e164 = lightNormalize(phone);
    if (!e164) return null;
    const contact = seed.contacts.find((c) => c.phone === e164);
    return contact ? structuredClone(contact) : null;
  }

  async composeSend(input: {
    channelId: string;
    to: string;
    name?: string;
    body: string;
    mediaUrls?: string[];
    scheduledAt?: string;
  }) {
    await this.tick();
    // Light check for the mock (strict libphonenumber validation lands with the
    // real import in Part 2 — it rejects the fictional 555 seed numbers).
    const e164 = lightNormalize(input.to);
    if (!e164) throw new ApiError(400, "Enter a valid phone number (with country code).");

    const existing = seed.contacts.find((c) => c.phone === e164);
    // Refuse opted-out and blocked numbers before anything else runs.
    if (existing?.optedOut) {
      throw new ApiError(403, `${e164} replied STOP — opted-out numbers can never be messaged.`);
    }
    if (existing?.blocked) {
      throw new ApiError(403, `${e164} is blocked. Unblock the contact first.`);
    }

    let contact = existing;
    if (!contact) {
      contact = {
        id: `c-${Date.now()}`,
        phone: e164,
        firstName: input.name?.split(" ")[0] ?? null,
        lastName: input.name?.split(" ").slice(1).join(" ") || null,
        customFields: {},
        tags: [],
        blocked: false,
        blockedAt: null,
        optedOut: false,
        optedOutAt: null,
        optOutKeyword: null,
        consentSource: "MANUAL",
        consentAt: new Date().toISOString(),
        listIds: [],
        createdAt: new Date().toISOString(),
      };
      seed.contacts.push(contact);
    }

    const me = this.me();
    const message: Message = {
      id: `m-cmp-${this.messageSeq++}`,
      conversationId: null,
      to: e164,
      channelId: input.channelId,
      direction: "OUTBOUND",
      status: "QUEUED",
      body: input.body,
      senderUserId: me?.id ?? null,
      senderName: me?.displayName ?? null,
      mediaUrls: input.mediaUrls ?? [],
      errorCode: null,
      errorMessage: null,
      scheduledAt: input.scheduledAt ?? null,
      createdAt: new Date().toISOString(),
    };
    seed.messages.push(message);

    if (input.scheduledAt) {
      this.scheduled.push(message);
    } else {
      this.sent.push(message);
      const id = message.id;
      setTimeout(() => {
        message.status = "SENT";
        this.emit({ type: "status", conversationId: `cmp:${id}` });
      }, 1200);
      setTimeout(() => {
        message.status = Math.random() < 0.9 ? "DELIVERED" : "UNDELIVERED";
        if (message.status === "UNDELIVERED") {
          message.errorCode = "30003";
          message.errorMessage = "Phone unreachable";
        }
        this.emit({ type: "status", conversationId: `cmp:${id}` });
      }, 3000);
    }
    return structuredClone(message);
  }

  async listSent() {
    await this.tick();
    return structuredClone(
      [...this.sent].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    );
  }

  async listScheduled() {
    await this.tick();
    return structuredClone(
      [...this.scheduled].sort((a, b) => ((a.scheduledAt ?? "") < (b.scheduledAt ?? "") ? -1 : 1)),
    );
  }

  async cancelScheduled(id: string) {
    await this.tick();
    this.scheduled = this.scheduled.filter((m) => m.id !== id);
    const idx = seed.messages.findIndex((m) => m.id === id);
    if (idx >= 0) seed.messages.splice(idx, 1);
  }

  async createTemplate(input: { title: string; body: string; folder?: string | null }) {
    await this.tick();
    if (!input.title.trim() || !input.body.trim()) {
      throw new ApiError(400, "Title and body are required.");
    }
    const template = {
      id: `t-${Date.now()}`,
      title: input.title.trim(),
      body: input.body,
      folder: input.folder?.trim() || null,
    };
    this.templates.push(template);
    return structuredClone(template);
  }

  async updateTemplate(id: string, patch: { title?: string; body?: string; folder?: string | null }) {
    await this.tick();
    const template = this.templates.find((t) => t.id === id);
    if (!template) throw new ApiError(404, "Template not found.");
    if (patch.title !== undefined) template.title = patch.title.trim() || template.title;
    if (patch.body !== undefined) template.body = patch.body;
    if (patch.folder !== undefined) template.folder = patch.folder?.trim() || null;
    return structuredClone(template);
  }

  async deleteTemplate(id: string) {
    await this.tick();
    this.templates = this.templates.filter((t) => t.id !== id);
  }

  async listTemplates() {
    await this.tick();
    return structuredClone(this.templates);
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

/** E.164-shaped or "dialcode + digits"; null when clearly invalid. */
function lightNormalize(raw: string): string | null {
  const value = raw.trim();
  if (/^\+\d{8,15}$/.test(value)) return value;
  return null;
}
