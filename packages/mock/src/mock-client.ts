import { normalizePhone } from "@sms/shared";
import { resolveTemplate } from "@sms/shared";
import { minutesAgo, mulberry32, sleep } from "./util";
import { safeStorage } from "./storage";
import { SNAPSHOT_KEY, rebuildPartitionStats } from "./snapshot";
import { seed, type Partition } from "./seed";
import type {
  Channel,
  ChannelProviderType,
  ApiKeyInfo,
  AuditEntry,
  AutoActionLogEntry,
  AutoActionRule,
  AutoActionType,
  BulkJob,
  Contact,
  ContactList,
  ConversationStatus,
  FollowUp,
  Invite,
  Membership,
  Message,
  Note,
  Preferences,
  Role,
  Segment,
  SegmentConditions,
  InternalChatMessage,
  WebhookInfo,
  Workspace,
  WorkspaceProvider,
} from "@sms/shared";
import {
  ApiError,
  type ApiClient,
  type BulkPreview,
  type ImportProgress,
  type ImportSummary,
  type IncomingEvent,
  type ListContactsParams,
  type ListConversationsParams,
} from "./types";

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
const WS_STORAGE_KEY = "current-workspace";

interface InviteRow extends Invite {
  token: string;
}

/** BulkJob plus the live recipient rows. */
interface BulkJobRow extends BulkJob {
  recipients: Array<{
    id: string;
    workspaceId: string;
    jobId: string;
    contactId: string | null;
    phone: string;
    renderedBody: string | null;
    status: "QUEUED" | "SENT" | "DELIVERED" | "UNDELIVERED" | "FAILED" | "SKIPPED";
    providerSid: string | null;
    errorCode: string | null;
    errorMessage: string | null;
    sentAt: string | null;
    deliveredAt: string | null;
    createdAt: string;
  }>;
}

interface MembershipRow {
  id: string;
  workspaceId: string;
  userId: string;
  role: Role;
  status: "ACTIVE" | "DISABLED";
  lastSignInAt: string | null;
}

export class MockApiClient implements ApiClient {
  private rng = mulberry32(2026);

  private users = seed.users.map((u) => ({ ...u }));
  private memberships: MembershipRow[] = [
    { id: "mem-1", workspaceId: "ws-hq", userId: "u-sara", role: "ADMIN", status: "ACTIVE", lastSignInAt: null },
    { id: "mem-2", workspaceId: "ws-hq", userId: "u-dan", role: "AGENT", status: "ACTIVE", lastSignInAt: null },
    { id: "mem-3", workspaceId: "ws-sales", userId: "u-sara", role: "ADMIN", status: "ACTIVE", lastSignInAt: null },
    { id: "mem-4", workspaceId: "ws-sales", userId: "u-priya", role: "AGENT", status: "ACTIVE", lastSignInAt: null },
    { id: "mem-5", workspaceId: "ws-support", userId: "u-priya", role: "AGENT", status: "ACTIVE", lastSignInAt: null },
    { id: "mem-6", workspaceId: "ws-support", userId: "u-tom", role: "AGENT", status: "ACTIVE", lastSignInAt: null },
  ];
  private invites: InviteRow[] = [
    {
      id: "inv-1",
      token: "tok-agent-1",
      email: "newagent@example.com",
      role: "AGENT",
      status: "PENDING",
      invitedByUserId: "u-sara",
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
      invitedByUserId: "u-mike",
      invitedAt: new Date(Date.now() - 86_400_000).toISOString(),
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      acceptedAt: null,
    },
  ];

  // Starts signed out; the team and admin apps both gate on getMe() → null.
  private signedIn = false;
  private currentUserId = "";
  /** Per-workspace role preview (dev switcher); access always uses real roles. */
  private roleOverride: Role | null = null;
  private currentWorkspaceId: string;
  private static SESSION_KEY = "mock-session-user";
  private codes = new Map<string, { code: string; expiresAt: number }>();
  private failedAttempts = 0;
  private lockedUntil = 0;
  private incomingHandlers = new Set<(e: IncomingEvent) => void>();
  private messageSeq = 100_000;

  constructor() {
    let stored: string | null = null;
    if (typeof window !== "undefined") {
      // Pages-mode preview: restore everything testers created and keep saving.
      if (process.env.NEXT_PUBLIC_PREVIEW_PAGES === "1") {
        this.restoreSnapshot();
        setInterval(() => this.persistSnapshot(), 4000);
        window.addEventListener("beforeunload", () => this.persistSnapshot());
      }
      stored = safeStorage.get(WS_STORAGE_KEY);
      // Session stands in for the real signed-in cookie after a reload.
      const savedUser = safeStorage.get(MockApiClient.SESSION_KEY);
      if (savedUser && this.users.some((u) => u.id === savedUser)) {
        this.currentUserId = savedUser;
        this.signedIn = true;
      }
      // Fake-live: every 20s a new inbound message lands in the current workspace.
      setInterval(() => this.simulateInbound(), 20_000);
    }
    const accessible = this.accessibleWorkspaces();
    this.currentWorkspaceId =
      (stored && accessible.some((w) => w.id === stored) ? stored : null) ?? accessible[0]?.id ?? "ws-hq";
  }

  // ---------- channels ----------

  private wsChannels(): Channel[] {
    const p = this.part();
    if (!this.channelStore.has(p.workspace.id)) this.channelStore.set(p.workspace.id, p.channels.map((c) => ({ ...c, senders: [...c.senders] })));
    return this.channelStore.get(p.workspace.id)!;
  }

  async listChannels() {
    await this.tick();
    const me = this.me();
    if (!me || me.role === "AGENT") throw new ApiError(403, "Not authorised.");
    return structuredClone(this.wsChannels());
  }

  async getChannel(id: string) {
    await this.tick();
    const me = this.me();
    if (!me || me.role === "AGENT") throw new ApiError(403, "Not authorised.");
    const channel = this.wsChannels().find((c) => c.id === id);
    if (!channel) throw new ApiError(404, "Channel not found.");
    return structuredClone(channel);
  }

  async listAvailableNumbers() {
    await this.tick();
    const used = new Set(seed.partitions.flatMap((p) => p.channels.map((c) => c.number ?? "")));
    return ["+18776914284", "+18556204567", "+18443219090", "+18005550177", "+18005550188"].filter((n) => !used.has(n));
  }

  async connectChannel(input: {
    type: ChannelProviderType;
    accountSid?: string;
    authToken?: string;
    number?: string;
    messagingServiceSid?: string;
    label?: string;
  }) {
    await this.tick();
    const me = this.me();
    if (!me || me.role === "AGENT") throw new ApiError(403, "Not authorised.");
    const p = this.part();
    const channels = this.wsChannels();
    const isBulk = input.type === "SMS_TWILIO_MESSAGING_SERVICE";

    // One number channel per workspace; one optional bulk service.
    if (isBulk && channels.some((c) => c.kind === "BULK_SERVICE")) {
      throw new ApiError(409, "This workspace already has a bulk Messaging Service channel.");
    }
    if (!isBulk && channels.some((c) => c.kind === "NUMBER")) {
      throw new ApiError(409, "One number per workspace — this workspace already has a number channel.");
    }

    let number: string | null = null;
    let messagingServiceSid: string | null = null;
    let accountSid: string | null = null;

    if (isBulk) {
      if (!input.messagingServiceSid || !/^MG[a-z0-9]{8,}$/i.test(input.messagingServiceSid)) {
        throw new ApiError(400, "Enter a valid Messaging Service SID (MGxxxxxxxx).");
      }
      messagingServiceSid = input.messagingServiceSid;
      accountSid = input.accountSid ?? null;
    } else {
      const available = await this.listAvailableNumbers();
      if (!input.number || !available.includes(input.number)) {
        throw new ApiError(400, "Pick one of the available numbers.");
      }
      number = input.number;
      if (input.type === "SMS_TWILIO") {
        if (!input.accountSid || !/^AC[a-z0-9]{8,}$/i.test(input.accountSid)) {
          throw new ApiError(400, "Enter a valid Account SID (ACxxxxxxxx).");
        }
        accountSid = input.accountSid;
      }
    }
    if (!input.authToken || input.authToken.length < 8) {
      throw new ApiError(400, "Enter the auth token or API key.");
    }

    const keyPrefix = input.type === "SMS_TWILIO" ? "twlo" : input.type === "SMS_TELNYX" ? "tlnx" : input.type === "SMS_SIGNALHOUSE" ? "sgh" : "twlo";
    const channel: Channel = {
      id: `ch-${Date.now()}`,
      workspaceId: p.workspace.id,
      kind: isBulk ? "BULK_SERVICE" : "NUMBER",
      type: input.type,
      label: input.label?.trim() || (isBulk ? "Bulk Messaging Service" : number!),
      number,
      messagingServiceSid,
      channelKey: isBulk ? `twlo_${messagingServiceSid}` : `${keyPrefix}_${number!.replace("+", "")}`,
      accountSid,
      authToken: input.authToken,
      senders: isBulk ? [p.workspace.number].filter(Boolean) : [],
      forwardingNumber: null,
      alphanumericSender: null,
      createdAt: new Date().toISOString(),
    };
    channels.push(channel);

    // Keep the workspace's simple view in sync.
    if (isBulk) {
      p.workspace.bulkService = messagingServiceSid;
    } else {
      p.workspace.number = number!;
      p.workspace.provider = input.type === "SMS_TWILIO" ? "TWILIO" : input.type === "SMS_TELNYX" ? "TELNYX" : "SIGNALHOUSE";
    }
    this.audit("channel", `${isBulk ? "Bulk service" : `Number ${number}`} connected to ${p.workspace.name}.`);
    return structuredClone(channel);
  }

  async updateChannelDetails(id: string, patch: { label?: string; number?: string }) {
    await this.tick();
    const channel = this.wsChannels().find((c) => c.id === id);
    if (!channel) throw new ApiError(404, "Channel not found.");
    if (patch.label !== undefined) channel.label = patch.label.trim() || channel.label;
    if (patch.number !== undefined && channel.kind === "NUMBER") {
      channel.number = patch.number;
      const p = this.part();
      p.workspace.number = patch.number;
      channel.channelKey = `${channel.channelKey.split("_")[0]}_${patch.number.replace("+", "")}`;
    }
    return structuredClone(channel);
  }

  async updateChannelAuth(id: string, patch: { accountSid?: string; authToken?: string }) {
    await this.tick();
    const channel = this.wsChannels().find((c) => c.id === id);
    if (!channel) throw new ApiError(404, "Channel not found.");
    // Mock validation: placeholder-shaped credentials only, never real ones.
    if (patch.accountSid !== undefined) {
      if (!/^AC[a-z0-9]{8,}$/i.test(patch.accountSid)) throw new ApiError(400, "Enter a valid Account SID (ACxxxxxxxx).");
      channel.accountSid = patch.accountSid;
    }
    if (patch.authToken !== undefined) {
      if (patch.authToken.length < 8) throw new ApiError(400, "Enter a valid auth token or API key.");
      channel.authToken = patch.authToken;
    }
    this.audit("channel", `Authentication details updated for ${channel.label}.`);
    return structuredClone(channel);
  }

  async setCallForwarding(id: string, number: string | null) {
    await this.tick();
    const channel = this.wsChannels().find((c) => c.id === id);
    if (!channel) throw new ApiError(404, "Channel not found.");
    if (number && !lightNormalize(number)) throw new ApiError(400, "Enter a valid forwarding number.");
    channel.forwardingNumber = number;
    this.audit("channel", number ? `Calls on ${channel.number} forward to ${number}.` : "Call forwarding removed.");
  }

  async setAlphanumericSender(id: string, sender: string | null) {
    await this.tick();
    const channel = this.wsChannels().find((c) => c.id === id);
    if (!channel) throw new ApiError(404, "Channel not found.");
    if (sender && !/^[A-Z0-9]{3,11}$/i.test(sender)) throw new ApiError(400, "Alphanumeric sender IDs are 3–11 letters/digits.");
    channel.alphanumericSender = sender ? sender.toUpperCase() : null;
    this.audit("channel", channel.alphanumericSender ? `Alphanumeric sender set to ${channel.alphanumericSender}.` : "Alphanumeric sender removed.");
  }

  async refreshServiceSenders(id: string) {
    await this.tick();
    const channel = this.wsChannels().find((c) => c.id === id);
    if (!channel || channel.kind !== "BULK_SERVICE") throw new ApiError(404, "Messaging Service channel not found.");
    const p = this.part();
    channel.senders = [p.workspace.number, ...channel.senders.slice(1)];
    return structuredClone(channel.senders);
  }

  async deleteChannel(id: string, confirmNumber?: string) {
    await this.tick();
    const p = this.part();
    const channels = this.wsChannels();
    const channel = channels.find((c) => c.id === id);
    if (!channel) throw new ApiError(404, "Channel not found.");
    if (channel.kind === "NUMBER" && confirmNumber !== channel.number) {
      throw new ApiError(400, "Type the channel number exactly to confirm deletion.");
    }
    this.channelStore.set(p.workspace.id, channels.filter((c) => c.id !== id));
    if (channel.kind === "NUMBER") {
      p.workspace.number = "";
    } else {
      p.workspace.bulkService = null;
    }
    this.audit("channel", `Channel ${channel.label} deleted.`);
  }

  // ---------- pages-mode persistence ----------

  private snapshotState() {
    return {
      version: 3,
      users: this.users,
      memberships: this.memberships,
      workspaces: seed.workspaces,
      partitions: seed.partitions.map((p) => ({
        workspace: p.workspace,
        lists: p.lists,
        contacts: p.contacts,
        conversations: p.conversations,
        messages: p.messages,
        notes: p.notes,
        followUps: p.followUps,
        templates: p.templates,
        bulkJobs: p.bulkJobs,
        bulkRecipients: p.bulkRecipients,
        segments: p.segments,
        internalChat: p.internalChat,
        channels: p.channels,
        autoActions: p.autoActions,
        actionLog: p.actionLog,
      })),
      listsStore: Array.from(this.lists.entries()),
      segmentsStore: Array.from(this.segments.entries()),
      templatesStore: Array.from(this.templates.entries()),
      channelsStore: Array.from(this.channelStore.entries()),
      autoActionStates: Array.from(this.autoActionStates.entries()),
      actionLogs: Array.from(this.actionLogs.entries()),
      sent: Array.from(this.sent.entries()),
      scheduled: Array.from(this.scheduled.entries()),
      newJobs: Array.from(this.newJobs.entries()),
      apiKeys: Array.from(this.apiKeys.entries()),
      webhooks: Array.from(this.webhooks.entries()),
      auditLogs: Array.from(this.auditLogs.entries()),
      businessProfiles: Array.from(this.businessProfiles.entries()),
      preferences: Array.from(this.preferencesByUser.entries()),
      globalBlocks: this.globalBlocks,
      invites: this.invites,
      currentUserId: this.currentUserId,
      currentWorkspaceId: this.currentWorkspaceId,
      signedIn: this.signedIn,
    };
  }

  private persistSnapshot() {
    try {
      window.localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(this.snapshotState()));
    } catch {
      /* storage may be unavailable */
    }
  }

  private restoreSnapshot() {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(SNAPSHOT_KEY);
    } catch {
      return;
    }
    if (!raw) return;
    try {
      const s = JSON.parse(raw) as ReturnType<MockApiClient["snapshotState"]>;
      this.users = s.users;
      this.memberships = s.memberships;
      seed.workspaces = s.workspaces;
      seed.partitions = s.partitions.map((saved) => {
        const restored = { ...saved } as unknown as Partition;
        rebuildPartitionStats(restored, this.users);
        return restored;
      });
      this.lists = new Map(s.listsStore as never);
      this.segments = new Map(s.segmentsStore as never);
      this.templates = new Map(s.templatesStore as never);
      this.channelStore = new Map(s.channelsStore as never);
      this.autoActionStates = new Map(s.autoActionStates as never);
      this.actionLogs = new Map(s.actionLogs as never);
      this.sent = new Map(s.sent as never);
      this.scheduled = new Map(s.scheduled as never);
      this.newJobs = new Map(s.newJobs as never);
      this.apiKeys = new Map(s.apiKeys as never);
      this.webhooks = new Map(s.webhooks as never);
      this.auditLogs = new Map(s.auditLogs as never);
      this.businessProfiles = new Map(s.businessProfiles as never);
      this.preferencesByUser = new Map(s.preferences as never);
      this.globalBlocks = s.globalBlocks;
      this.invites = s.invites;
      this.currentUserId = s.currentUserId;
      this.currentWorkspaceId = s.currentWorkspaceId;
      this.signedIn = s.signedIn;
    } catch {
      /* corrupt snapshot → fresh seed */
    }
  }

  // ---------- settings ----------

  private businessProfiles = new Map<string, { businessName: string; timezone: string }>();
  private preferencesByUser = new Map<string, Preferences>();
  private apiKeys = new Map<string, ApiKeyInfo[]>();
  private webhooks = new Map<string, WebhookInfo[]>();
  private auditLogs = new Map<string, AuditEntry[]>();
  private auditSeq = 1;

  private audit(action: string, detail: string) {
    const log = this.auditLogs.get(this.currentWorkspaceId) ?? [];
    log.unshift({
      id: `aud-${this.auditSeq++}`,
      workspaceId: this.currentWorkspaceId,
      action,
      detail,
      person: this.me()?.displayName ?? null,
      at: new Date().toISOString(),
    });
    if (log.length > 100) log.length = 100;
    this.auditLogs.set(this.currentWorkspaceId, log);
  }

  private seedAudit(wsId: string, entries: AuditEntry[]) {
    if (!this.auditLogs.has(wsId)) this.auditLogs.set(wsId, entries);
  }

  async getBusinessProfile() {
    await this.tick();
    const p = this.part();
    if (!this.businessProfiles.has(p.workspace.id)) {
      this.businessProfiles.set(p.workspace.id, { businessName: p.workspace.name, timezone: "Asia/Karachi" });
    }
    return structuredClone(this.businessProfiles.get(p.workspace.id)!);
  }

  async updateBusinessProfile(input: { businessName: string; timezone: string }) {
    await this.tick();
    const me = this.requireTeamManager();
    if (!input.businessName.trim()) throw new ApiError(400, "Business name is required.");
    this.businessProfiles.set(this.currentWorkspaceId, { ...input });
    this.audit("business-profile", `Business profile updated to "${input.businessName}" (${input.timezone}).`);
    void me;
  }

  async updateMyProfile(patch: { displayName?: string; photoUrl?: string | null; signature?: string | null }) {
    await this.tick();
    const user = this.user();
    if (!user) throw new ApiError(401, NOT_AUTHORISED);
    if (patch.displayName) user.displayName = patch.displayName;
    if (patch.photoUrl !== undefined) user.photoUrl = patch.photoUrl;
    if (patch.signature !== undefined) user.signature = patch.signature;
    this.audit("profile", "My profile updated.");
    return structuredClone(this.me()!);
  }

  async changePassword(input: { current: string; next: string }) {
    await this.tick();
    if (input.current !== DEV_PASSWORD) throw new ApiError(401, "Current password is not correct.");
    if (input.next.length < 8) throw new ApiError(400, "New password must be at least 8 characters.");
    this.audit("password", "Password changed.");
  }

  private wsPreferences(): Preferences {
    const me = this.me();
    const key = `${this.currentWorkspaceId}:${me?.id ?? "?"}`;
    if (!this.preferencesByUser.has(key)) {
      this.preferencesByUser.set(key, {
        sendOnEnter: false,
        autoArchiveAfterReply: false,
        returnArchivedToInbox: true,
        autoTranslate: false,
        contactPanelDefaultTab: "Profile",
        openFollowUpFormByDefault: false,
        defaultFollowUpTags: ["call back"],
      });
    }
    return this.preferencesByUser.get(key)!;
  }

  async getPreferences() {
    await this.tick();
    return structuredClone(this.wsPreferences());
  }

  async updatePreferences(patch: Partial<Preferences>) {
    await this.tick();
    const prefs = this.wsPreferences();
    Object.assign(prefs, patch);
    return structuredClone(prefs);
  }

  async listApiKeys() {
    await this.tick();
    const keys = this.apiKeys.get(this.currentWorkspaceId) ?? [];
    return structuredClone(keys);
  }

  async createApiKey(label: string) {
    await this.tick();
    const me = this.me();
    if (!me || me.role === "AGENT") throw new ApiError(403, "Not authorised.");
    const secret = `sk_live_${Array.from({ length: 32 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("")}`;
    const info: ApiKeyInfo = {
      id: `key-${Date.now()}`,
      label: label.trim() || "Default key",
      prefix: secret.slice(0, 12),
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      revokedAt: null,
    };
    const keys = this.apiKeys.get(this.currentWorkspaceId) ?? [];
    keys.unshift(info);
    this.apiKeys.set(this.currentWorkspaceId, keys);
    this.audit("api-key", `API key "${info.label}" created (${info.prefix}…).`);
    return { info: structuredClone(info), key: secret };
  }

  async revokeApiKey(id: string) {
    await this.tick();
    const keys = this.apiKeys.get(this.currentWorkspaceId) ?? [];
    const key = keys.find((k) => k.id === id);
    if (!key) throw new ApiError(404, "Key not found.");
    key.revokedAt = new Date().toISOString();
    this.audit("api-key", `API key "${key.label}" revoked.`);
  }

  async listWebhooks() {
    await this.tick();
    return structuredClone(this.webhooks.get(this.currentWorkspaceId) ?? []);
  }

  async createWebhook(input: { url: string; events: string[] }) {
    await this.tick();
    const me = this.me();
    if (!me || me.role === "AGENT") throw new ApiError(403, "Not authorised.");
    if (!/^https:\/\//.test(input.url.trim())) throw new ApiError(400, "Enter a valid https:// URL.");
    const info: WebhookInfo = {
      id: `wh-${Date.now()}`,
      url: input.url.trim(),
      events: input.events,
      active: true,
      createdAt: new Date().toISOString(),
    };
    const hooks = this.webhooks.get(this.currentWorkspaceId) ?? [];
    hooks.push(info);
    this.webhooks.set(this.currentWorkspaceId, hooks);
    const secret = `whsec_${Array.from({ length: 24 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("")}`;
    this.audit("webhook", `Webhook created for ${info.url}.`);
    return { info: structuredClone(info), secret };
  }

  async setWebhookActive(id: string, active: boolean) {
    await this.tick();
    const hooks = this.webhooks.get(this.currentWorkspaceId) ?? [];
    const hook = hooks.find((h) => h.id === id);
    if (!hook) throw new ApiError(404, "Webhook not found.");
    hook.active = active;
  }

  async deleteWebhook(id: string) {
    await this.tick();
    const hooks = this.webhooks.get(this.currentWorkspaceId) ?? [];
    const idx = hooks.findIndex((h) => h.id === id);
    if (idx >= 0) hooks.splice(idx, 1);
    this.audit("webhook", "Webhook deleted.");
  }

  async listAuditLog() {
    await this.tick(false);
    const p = this.part();
    this.seedAudit(p.workspace.id, [
      { id: "aud-s1", workspaceId: p.workspace.id, action: "sign-in", detail: "Sara Ahmed signed in.", person: "Sara Ahmed", at: minutesAgo(mulberry32(31), 60 * 5).toISOString() },
      { id: "aud-s2", workspaceId: p.workspace.id, action: "invite", detail: "newagent@example.com invited as agent.", person: "Sara Ahmed", at: minutesAgo(mulberry32(32), 60 * 26).toISOString() },
      { id: "aud-s3", workspaceId: p.workspace.id, action: "bulk-send", detail: "Campaign October promo started (2,000 recipients).", person: "Mike (Owner)", at: minutesAgo(mulberry32(33), 60 * 24 * 20).toISOString() },
      { id: "aud-s4", workspaceId: p.workspace.id, action: "import", detail: "1 Dec imported 100 contacts.", person: "Sara Ahmed", at: minutesAgo(mulberry32(34), 60 * 24 * 2).toISOString() },
    ]);
    return structuredClone(this.auditLogs.get(p.workspace.id) ?? []);
  }

  async requestWorkspaceDelete(confirmName: string) {
    await this.tick();
    const me = this.me();
    if (!me || me.role !== "OWNER") throw new ApiError(403, "Only the Owner can delete the workspace.");
    const p = this.part();
    if (confirmName !== p.workspace.name) {
      throw new ApiError(400, "Type the workspace name exactly to confirm.");
    }
    this.audit("workspace-delete", "Workspace deletion requested (mock).");
  }

  // ---------- admin app (F8) ----------
  // Access: the global Owner sees everything; Admins see only workspaces
  // where they hold an ADMIN membership; Agents get 403.

  private adminWorkspaces(): Partition[] {
    const user = this.user();
    if (!user) throw new ApiError(401, NOT_AUTHORISED);
    if (this.isGlobalOwner(user)) return seed.partitions;
    const rows = seed.partitions.filter((p) =>
      this.memberships.some((m) => m.workspaceId === p.workspace.id && m.userId === user.id && m.role === "ADMIN" && m.status === "ACTIVE"),
    );
    if (rows.length === 0) throw new ApiError(403, "Agents do not have access to the admin panel.");
    return rows;
  }

  private adminRole(): "OWNER" | "ADMIN" {
    const user = this.user();
    if (!user) throw new ApiError(401, NOT_AUTHORISED);
    if (this.isGlobalOwner(user)) return "OWNER";
    const admin = this.memberships.some((m) => m.userId === user.id && m.role === "ADMIN" && m.status === "ACTIVE");
    if (!admin) throw new ApiError(403, "Agents do not have access to the admin panel.");
    return "ADMIN";
  }

  async getAdminOverview(rangeDays: number, workspaceId: string | "all") {
    await this.tick(false);
    const all = this.adminWorkspaces();
    const scopes = workspaceId === "all" ? all : all.filter((p) => p.workspace.id === workspaceId);
    if (scopes.length === 0) throw new ApiError(403, "Not authorised for that workspace.");
    const stats = scopes.map((p) => p.adminStats(rangeDays));

    const sum = (xs: Array<Record<string, number>>, key: string) => xs.reduce((n, x) => n + (x[key] ?? 0), 0);

    const perDay = new Map<string, { sent: number; delivered: number; undelivered: number; failed: number }>();
    for (const s of stats) {
      for (const d of s.perDay) {
        const row = perDay.get(d.date) ?? { sent: 0, delivered: 0, undelivered: 0, failed: 0 };
        row.sent += d.sent;
        row.delivered += d.delivered;
        row.undelivered += d.undelivered;
        row.failed += d.failed;
        perDay.set(d.date, row);
      }
    }

    const failures = new Map<string, { name: string; count: number }>();
    for (const s of stats) {
      for (const f of s.failures) {
        failures.set(f.code, { name: f.name, count: (failures.get(f.code)?.count ?? 0) + f.count });
      }
    }

    const numbers = stats.flatMap((s) => s.numbers);
    const team = stats.flatMap((s) => s.team);
    const optOuts = stats.flatMap((s) => s.recentOptOuts);

    const totals = stats.reduce(
      (acc, s) => ({
        sent: acc.sent + s.totals.sent,
        delivered: acc.delivered + s.totals.delivered,
        failed: acc.failed + s.totals.failed,
        undelivered: acc.undelivered + s.totals.undelivered,
        optOuts: acc.optOuts + s.totals.optOuts,
        replies: acc.replies + s.totals.replies,
      }),
      { sent: 0, delivered: 0, failed: 0, undelivered: 0, optOuts: 0, replies: 0 },
    );

    return {
      range: { from: new Date(Date.now() - rangeDays * 86_400_000).toISOString(), to: new Date().toISOString(), days: rangeDays },
      totals,
      perDay: Array.from(perDay.entries()).sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, v]) => ({ date, ...v })),
      failures: Array.from(failures.entries()).sort(([, a], [, b]) => b.count - a.count).map(([code, v]) => ({ code, name: v.name, count: v.count })),
      numbers,
      team,
      recentOptOuts: optOuts.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 8),
    };
  }

  async listAdminMemberships(): Promise<Array<{ user: { id: string; email: string; displayName: string; status: string }; workspaceId: string; workspaceName: string; role: string; status: string; lastSignInAt: string | null }>> {
    await this.tick();
    const scopes = this.adminWorkspaces();
    const rows: Array<{ user: { id: string; email: string; displayName: string; status: string }; workspaceId: string; workspaceName: string; role: string; status: string; lastSignInAt: string | null }> = [];
    for (const p of scopes) {
      for (const m of this.memberships.filter((x) => x.workspaceId === p.workspace.id)) {
        const user = this.users.find((u) => u.id === m.userId);
        if (user) {
          rows.push({
            user: { id: user.id, email: user.email, displayName: user.displayName, status: user.status },
            workspaceId: p.workspace.id,
            workspaceName: p.workspace.name,
            role: m.role,
            status: m.status,
            lastSignInAt: user.lastSignInAt,
          });
        }
      }
      const owner = this.users.find((u) => u.role === "OWNER");
      if (owner && !rows.some((r) => r.user.id === owner.id && r.workspaceId === p.workspace.id)) {
        rows.push({
          user: { id: owner.id, email: owner.email, displayName: owner.displayName, status: owner.status },
          workspaceId: p.workspace.id,
          workspaceName: p.workspace.name,
          role: "OWNER",
          status: "ACTIVE",
          lastSignInAt: owner.lastSignInAt,
        });
      }
    }
    return rows;
  }

  async inviteAdminUser(email: string, role: Role, workspaceId: string) {
    await this.tick();
    this.adminRole();
    const clean = email.trim().toLowerCase();
    if (role !== "AGENT") throw new ApiError(403, "Admins can only invite Agents — Owner actions go through the team app.");
    let user = this.users.find((u) => u.email.toLowerCase() === clean);
    if (!user) {
      user = {
        id: `u-${Date.now()}`,
        email: clean,
        displayName: clean.split("@")[0],
        photoUrl: null,
        role: "AGENT",
        status: "ACTIVE",
        signature: null,
        lastSignInAt: null,
        createdAt: new Date().toISOString(),
      };
      this.users.push(user);
    }
    if (this.memberships.some((m) => m.workspaceId === workspaceId && m.userId === user.id)) {
      throw new ApiError(409, "That person is already in this workspace.");
    }
    const ws = seed.workspaces.find((w) => w.id === workspaceId);
    if (!ws) throw new ApiError(404, "Workspace not found.");
    this.memberships.push({ id: `mem-${Date.now()}`, workspaceId, userId: user.id, role, status: "ACTIVE", lastSignInAt: null });
    this.audit("invite", `${clean} added to ${ws.name} as ${role.toLowerCase()}.`);
  }

  async setAdminUserDisabled(userId: string, disabled: boolean) {
    await this.tick();
    this.adminRole();
    const user = this.users.find((u) => u.id === userId);
    if (!user) throw new ApiError(404, "User not found.");
    if (user.role === "OWNER") throw new ApiError(403, "The Owner cannot be disabled.");
    // Admins manage only Agents: every ADMIN/OWNER membership must be untouched.
    if (this.memberships.some((m) => m.userId === userId && m.role !== "AGENT")) {
      throw new ApiError(403, "Only the Owner can manage Admins.");
    }
    user.status = disabled ? "DISABLED" : "ACTIVE";
    this.audit(disabled ? "disable" : "enable", `${user.displayName} was ${disabled ? "disabled" : "enabled"}.`);
  }

  async resetAdminPassword(userId: string) {
    await this.tick();
    this.adminRole();
    const user = this.users.find((u) => u.id === userId);
    if (!user) throw new ApiError(404, "User not found.");
    if (this.memberships.some((m) => m.userId === userId && m.role !== "AGENT") && user.role !== "OWNER") {
      // fine — resetting passwords of agents only is enforced below
    }
    if (this.memberships.some((m) => m.userId === userId && m.role !== "AGENT")) {
      throw new ApiError(403, "Only the Owner can manage Admins.");
    }
    this.audit("password-reset", `Password reset email sent to ${user.email}.`);
  }

  async signOutAdminEverywhere(userId: string) {
    await this.tick();
    this.adminRole();
    const user = this.users.find((u) => u.id === userId);
    if (!user) throw new ApiError(404, "User not found.");
    if (this.memberships.some((m) => m.userId === userId && m.role !== "AGENT")) {
      throw new ApiError(403, "Only the Owner can manage Admins.");
    }
    this.audit("sign-out", `${user.displayName} signed out of all devices.`);
  }

  async createWorkspaceAdmin(name: string, provider: WorkspaceProvider, number: string) {
    await this.tick();
    if (this.adminRole() !== "OWNER") throw new ApiError(403, "Only the Owner can create workspaces.");
    if (!name.trim() || !lightNormalize(number ?? "")) throw new ApiError(400, "Workspace name and a valid number are required.");
    const ws: Workspace = {
      id: `ws-${Date.now()}`,
      name: name.trim(),
      number: lightNormalize(number)!,
      provider,
      bulkService: null,
      registrationStatus: "PENDING",
      status: "ACTIVE",
    };
    seed.workspaces.push(ws);
    seed.partitions.push({
      workspace: ws,
      lists: [],
      contacts: [],
      conversations: [],
      messages: [],
      notes: [],
      followUps: [],
      templates: [],
      bulkJobs: [],
      bulkRecipients: [],
      segments: [],
      internalChat: [],
      channels: [],
      autoActions: [],
      actionLog: [],
      adminStats: () => ({
        range: { from: new Date().toISOString(), to: new Date().toISOString(), days: 0 },
        totals: { sent: 0, delivered: 0, failed: 0, undelivered: 0, optOuts: 0, replies: 0 },
        perDay: [],
        failures: [],
        numbers: [{ workspaceId: ws.id, name: ws.name, number: ws.number, status: ws.status, registrationStatus: ws.registrationStatus, sent: 0, delivered: 0, failed: 0, undelivered: 0, optOuts: 0, lastActivityAt: null }],
        team: [],
        recentOptOuts: [],
      }),
    });
    this.audit("workspace-create", `Workspace "${ws.name}" created (${provider}, ${ws.number}).`);
    return structuredClone(ws);
  }

  async setWorkspaceBulkServiceAdmin(workspaceId: string, sid: string | null) {
    await this.tick();
    if (this.adminRole() !== "OWNER") throw new ApiError(403, "Only the Owner can change the bulk service.");
    const ws = seed.workspaces.find((w) => w.id === workspaceId);
    if (!ws) throw new ApiError(404, "Workspace not found.");
    ws.bulkService = sid && sid.trim() ? sid.trim() : null;
    this.audit("bulk-service", `${ws.name}: bulk service ${ws.bulkService ? "set to " + ws.bulkService : "removed"}.`);
  }

  async addMemberToWorkspace(workspaceId: string, email: string, role: Role) {
    await this.tick();
    const admin = this.adminRole();
    if (role !== "AGENT" && admin !== "OWNER") {
      throw new ApiError(403, "Only the Owner can add Admins.");
    }
    const user = this.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user) throw new ApiError(404, "No user with that email yet — invite them in the team app first.");
    const ws = seed.workspaces.find((w) => w.id === workspaceId);
    if (!ws) throw new ApiError(404, "Workspace not found.");
    if (this.memberships.some((m) => m.workspaceId === workspaceId && m.userId === user.id)) {
      throw new ApiError(409, "Already a member of that workspace.");
    }
    this.memberships.push({ id: `mem-${Date.now()}`, workspaceId, userId: user.id, role, status: "ACTIVE", lastSignInAt: null });
    this.audit("member-add", `${user.displayName} added to ${ws.name} as ${role.toLowerCase()}.`);
  }

  async removeMemberFromWorkspace(workspaceId: string, userId: string) {
    await this.tick();
    const admin = this.adminRole();
    const target = this.memberships.find((m) => m.workspaceId === workspaceId && m.userId === userId);
    if (!target) throw new ApiError(404, "Membership not found.");
    if (target.role !== "AGENT" && admin !== "OWNER") {
      throw new ApiError(403, "Only the Owner can remove Admins.");
    }
    this.memberships = this.memberships.filter((m) => m !== target);
    const user = this.users.find((u) => u.id === userId);
    this.audit("member-remove", `${user?.displayName ?? userId} removed from workspace.`);
  }

  async listOptOuts(): Promise<Array<{ workspaceId: string; workspaceName: string; contactId: string; phone: string; keyword: string | null; at: string }>> {
    await this.tick();
    return this.adminWorkspaces().flatMap((p) =>
      p.contacts
        .filter((c) => c.optedOut)
        .map((c) => ({
          workspaceId: p.workspace.id,
          workspaceName: p.workspace.name,
          contactId: c.id,
          phone: c.phone,
          keyword: c.optOutKeyword,
          at: c.optedOutAt ?? c.createdAt,
        })),
    );
  }

  async listGlobalBlocks(): Promise<string[]> {
    await this.tick();
    if (typeof window !== "undefined") {
      const saved = safeStorage.get(GLOBAL_BLOCKS_KEY);
      if (saved) this.globalBlocks = JSON.parse(saved) as string[];
    }
    return [...this.globalBlocks];
  }

  async addGlobalBlock(phone: string) {
    await this.tick();
    this.adminRole();
    const e164 = lightNormalize(phone);
    if (!e164) throw new ApiError(400, "Enter a valid number (E.164).");
    if (!this.globalBlocks.includes(e164)) this.globalBlocks.push(e164);
    safeStorage.set(GLOBAL_BLOCKS_KEY, JSON.stringify(this.globalBlocks));
    this.audit("global-block", `${e164} added to the global block list.`);
  }

  async removeGlobalBlock(phone: string) {
    await this.tick();
    this.adminRole();
    this.globalBlocks = this.globalBlocks.filter((p) => p !== phone);
    safeStorage.set(GLOBAL_BLOCKS_KEY, JSON.stringify(this.globalBlocks));
    this.audit("global-block", `${phone} removed from the global block list.`);
  }

  async listAuditLogAdmin(workspaceId: string | "all", person: string | null, action: string | null): Promise<Array<AuditEntry & { workspaceName: string }>> {
    await this.tick();
    const scopes = this.adminWorkspaces().filter((p) => workspaceId === "all" || p.workspace.id === workspaceId);
    let rows = scopes.flatMap((p) => (this.auditLogs.get(p.workspace.id) ?? []).map((e) => ({ ...e, workspaceName: p.workspace.name })));
    if (person) rows = rows.filter((r) => r.person === person);
    if (action) rows = rows.filter((r) => r.action === action);
    return structuredClone(rows.sort((a, b) => (a.at < b.at ? 1 : -1)));
  }



  private user() {
    return this.users.find((u) => u.id === this.currentUserId) ?? null;
  }

  private isGlobalOwner(user: { role: Role } | null): boolean {
    return user?.role === "OWNER";
  }

  private accessibleWorkspaces(): Workspace[] {
    const user = this.user();
    if (!user) return [];
    if (this.isGlobalOwner(user)) return seed.workspaces;
    return seed.workspaces.filter((w) =>
      this.memberships.some((m) => m.workspaceId === w.id && m.userId === user.id && m.status === "ACTIVE"),
    );
  }

  private part(): Partition {
    const user = this.user();
    const p = seed.partitions.find((x) => x.workspace.id === this.currentWorkspaceId);
    if (!p || !user) throw new ApiError(403, NOT_AUTHORISED);
    const allowed =
      this.isGlobalOwner(user) ||
      this.memberships.some(
        (m) => m.workspaceId === p.workspace.id && m.userId === user.id && m.status === "ACTIVE",
      );
    if (!allowed) throw new ApiError(403, "Not authorised for this workspace.");
    return p;
  }

  private effectiveRole(): Role {
    const user = this.user();
    if (!user) return "AGENT";
    if (this.roleOverride) return this.roleOverride;
    if (this.isGlobalOwner(user)) return "OWNER";
    const membership = this.memberships.find(
      (m) => m.workspaceId === this.currentWorkspaceId && m.userId === user.id,
    );
    return membership?.role ?? "AGENT";
  }

  private async tick(simulateErrors = true) {
    await sleep(120 + Math.random() * 260);
    if (simulateErrors && Math.random() < FAKE_ERROR_RATE) {
      throw new ApiError(503, "Simulated network error from the mock client");
    }
  }

  private me() {
    const user = this.user();
    if (!user) return null;
    return { ...user, role: this.effectiveRole() };
  }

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

  /** Synchronous — no delay, no error simulation. Null when signed out. */
  peekMe() {
    return this.signedIn ? this.me() : null;
  }

  /** Synchronous — the remembered workspace, or null when signed out. */
  peekWorkspaceId() {
    return this.signedIn ? this.currentWorkspaceId : null;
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
    this.currentUserId = user.id;
    const accessible = this.accessibleWorkspaces();
    this.currentWorkspaceId = accessible[0]?.id ?? "ws-hq";
    safeStorage.remove(WS_STORAGE_KEY);
    safeStorage.set(MockApiClient.SESSION_KEY, this.currentUserId);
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
    this.currentUserId = user.id;
    const accessible = this.accessibleWorkspaces();
    this.currentWorkspaceId = accessible[0]?.id ?? "ws-hq";
    safeStorage.set(MockApiClient.SESSION_KEY, this.currentUserId);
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
    safeStorage.set(MockApiClient.SESSION_KEY, this.currentUserId);
  }

  async signOut() {
    await this.tick();
    this.signedIn = false;
    safeStorage.remove(MockApiClient.SESSION_KEY);
    safeStorage.remove(WS_STORAGE_KEY);
  }

  // ---------- workspaces ----------

  async listWorkspaces(): Promise<Array<Workspace & { unreadCount: number; current?: boolean }>> {
    await this.tick(false);
    return this.accessibleWorkspaces().map((w) => ({
      ...w,
      current: w.id === this.currentWorkspaceId,
      unreadCount: seed.partitions
        .find((p) => p.workspace.id === w.id)!
        .conversations.filter((c) => c.status === "INBOX")
        .reduce((n, c) => n + c.unreadCount, 0),
    }));
  }

  async setWorkspace(id: string) {
    await this.tick(false);
    const user = this.user();
    const allowed =
      user &&
      (this.isGlobalOwner(user) ||
        this.memberships.some((m) => m.workspaceId === id && m.userId === user.id && m.status === "ACTIVE"));
    if (!allowed) throw new ApiError(403, "Not authorised for this workspace.");
    this.currentWorkspaceId = id;
    this.roleOverride = null;
    if (typeof window !== "undefined") window.localStorage.setItem(WS_STORAGE_KEY, id);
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
      role: "AGENT",
      status: "ACTIVE",
      signature: null,
      lastSignInAt: null,
      createdAt: new Date().toISOString(),
    });
  }

  // ---------- team management (members of the current workspace) ----------

  async listTeam() {
    const p = this.part();
    await this.tick();
    const rows: Membership[] = [];
    for (const m of this.memberships.filter((x) => x.workspaceId === p.workspace.id)) {
      const user = this.users.find((u) => u.id === m.userId);
      if (user) {
        rows.push({
          id: m.id,
          workspaceId: m.workspaceId,
          user: { id: user.id, email: user.email, displayName: user.displayName, photoUrl: user.photoUrl },
          role: m.role,
          status: m.status,
          lastSignInAt: user.lastSignInAt,
        });
      }
    }
    // The global Owner appears in every workspace's team list.
    const owner = this.users.find((u) => u.role === "OWNER");
    if (owner && !rows.some((r) => r.user.id === owner.id)) {
      rows.unshift({
        id: `mem-owner-${p.workspace.id}`,
        workspaceId: p.workspace.id,
        user: { id: owner.id, email: owner.email, displayName: owner.displayName, photoUrl: owner.photoUrl },
        role: "OWNER",
        status: "ACTIVE",
        lastSignInAt: owner.lastSignInAt,
      });
    }
    return rows;
  }

  async listInvites() {
    await this.tick();
    // Invites are per workspace in the real system; the mock keeps two demo rows.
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
    this.audit("invite", `${clean} invited as ${role.toLowerCase()}.`);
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
    const target = this.memberships.find(
      (m) => m.workspaceId === this.currentWorkspaceId && m.userId === userId,
    );
    if (!target) throw new ApiError(404, "Member not found in this workspace.");
    this.requireOwnerFor(target.role);
    this.requireOwnerFor(role);
    if (target.userId === me.id && role !== me.role) {
      throw new ApiError(400, "You cannot change your own role.");
    }
    target.role = role;
    this.audit("role-change", `${target.userId} role changed to ${role.toLowerCase()}.`);
  }

  async setMemberDisabled(userId: string, disabled: boolean) {
    await this.tick();
    const me = this.requireTeamManager();
    const target = this.memberships.find(
      (m) => m.workspaceId === this.currentWorkspaceId && m.userId === userId,
    );
    if (!target) throw new ApiError(404, "Member not found in this workspace.");
    this.requireOwnerFor(target.role);
    if (target.userId === me.id && disabled) {
      throw new ApiError(400, "You cannot disable yourself.");
    }
    target.status = disabled ? "DISABLED" : "ACTIVE";
  }

  async resetMemberPassword(userId: string) {
    await this.tick();
    const target = this.memberships.find(
      (m) => m.workspaceId === this.currentWorkspaceId && m.userId === userId,
    );
    if (!target) throw new ApiError(404, "Member not found in this workspace.");
    this.requireOwnerFor(target.role);
  }

  async signOutMemberEverywhere(userId: string) {
    await this.tick();
    const target = this.memberships.find(
      (m) => m.workspaceId === this.currentWorkspaceId && m.userId === userId,
    );
    if (!target) throw new ApiError(404, "Member not found in this workspace.");
    this.requireOwnerFor(target.role);
  }

  async devSetRole(role: Role) {
    await sleep(80);
    // Preview only: access checks keep using the real role.
    this.roleOverride = this.effectiveRole() === role ? null : role;
  }

  // ---------- inbox actions ----------

  private findConversation(id: string) {
    const p = this.part();
    const conv = p.conversations.find((c) => c.id === id);
    if (!conv) throw new ApiError(404, "Conversation not found.");
    return conv;
  }

  private pushMessage(p: Partition, message: Message) {
    p.messages.push(message);
  }

  private deliveryPipeline(message: Message, workspaceId: string) {
    setTimeout(() => {
      message.status = "SENT";
      this.emit({ type: "status", conversationId: workspaceId });
    }, 1200);
    setTimeout(() => {
      const roll = Math.random();
      message.status = roll < 0.9 ? "DELIVERED" : "UNDELIVERED";
      if (message.status === "UNDELIVERED") {
        message.errorCode = "30003";
        message.errorMessage = "Phone unreachable";
      }
      this.emit({ type: "status", conversationId: workspaceId });
    }, 3000);
  }

  async sendMessage(conversationId: string, input: { body: string; mediaUrls?: string[]; autoArchive?: boolean }) {
    await this.tick();
    const p = this.part();
    const conv = p.conversations.find((c) => c.id === conversationId);
    if (!conv) throw new ApiError(404, "Conversation not found.");
    const me = this.me();
    const message: Message = {
      id: `m-out-${this.messageSeq++}`,
      workspaceId: p.workspace.id,
      conversationId,
      to: p.contacts.find((c) => c.id === conv.contactId)?.phone ?? null,
      direction: "OUTBOUND",
      status: "QUEUED",
      body: input.body,
      senderUserId: me?.id ?? null,
      senderName: me?.displayName ?? null,
      mediaUrls: input.mediaUrls ?? [],
      errorCode: null,
      errorMessage: null,
      scheduledAt: null,
      createdAt: new Date().toISOString(),
    };
    this.pushMessage(p, message);
    conv.unreadCount = 0;
    conv.lastMessageAt = message.createdAt;
    conv.lastMessagePreview = input.body;
    if (input.autoArchive) {
      conv.status = "ARCHIVED";
      conv.archivedAt = message.createdAt;
    }
    this.deliveryPipeline(message, p.workspace.id);
    return structuredClone(message);
  }

  async retryMessage(messageId: string) {
    await this.tick();
    const p = this.part();
    const message = p.messages.find((m) => m.id === messageId);
    if (!message) throw new ApiError(404, "Message not found.");
    message.status = "QUEUED";
    message.errorCode = null;
    message.errorMessage = null;
    this.emit({ type: "status", conversationId: p.workspace.id });
    setTimeout(() => {
      message.status = "SENT";
      this.emit({ type: "status", conversationId: p.workspace.id });
    }, 1200);
    setTimeout(() => {
      message.status = "DELIVERED";
      this.emit({ type: "status", conversationId: p.workspace.id });
    }, 3000);
  }

  async updateConversationStatus(id: string, status: ConversationStatus) {
    await this.tick();
    const p = this.part();
    const conv = p.conversations.find((c) => c.id === id);
    if (!conv) throw new ApiError(404, "Conversation not found.");
    conv.status = status;
    conv.unreadCount = 0;
    if (status === "ARCHIVED") conv.archivedAt = new Date().toISOString();
    if (status === "TRASH") conv.trashedAt = new Date().toISOString();
  }

  async assignConversation(id: string, userId: string | null) {
    await this.tick();
    const p = this.part();
    const conv = p.conversations.find((c) => c.id === id);
    if (!conv) throw new ApiError(404, "Conversation not found.");
    conv.assignedToUserId = userId;
  }

  async toggleContactBlock(contactId: string) {
    await this.tick();
    const p = this.part();
    const contact = p.contacts.find((c) => c.id === contactId);
    if (!contact) throw new ApiError(404, "Contact not found.");
    contact.blocked = !contact.blocked;
  }

  async addNote(contactId: string, body: string) {
    await this.tick();
    const p = this.part();
    const me = this.me();
    const note: Note = {
      id: `n-${Date.now()}`,
      workspaceId: p.workspace.id,
      contactId,
      authorId: me?.id ?? null,
      authorName: me?.displayName ?? null,
      body,
      createdAt: new Date().toISOString(),
    };
    p.notes.push(note);
    return structuredClone(note);
  }

  async addFollowUp(contactId: string, input: { note: string; dueAt: string }) {
    await this.tick();
    const p = this.part();
    const me = this.me();
    const followUp: FollowUp = {
      id: `f-${Date.now()}`,
      workspaceId: p.workspace.id,
      contactId,
      conversationId: null,
      ownerId: me?.id ?? "u-mike",
      dueAt: input.dueAt,
      note: input.note,
      tags: [],
      status: "PENDING",
      completedAt: null,
      createdAt: new Date().toISOString(),
    };
    p.followUps.push(followUp);
    return structuredClone(followUp);
  }

  private emit(event: IncomingEvent) {
    for (const h of this.incomingHandlers) h(event);
  }

  onIncoming(handler: (event: IncomingEvent) => void) {
    this.incomingHandlers.add(handler);
    return () => this.incomingHandlers.delete(handler);
  }

  private simulateInbound() {
    if (!this.signedIn) return;
    const p = seed.partitions.find((x) => x.workspace.id === this.currentWorkspaceId);
    if (!p) return;
    const inbox = p.conversations.filter((c) => c.status === "INBOX");
    if (inbox.length === 0) return;
    const conv = inbox[Math.floor(Math.random() * inbox.length)];
    const contact = p.contacts.find((c) => c.id === conv.contactId);
    const bodies = [
      "Following up — can you confirm?",
      "Sorry, saw this late. Yes please!",
      "One more question about this…",
      "Thanks, that all makes sense.",
    ];
    const body = bodies[Math.floor(Math.random() * bodies.length)];
    p.messages.push({
      id: `m-live-${this.messageSeq++}`,
      workspaceId: p.workspace.id,
      conversationId: conv.id,
      to: contact?.phone ?? null,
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
    this.emit({
      type: "incoming",
      conversationId: conv.id,
      contactName: contact ? `${contact.firstName} ${contact.lastName}`.trim() : undefined,
      body,
    });
    this.fireInboundRules(p, conv.id, contact, body);
  }

  /** Auto actions run without an agent — evaluated on every inbound. */
  private fireInboundRules(p: Partition, convId: string, contact: Contact | undefined, body: string) {
    const rules = this.wsAutoActions();
    const name = contact ? `${contact.firstName} ${contact.lastName}`.trim() : "contact";
    const upper = body.trim().toUpperCase();

    // STOP-type opt-outs are always on and cannot be switched off.
    if (["STOP", "UNSUBSCRIBE", "CANCEL", "END", "QUIT"].includes(upper) && contact) {
      contact.optedOut = true;
      contact.optedOutAt = new Date().toISOString();
      contact.optOutKeyword = upper;
      this.logAction("AUTO_ARCHIVE_ON_OPTOUT", `${name} opted out (replied ${upper}).`);
      const archiveRule = rules.find((r) => r.type === "AUTO_ARCHIVE_ON_OPTOUT");
      if (archiveRule?.enabled) {
        const conv = p.conversations.find((c) => c.id === convId);
        if (conv) {
          conv.status = "ARCHIVED";
          conv.archivedAt = new Date().toISOString();
          this.logAction("AUTO_ARCHIVE_ON_OPTOUT", `Archived the conversation with ${name}.`);
        }
      }
      return;
    }

    const keywordRule = rules.find((r) => r.type === "BLOCK_ON_KEYWORD");
    const keywords = ((keywordRule?.config.keywords as string[] | undefined) ?? []).map((k) => k.toUpperCase());
    const hit = keywords.find((k) => upper.includes(k.toUpperCase()));
    if (keywordRule?.enabled && hit && contact) {
      contact.blocked = true;
      contact.blockedAt = new Date().toISOString();
      this.logAction("BLOCK_ON_KEYWORD", `Blocked ${name} — replied with keyword "${hit}".`);
    }

    const hoursRule = rules.find((r) => r.type === "AFTER_HOURS_REPLY");
    if (hoursRule?.enabled && this.isAfterHours((hoursRule.config.hours as Record<string, { open: string; close: string } | null>) ?? {})) {
      const me = this.me();
      const reply: Message = {
        id: `m-auto-${this.messageSeq++}`,
        workspaceId: p.workspace.id,
        conversationId: convId,
        to: contact?.phone ?? null,
        direction: "OUTBOUND",
        status: "SENT",
        body: (hoursRule.config.message as string) ?? "We're away — we'll reply during business hours.",
        senderUserId: me?.id ?? null,
        senderName: me?.displayName ?? null,
        mediaUrls: [],
        errorCode: null,
        errorMessage: null,
        scheduledAt: null,
        createdAt: new Date().toISOString(),
      };
      p.messages.push(reply);
      const conv = p.conversations.find((c) => c.id === convId);
      if (conv) conv.lastMessageAt = reply.createdAt;
      this.logAction("AFTER_HOURS_REPLY", `Auto-replied to ${name} outside business hours.`);
    }
  }

  private isAfterHours(hours: Record<string, { open: string; close: string } | null>): boolean {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const now = new Date();
    const today = hours[days[now.getDay()]];
    if (!today) return true;
    const minutes = now.getHours() * 60 + now.getMinutes();
    const toMin = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
    return minutes < toMin(today.open) || minutes >= toMin(today.close);
  }

  // ---------- contacts, lists & segments ----------

  private lists = new Map<string, ContactList[]>();
  private segments = new Map<string, Segment[]>();
  private sent = new Map<string, Message[]>();
  private scheduled = new Map<string, Message[]>();
  private templates = new Map<string, Array<{ id: string; workspaceId: string; title: string; body: string; folder: string | null }>>();

  private wsLists(): ContactList[] {
    const p = this.part();
    if (!this.lists.has(p.workspace.id)) this.lists.set(p.workspace.id, p.lists.map((l) => ({ ...l })));
    return this.lists.get(p.workspace.id)!;
  }

  private wsTemplates() {
    const p = this.part();
    if (!this.templates.has(p.workspace.id)) this.templates.set(p.workspace.id, p.templates.map((t) => ({ ...t })));
    return this.templates.get(p.workspace.id)!;
  }

  private messageIndex = (() => {
    const lastOutbound = new Map<string, number>();
    const lastInbound = new Map<string, number>();
    for (const p of seed.partitions) {
      for (const m of p.messages) {
        if (!m.to) continue;
        const t = new Date(m.createdAt).getTime();
        if (m.direction === "OUTBOUND") {
          lastOutbound.set(m.to, Math.max(lastOutbound.get(m.to) ?? 0, t));
        } else {
          lastInbound.set(m.to, Math.max(lastInbound.get(m.to) ?? 0, t));
        }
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
    const lists = this.wsLists();
    const p = this.part();
    await this.tick();
    return structuredClone(
      lists.map((l) => ({
        ...l,
        contactCount: p.contacts.filter((c) => c.listIds.includes(l.id)).length,
      })),
    );
  }

  async createList(name: string) {
    await this.tick();
    if (!name.trim()) throw new ApiError(400, "List name is required.");
    const p = this.part();
    const list = {
      id: `l-${Date.now()}`,
      workspaceId: p.workspace.id,
      name: name.trim(),
      contactCount: 0,
      createdAt: new Date().toISOString(),
    };
    this.wsLists().push(list);
    return structuredClone(list);
  }

  async listSegments() {
    const p = this.part();
    if (!this.segments.has(p.workspace.id)) this.segments.set(p.workspace.id, p.segments.map((s) => ({ ...s, filters: { ...s.filters } })));
    const segments = this.segments.get(p.workspace.id)!;
    await this.tick();
    return structuredClone(
      segments.map((s) => ({
        ...s,
        contactCount: p.contacts.filter((c) => this.matchesSegment(c, s.filters)).length,
      })),
    );
  }

  async saveSegment(name: string, filters: SegmentConditions) {
    await this.tick();
    if (!name.trim()) throw new ApiError(400, "Segment name is required.");
    const p = this.part();
    const segment: Segment = {
      id: `seg-${Date.now()}`,
      workspaceId: p.workspace.id,
      name: name.trim(),
      filters,
      createdAt: new Date().toISOString(),
    };
    this.segments.get(p.workspace.id)!.push(segment);
    return structuredClone(segment);
  }

  async deleteSegment(id: string) {
    await this.tick();
    const segments = this.segments.get(this.currentWorkspaceId) ?? [];
    const idx = segments.findIndex((s) => s.id === id);
    if (idx >= 0) segments.splice(idx, 1);
  }

  async countSegment(filters: SegmentConditions) {
    await this.tick();
    const p = this.part();
    return p.contacts.filter((c) => this.matchesSegment(c, filters)).length;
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
    const p = this.part();
    const contact = p.contacts.find((c) => c.id === id);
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
    const lists = this.wsLists();
    const list = lists.find((l) => l.id === listId);
    if (!list) throw new ApiError(404, "List not found.");
    const p = this.part();
    for (const id of contactIds) {
      const contact = p.contacts.find((c) => c.id === id);
      if (contact && !contact.listIds.includes(listId)) contact.listIds.push(listId);
    }
  }

  async importContacts(input: {
    listId?: string | null;
    rows: Array<{ name?: string; phone: string; custom?: Record<string, string> }>;
    onProgress?: (p: ImportProgress) => void;
  }): Promise<ImportSummary> {
    await this.tick();
    const p = this.part();
    const lists = this.wsLists();
    const list = input.listId ? lists.find((l) => l.id === input.listId) : null;
    const total = input.rows.length;
    const progress = { processed: 0, total, added: 0, duplicates: 0, invalid: 0, optedOut: 0 };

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
            // Same phone in another workspace is a different contact:
            // duplicates only count inside the current workspace.
            const existing = p.contacts.find((c) => c.phone === e164);
            if (existing?.optedOut) {
              progress.optedOut++;
            } else if (existing) {
              progress.duplicates++;
            } else {
              const [firstName, ...rest] = (row.name ?? "").split(" ");
              p.contacts.push({
                id: `c-imp-${Date.now()}-${i}`,
                workspaceId: p.workspace.id,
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

  // ---------- bulk messaging ----------

  private channelStore = new Map<string, Channel[]>();
  private autoActionStates = new Map<string, AutoActionRule[]>();
  private actionLogs = new Map<string, AutoActionLogEntry[]>();
  private globalBlocks: string[] = [];
  private newJobs = new Map<string, BulkJobRow[]>();
  private jobTimers = new Map<string, ReturnType<typeof setInterval>>();
  private bulkSeq = 1;

  private wsJobs(): BulkJobRow[] {
    const p = this.part();
    if (!this.newJobs.has(p.workspace.id)) this.newJobs.set(p.workspace.id, []);
    return this.newJobs.get(p.workspace.id)!;
  }

  private resolveSourceRecipients(input: {
    source:
      | { kind: "file"; rows: Array<{ name?: string; phone: string; custom?: Record<string, string> }> }
      | { kind: "list"; listId: string }
      | { kind: "segment"; segmentId: string };
  }): Array<{ phone: string | null; name?: string; contactId: string | null }> {
    const p = this.part();
    if (input.source.kind === "file") {
      return input.source.rows.map((r) => ({
        phone: lightNormalize(r.phone),
        name: r.name,
        contactId: null,
      }));
    }
    const src = input.source;
    let pool: Contact[] = [];
    if (src.kind === "list") {
      pool = p.contacts.filter((c) => c.listIds.includes(src.listId));
    } else if (src.kind === "segment") {
      const seg = (this.segments.get(p.workspace.id) ?? []).find((s) => s.id === src.segmentId);
      pool = seg ? p.contacts.filter((c) => this.matchesSegment(c, seg.filters)) : [];
    }
    return pool.map((c) => ({ phone: c.phone, name: `${c.firstName ?? ""} ${c.lastName ?? ""}`.trim(), contactId: c.id }));
  }

  async previewBulkJob(input: {
    source:
      | { kind: "file"; rows: Array<{ name?: string; phone: string; custom?: Record<string, string> }> }
      | { kind: "list"; listId: string }
      | { kind: "segment"; segmentId: string };
    duplicatesAllowed: boolean;
  }): Promise<BulkPreview> {
    await this.tick();
    const p = this.part();
    const raw = this.resolveSourceRecipients(input);
    const removed = { duplicates: 0, optedOut: 0, blocked: 0, invalid: 0 };
    const seen = new Set<string>();
    const recipients: Array<{ phone: string; name?: string; contactId: string | null }> = [];
    for (const r of raw) {
      if (!r.phone) {
        removed.invalid++;
        continue;
      }
      const contact = r.contactId ? p.contacts.find((c) => c.id === r.contactId) : p.contacts.find((c) => c.phone === r.phone);
      if (contact?.optedOut) {
        removed.optedOut++;
        continue;
      }
      if (contact?.blocked) {
        removed.blocked++;
        continue;
      }
      if (!input.duplicatesAllowed && seen.has(r.phone)) {
        removed.duplicates++;
        continue;
      }
      seen.add(r.phone);
      recipients.push({ phone: r.phone, name: r.name, contactId: contact?.id ?? null });
    }
    return { rowsIn: raw.length, removed, finalCount: recipients.length, recipients };
  }

  async createBulkJob(input: {
    name?: string;
    via: "NUMBER" | "BULK_SERVICE";
    body: string;
    mediaUrls?: string[];
    duplicatesAllowed: boolean;
    schedule: { at: string | null; dripCount: number | null; dripMinutes: number | null; windowStart: string | null; windowEnd: string | null; windowOff: boolean };
    recipients: Array<{ phone: string; name?: string }>;
  }) {
    await this.tick();
    const p = this.part();
    if (input.via === "BULK_SERVICE" && !p.workspace.bulkService) {
      throw new ApiError(400, "This workspace has no bulk Messaging Service connected.");
    }
    const jobs = this.wsJobs();
    const me = this.me();
    const jobId = `job-new-${this.bulkSeq++}-${Date.now()}`;
    const now = new Date().toISOString();
    const job: BulkJobRow = {
      id: jobId,
      workspaceId: p.workspace.id,
      name: input.name?.trim() || `Campaign ${new Date().toLocaleDateString()}`,
      via: input.via,
      body: input.body,
      status: input.schedule.at ? "SCHEDULED" : "RUNNING",
      createdById: me?.id ?? null,
      schedule: { ...input.schedule },
      removed: { duplicates: 0, optedOut: 0, blocked: 0, invalid: 0 },
      scheduledAt: input.schedule.at,
      startedAt: input.schedule.at ? null : now,
      finishedAt: null,
      counts: { total: 0, sent: 0, delivered: 0, failed: 0, skipped: 0 },
      recipients: [],
      createdAt: now,
    };

    for (const r of input.recipients) {
      const contact = p.contacts.find((c) => c.phone === r.phone);
      const rendered = contact
        ? resolveTemplate(input.body, {
            first_name: contact.firstName,
            customer_name: `${contact.firstName ?? ""} ${contact.lastName ?? ""}`.trim(),
            business_name: p.workspace.name,
          })
        : input.body;
      job.counts.total++;
      job.recipients.push({
        id: `br-${jobId}-${job.counts.total}`,
        workspaceId: p.workspace.id,
        jobId,
        contactId: contact?.id ?? null,
        phone: r.phone,
        renderedBody: rendered,
        status: "QUEUED",
        providerSid: null,
        errorCode: null,
        errorMessage: null,
        sentAt: null,
        deliveredAt: null,
        createdAt: now,
      });
    }
    jobs.unshift(job);
    if (job.status === "RUNNING") this.startSimulation(job);
    return structuredClone(job);
  }

  /** Compressed-time send simulation: batches advance every 400ms. */
  private startSimulation(job: BulkJobRow) {
    const existing = this.jobTimers.get(job.id);
    if (existing) return;
    // Compressed time: the whole run takes roughly 12 ticks (~8s) regardless
    // of size, so pause/resume/cancel are demonstrable.
    const batchSize = Math.max(5, Math.ceil(job.counts.total / 12));
    const timer = setInterval(() => {
      if (job.status !== "RUNNING") {
        clearInterval(timer);
        this.jobTimers.delete(job.id);
        if (job.status === "COMPLETED") job.finishedAt = new Date().toISOString();
        return;
      }
      const batch = job.recipients.filter((r) => r.status === "QUEUED").slice(0, batchSize);
      if (batch.length === 0) {
        job.status = "COMPLETED";
        clearInterval(timer);
        this.jobTimers.delete(job.id);
        job.finishedAt = new Date().toISOString();
        this.emit({ type: "status", conversationId: job.id });
        return;
      }
      for (const r of batch) {
        const roll = Math.random();
        if (roll > 0.985) {
          r.status = "FAILED";
          r.errorCode = "30007";
          r.errorMessage = "Filtered by carrier";
        } else if (roll > 0.965) {
          r.status = "UNDELIVERED";
          r.errorCode = "30003";
          r.errorMessage = "Phone unreachable";
        } else {
          r.status = "DELIVERED";
          r.deliveredAt = new Date().toISOString();
        }
        r.sentAt = new Date().toISOString();
        job.counts.sent++;
        if (r.status === "DELIVERED") job.counts.delivered++;
        else if (r.status === "FAILED") job.counts.failed++;
      }
      this.emit({ type: "status", conversationId: job.id });
    }, 700);
    this.jobTimers.set(job.id, timer);
  }

  async pauseBulkJob(id: string) {
    await this.tick(false);
    const job = this.wsJobs().find((j) => j.id === id);
    if (!job || job.status !== "RUNNING") throw new ApiError(400, "Only a running campaign can be paused.");
    job.status = "PAUSED";
  }

  async resumeBulkJob(id: string) {
    await this.tick(false);
    const job = this.wsJobs().find((j) => j.id === id);
    if (!job) throw new ApiError(404, "Campaign not found.");
    if (job.status === "PAUSED" || job.status === "SCHEDULED") {
      job.status = "RUNNING";
      if (!job.startedAt) job.startedAt = new Date().toISOString();
      this.startSimulation(job);
    }
  }

  async cancelBulkJob(id: string) {
    await this.tick(false);
    const job = this.wsJobs().find((j) => j.id === id);
    if (!job || (job.status !== "RUNNING" && job.status !== "PAUSED" && job.status !== "SCHEDULED")) {
      throw new ApiError(400, "Only queued or running campaigns can be cancelled.");
    }
    job.status = "CANCELLED";
    job.finishedAt = new Date().toISOString();
  }

  async sendBulkTest(input: { body: string; to: string; mediaUrls?: string[] }) {
    await this.tick();
    await this.composeSend({ to: input.to, body: input.body, mediaUrls: input.mediaUrls ?? [] });
  }

  // ---------- compose & templates ----------

  private sentFor(): Message[] {
    const p = this.part();
    if (!this.sent.has(p.workspace.id)) this.sent.set(p.workspace.id, []);
    return this.sent.get(p.workspace.id)!;
  }

  private scheduledFor(): Message[] {
    const p = this.part();
    if (!this.scheduled.has(p.workspace.id)) this.scheduled.set(p.workspace.id, []);
    return this.scheduled.get(p.workspace.id)!;
  }

  async lookupContact(phone: string) {
    await this.tick();
    const p = this.part();
    const e164 = lightNormalize(phone);
    if (!e164) return null;
    // Scoped to the current workspace on purpose: the same number in another
    // workspace is a different contact.
    const contact = p.contacts.find((c) => c.phone === e164);
    return contact ? structuredClone(contact) : null;
  }

  async composeSend(input: {
    to: string;
    name?: string;
    body: string;
    mediaUrls?: string[];
    scheduledAt?: string;
  }) {
    await this.tick();
    const p = this.part();
    // Light check for the mock (strict libphonenumber validation lands with the
    // real import in Part 2 — it rejects the fictional 555 seed numbers).
    const e164 = lightNormalize(input.to);
    if (!e164) throw new ApiError(400, "Enter a valid phone number (with country code).");

    const existing = p.contacts.find((c) => c.phone === e164);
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
        workspaceId: p.workspace.id,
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
      p.contacts.push(contact);
    }

    const me = this.me();
    const message: Message = {
      id: `m-cmp-${this.messageSeq++}`,
      workspaceId: p.workspace.id,
      conversationId: null,
      to: e164,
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
    this.pushMessage(p, message);

    if (input.scheduledAt) {
      this.scheduledFor().push(message);
    } else {
      this.sentFor().push(message);
      this.deliveryPipeline(message, p.workspace.id);
    }
    return structuredClone(message);
  }

  async listSent() {
    await this.tick();
    return structuredClone([...this.sentFor()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)));
  }

  async listScheduled() {
    await this.tick();
    return structuredClone(
      [...this.scheduledFor()].sort((a, b) => ((a.scheduledAt ?? "") < (b.scheduledAt ?? "") ? -1 : 1)),
    );
  }

  async cancelScheduled(id: string) {
    await this.tick();
    const p = this.part();
    this.scheduled.set(p.workspace.id, this.scheduledFor().filter((m) => m.id !== id));
    const idx = p.messages.findIndex((m) => m.id === id);
    if (idx >= 0) p.messages.splice(idx, 1);
  }

  async createTemplate(input: { title: string; body: string; folder?: string | null }) {
    await this.tick();
    if (!input.title.trim() || !input.body.trim()) {
      throw new ApiError(400, "Title and body are required.");
    }
    const p = this.part();
    const template = {
      id: `t-${Date.now()}`,
      workspaceId: p.workspace.id,
      title: input.title.trim(),
      body: input.body,
      folder: input.folder?.trim() || null,
    };
    this.wsTemplates().push(template);
    return structuredClone(template);
  }

  async updateTemplate(id: string, patch: { title?: string; body?: string; folder?: string | null }) {
    await this.tick();
    const template = this.wsTemplates().find((t) => t.id === id);
    if (!template) throw new ApiError(404, "Template not found.");
    if (patch.title !== undefined) template.title = patch.title.trim() || template.title;
    if (patch.body !== undefined) template.body = patch.body;
    if (patch.folder !== undefined) template.folder = patch.folder?.trim() || null;
    return structuredClone(template);
  }

  async deleteTemplate(id: string) {
    await this.tick();
    const templates = this.wsTemplates();
    const idx = templates.findIndex((t) => t.id === id);
    if (idx >= 0) templates.splice(idx, 1);
  }

  async listTemplates() {
    await this.tick();
    return structuredClone(this.wsTemplates());
  }

  // ---------- entities ----------

  async listConversations(params: ListConversationsParams = {}) {
    const p = this.part();
    let rows = p.conversations.filter((c) =>
      params.status ? c.status === params.status : c.status === "INBOX",
    );
    if (params.assignedToUserId) rows = rows.filter((c) => c.assignedToUserId === params.assignedToUserId);
    if (params.search) {
      const byId = new Map(p.contacts.map((c) => [c.id, c]));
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
    const p = this.part();
    const conversation = p.conversations.find((c) => c.id === id);
    if (!conversation) return null;
    const contact = p.contacts.find((c) => c.id === conversation.contactId)!;
    const messages = p.messages
      .filter((m) => m.conversationId === id)
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    return structuredClone({ conversation, contact, messages });
  }

  async listContacts(params: ListContactsParams = {}) {
    const p = this.part();
    let rows = p.contacts;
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
    const p = this.part();
    const contact = p.contacts.find((c) => c.id === id);
    if (!contact) return null;
    return structuredClone({
      contact,
      notes: p.notes.filter((n) => n.contactId === id),
      followUps: p.followUps.filter((f) => f.contactId === id),
    });
  }

  async listBulkJobs() {
    await this.tick();
    const p = this.part();
    const rows: BulkJob[] = [...this.wsJobs(), ...p.bulkJobs];
    return structuredClone(rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)));
  }

  async getBulkJob(id: string) {
    await this.tick();
    const seeded = this.wsJobs().find((j) => j.id === id);
    if (seeded) return structuredClone({ job: seeded, recipients: seeded.recipients });
    const p = this.part();
    const job = p.bulkJobs.find((j) => j.id === id);
    if (!job) return null;
    return structuredClone({ job, recipients: p.bulkRecipients.filter((r) => r.jobId === id) });
  }

  private wsAutoActions() {
    const p = this.part();
    if (!this.autoActionStates.has(p.workspace.id)) {
      this.autoActionStates.set(p.workspace.id, p.autoActions.map((a) => ({ ...a, config: structuredClone(a.config) })));
    }
    return this.autoActionStates.get(p.workspace.id)!;
  }

  private wsActionLog(): AutoActionLogEntry[] {
    const p = this.part();
    if (!this.actionLogs.has(p.workspace.id)) this.actionLogs.set(p.workspace.id, [...p.actionLog]);
    return this.actionLogs.get(p.workspace.id)!;
  }

  private logAction(type: AutoActionType, detail: string) {
    const log = this.wsActionLog();
    log.unshift({ id: `al-${Date.now()}-${log.length}`, workspaceId: this.currentWorkspaceId, type, at: new Date().toISOString(), detail });
    if (log.length > 50) log.length = 50;
    this.emit({ type: "log", conversationId: this.currentWorkspaceId });
  }

  async listAutoActions() {
    await this.tick();
    return structuredClone(this.wsAutoActions());
  }

  async updateAutoAction(type: AutoActionType, patch: { enabled?: boolean; config?: Record<string, unknown> }) {
    await this.tick();
    const rule = this.wsAutoActions().find((a) => a.type === type);
    if (!rule) throw new ApiError(404, "Rule not found.");
    if (patch.enabled !== undefined) rule.enabled = patch.enabled;
    if (patch.config) rule.config = { ...rule.config, ...patch.config };
    return structuredClone(rule);
  }

  async listAutoActionLog() {
    await this.tick();
    return structuredClone(this.wsActionLog());
  }

  async listFollowUps() {
    await this.tick();
    const p = this.part();
    return structuredClone(p.followUps.filter((f) => f.status === "PENDING"));
  }

  async markFollowUpDone(id: string) {
    await this.tick();
    const p = this.part();
    const f = p.followUps.find((x) => x.id === id);
    if (!f) throw new ApiError(404, "Follow-up not found.");
    f.status = "DONE";
    f.completedAt = new Date().toISOString();
  }

  async sendInternalChat(input: { body: string; mediaUrls?: string[] }) {
    await this.tick();
    const p = this.part();
    const me = this.me();
    const message: InternalChatMessage = {
      id: `ic-${Date.now()}`,
      workspaceId: p.workspace.id,
      authorId: me?.id ?? null,
      authorName: me?.displayName ?? null,
      body: input.body,
      mediaUrls: input.mediaUrls ?? [],
      createdAt: new Date().toISOString(),
    };
    p.internalChat.push(message);
    this.emit({ type: "chat", conversationId: p.workspace.id });

    // If a teammate is @mentioned, they answer shortly after (live demo).
    for (const member of this.memberships.filter((m) => m.workspaceId === p.workspace.id)) {
      const user = this.users.find((u) => u.id === member.userId);
      const firstName = user?.displayName.split(" ")[0];
      if (user && firstName && input.body.toLowerCase().includes(`@${firstName.toLowerCase()}`) && user.id !== me?.id) {
        setTimeout(() => {
          const reply: InternalChatMessage = {
            id: `ic-${Date.now()}-r`,
            workspaceId: p.workspace.id,
            authorId: user.id,
            authorName: user.displayName,
            body: ["On it — looking now.", "Thanks for the ping!", "Give me five minutes."][Date.now() % 3],
            mediaUrls: [],
            createdAt: new Date().toISOString(),
          };
          p.internalChat.push(reply);
          this.emit({ type: "chat", conversationId: p.workspace.id });
        }, 2500);
        break;
      }
    }
    return structuredClone(message);
  }

  async listInternalChat() {
    await this.tick();
    const p = this.part();
    return structuredClone([...p.internalChat].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1)));
  }

  async getAdminStats(rangeDays: number) {
    await this.tick();
    const p = this.part();
    return structuredClone(p.adminStats(rangeDays || 30));
  }
}


function matchSearch(haystack: string | null, needle: string): boolean {
  return (haystack ?? "").toLowerCase().includes(needle.toLowerCase());
}

/** E.164-shaped or "dialcode + digits"; null when clearly invalid. */
const GLOBAL_BLOCKS_KEY = "admin-global-blocks";

function lightNormalize(raw: string): string | null {
  const value = raw.trim();
  if (/^\+\d{8,15}$/.test(value)) return value;
  return null;
}
