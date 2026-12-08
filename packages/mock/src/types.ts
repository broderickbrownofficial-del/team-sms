import type {
  AdminStats,
  AutoActionLogEntry,
  AutoActionRule,
  AutoActionType,
  BulkJob,
  BulkJobRecipient,
  Channel,
  ChannelProviderType,
  Contact,
  ContactList,
  Conversation,
  ConversationStatus,
  FollowUp,
  InternalChatMessage,
  ApiKeyInfo,
  AuditEntry,
  Invite,
  Membership,
  Message,
  Note,
  Paginated,
  Preferences,
  WebhookInfo,
  WorkspaceProvider,
  Role,
  Segment,
  SegmentConditions,
  Template,
  User,
  Workspace,
} from "@sms/shared";

/** Error shape every screen can rely on, mock and real alike. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface ListConversationsParams {
  status?: ConversationStatus;
  assignedToUserId?: string;
  search?: string;
}

export interface ListContactsParams {
  listId?: string;
  search?: string;
}

/** Dev-only: the mock "emails" the sign-in code to the screen. */
export interface SignInResult {
  codeHint: string;
}

/** Pushed by the mock's fake-live timer (later: Socket.IO). */
export interface IncomingEvent {
  type: "incoming" | "status" | "chat" | "log";
  conversationId: string;
  contactName?: string;
  body?: string;
}

/** Background import progress (SPEC: import runs in the background with a summary). */
export interface ImportProgress {
  processed: number;
  total: number;
  added: number;
  duplicates: number;
  invalid: number;
  optedOut: number;
}

export interface ImportSummary extends ImportProgress {
  finishedAt: string;
}

/** Review-step numbers for a bulk campaign (SPEC › review step). */
export interface BulkPreview {
  rowsIn: number;
  removed: { duplicates: number; optedOut: number; blocked: number; invalid: number };
  finalCount: number;
  recipients: Array<{ phone: string; name?: string; contactId: string | null }>;
}

/**
 * The one door between screens and data. Screens call this — never fetch().
 * The mock implementation (apps/web/mocks) returns seeded fake data with
 * delays and occasional errors; Part 2 swaps in the real API client.
 */
export interface ApiClient {
  /** The signed-in user, or null when signed out. */
  getMe(): Promise<User | null>;
  /** Synchronous session peek so screens can render the shell instantly
   *  (no fake delay) while getMe() reconciles in the background. */
  peekMe(): User | null;
  /** Synchronous peek of the remembered workspace (null when signed out). */
  peekWorkspaceId(): string | null;

  // Access (docs/SPEC.md): invite-only, email code on every sign-in.
  signIn(email: string, password: string): Promise<SignInResult>;
  signInWithGoogle(email: string): Promise<SignInResult>;
  verifySignInCode(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
  getInviteByToken(token: string): Promise<Pick<Invite, "email" | "role"> | null>;
  acceptInvite(token: string, input: { password: string }): Promise<void>;

  // Team (Settings › Team).
  listTeam(): Promise<Membership[]>;
  listInvites(): Promise<Invite[]>;
  inviteMember(email: string, role: Role): Promise<Invite>;
  resendInvite(id: string): Promise<void>;
  cancelInvite(id: string): Promise<void>;
  changeMemberRole(userId: string, role: Role): Promise<void>;
  setMemberDisabled(userId: string, disabled: boolean): Promise<void>;
  resetMemberPassword(userId: string): Promise<void>;
  signOutMemberEverywhere(userId: string): Promise<void>;

  /** Dev-only: pretend the current user has this role. */
  devSetRole(role: Role): Promise<void>;

  listConversations(params?: ListConversationsParams): Promise<Paginated<Conversation>>;
  getConversation(
    id: string,
  ): Promise<{ conversation: Conversation; contact: Contact; messages: Message[] } | null>;

  // Inbox actions.
  sendMessage(
    conversationId: string,
    input: { body: string; mediaUrls?: string[]; autoArchive?: boolean },
  ): Promise<Message>;
  retryMessage(messageId: string): Promise<void>;
  updateConversationStatus(id: string, status: ConversationStatus): Promise<void>;
  markConversationRead(id: string): Promise<void>;
  assignConversation(id: string, userId: string | null): Promise<void>;
  toggleContactBlock(contactId: string): Promise<void>;
  addNote(contactId: string, body: string): Promise<Note>;
  addFollowUp(contactId: string, input: { note: string; dueAt: string }): Promise<FollowUp>;
  /** Subscribe to fake-live updates; returns an unsubscribe function. */
  onIncoming(handler: (event: IncomingEvent) => void): () => void;

  listContacts(params?: ListContactsParams): Promise<Paginated<Contact>>;
  getContact(
    id: string,
  ): Promise<{ contact: Contact; notes: Note[]; followUps: FollowUp[] } | null>;

  // Settings (SPEC › Settings).
  getBusinessProfile(): Promise<{ businessName: string; timezone: string }>;
  updateBusinessProfile(input: { businessName: string; timezone: string }): Promise<void>;
  updateMyProfile(patch: { displayName?: string; photoUrl?: string | null; signature?: string | null }): Promise<User>;
  changePassword(input: { current: string; next: string }): Promise<void>;
  getPreferences(): Promise<Preferences>;
  updatePreferences(patch: Partial<Preferences>): Promise<Preferences>;
  listApiKeys(): Promise<ApiKeyInfo[]>;
  createApiKey(label: string): Promise<{ info: ApiKeyInfo; key: string }>;
  revokeApiKey(id: string): Promise<void>;
  listWebhooks(): Promise<WebhookInfo[]>;
  createWebhook(input: { url: string; events: string[] }): Promise<{ info: WebhookInfo; secret: string }>;
  setWebhookActive(id: string, active: boolean): Promise<void>;
  deleteWebhook(id: string): Promise<void>;
  listAuditLog(): Promise<AuditEntry[]>;
  requestWorkspaceDelete(confirmName: string): Promise<void>;

  // Admin app (F8) — Owner/Admin only; agents get 403.
  getAdminOverview(rangeDays: number, workspaceId: string | "all"): Promise<AdminStats>;
  listAdminMemberships(): Promise<Array<{
    user: { id: string; email: string; displayName: string; status: string };
    workspaceId: string;
    workspaceName: string;
    role: string;
    status: string;
    lastSignInAt: string | null;
  }>>;
  inviteAdminUser(email: string, role: Role, workspaceId: string): Promise<void>;
  setAdminUserDisabled(userId: string, disabled: boolean): Promise<void>;
  resetAdminPassword(userId: string): Promise<void>;
  signOutAdminEverywhere(userId: string): Promise<void>;
  createWorkspaceAdmin(name: string, provider: WorkspaceProvider, number: string): Promise<Workspace>;
  setWorkspaceBulkServiceAdmin(workspaceId: string, sid: string | null): Promise<void>;
  addMemberToWorkspace(workspaceId: string, email: string, role: Role): Promise<void>;
  removeMemberFromWorkspace(workspaceId: string, userId: string): Promise<void>;
  /** Counts only — the admin panel never receives customer phones or names. */
  listOptOuts(): Promise<Array<{ workspaceId: string; workspaceName: string; count: number }>>;
  listGlobalBlocks(): Promise<string[]>;
  addGlobalBlock(phone: string): Promise<void>;
  removeGlobalBlock(phone: string): Promise<void>;
  listAuditLogAdmin(workspaceId: string | "all", person: string | null, action: string | null): Promise<Array<AuditEntry & { workspaceName: string }>>;

  // Auto actions, follow-ups, internal chat (SPEC › respective sections).
  listAutoActions(): Promise<AutoActionRule[]>;
  updateAutoAction(
    type: AutoActionType,
    patch: { enabled?: boolean; config?: Record<string, unknown> },
  ): Promise<AutoActionRule>;
  listAutoActionLog(): Promise<AutoActionLogEntry[]>;
  listFollowUps(): Promise<FollowUp[]>;
  markFollowUpDone(id: string): Promise<void>;
  sendInternalChat(input: { body: string; mediaUrls?: string[] }): Promise<InternalChatMessage>;

  // Channels (SPEC › Channels): one number channel + optional bulk service.
  listChannels(): Promise<Channel[]>;
  getChannel(id: string): Promise<Channel>;
  listAvailableNumbers(input?: { type?: ChannelProviderType; accountSid?: string; authToken?: string; apiKey?: string }): Promise<string[]>;
  connectChannel(input: {
    type: ChannelProviderType;
    accountSid?: string;
    authToken?: string;
    number?: string;
    messagingServiceSid?: string;
    label?: string;
  }): Promise<Channel>;
  updateChannelDetails(id: string, patch: { label?: string; number?: string }): Promise<Channel>;
  updateChannelAuth(id: string, patch: { accountSid?: string; authToken?: string }): Promise<Channel>;
  setCallForwarding(id: string, number: string | null): Promise<void>;
  setAlphanumericSender(id: string, sender: string | null): Promise<void>;
  refreshServiceSenders(id: string): Promise<string[]>;
  deleteChannel(id: string, confirmNumber?: string): Promise<void>;

  // Workspaces (SPEC › Workspaces: one number per account).
  listWorkspaces(): Promise<Array<Workspace & { unreadCount: number; current?: boolean }>>;
  /** Admin panel: every workspace, COUNTS ONLY — the sending numbers and all
   *  customer data stay in the team app. */
  listWorkspacesAdmin(): Promise<Array<Omit<Workspace, "number">>>;
  /** Switch the active workspace; 403 when not a member. */
  setWorkspace(id: string): Promise<void>;

  // Contacts, lists & segments (SPEC › Contacts, lists and import).
  listLists(): Promise<ContactList[]>;
  createList(name: string): Promise<ContactList>;
  listSegments(): Promise<Segment[]>;
  saveSegment(name: string, filters: SegmentConditions): Promise<Segment>;
  deleteSegment(id: string): Promise<void>;
  /** How many contacts currently match a saved filter. */
  countSegment(filters: SegmentConditions): Promise<number>;
  updateContact(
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
  ): Promise<Contact>;
  addContactsToList(listId: string, contactIds: string[]): Promise<void>;
  importContacts(input: {
    listId?: string | null;
    rows: Array<{ name?: string; phone: string; custom?: Record<string, string> }>;
    onProgress?: (p: ImportProgress) => void;
  }): Promise<ImportSummary>;

  // Bulk messaging (SPEC › Bulk messaging).
  /** Dry-run: resolve the recipient source and count what gets removed. */
  previewBulkJob(input: {
    source:
      | { kind: "file"; rows: Array<{ name?: string; phone: string; custom?: Record<string, string> }> }
      | { kind: "list"; listId: string }
      | { kind: "segment"; segmentId: string };
    duplicatesAllowed: boolean;
  }): Promise<BulkPreview>;
  createBulkJob(input: {
    name?: string;
    via: "NUMBER" | "BULK_SERVICE";
    body: string;
    mediaUrls?: string[];
    duplicatesAllowed: boolean;
    schedule: {
      at: string | null;
      dripCount: number | null;
      dripMinutes: number | null;
      windowStart: string | null;
      windowEnd: string | null;
      windowOff: boolean;
    };
    recipients: Array<{ phone: string; name?: string }>;
  }): Promise<BulkJob>;
  pauseBulkJob(id: string): Promise<void>;
  resumeBulkJob(id: string): Promise<void>;
  cancelBulkJob(id: string): Promise<void>;
  sendBulkTest(input: { body: string; mediaUrls?: string[]; to: string }): Promise<void>;

  // Compose (SPEC › Compose and templates).
  /** Find a contact by exact phone (E.164); null when unknown. */
  lookupContact(phone: string): Promise<Contact | null>;
  composeSend(input: {
    to: string;
    name?: string;
    body: string;
    mediaUrls?: string[];
    scheduledAt?: string;
  }): Promise<Message>;
  listSent(): Promise<Message[]>;
  listScheduled(): Promise<Message[]>;
  cancelScheduled(id: string): Promise<void>;

  listTemplates(): Promise<Template[]>;
  createTemplate(input: { title: string; body: string; folder?: string | null }): Promise<Template>;
  updateTemplate(id: string, patch: { title?: string; body?: string; folder?: string | null }): Promise<Template>;
  deleteTemplate(id: string): Promise<void>;

  listBulkJobs(): Promise<BulkJob[]>;
  getBulkJob(id: string): Promise<{ job: BulkJob; recipients: BulkJobRecipient[] } | null>;

  listAutoActions(): Promise<AutoActionRule[]>;
  listInternalChat(): Promise<InternalChatMessage[]>;

  getAdminStats(rangeDays: number): Promise<AdminStats>;
}
