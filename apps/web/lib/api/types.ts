import type {
  AdminStats,
  AutoActionRule,
  BulkJob,
  BulkJobRecipient,
  Channel,
  Contact,
  Conversation,
  ConversationStatus,
  FollowUp,
  InternalChatMessage,
  Invite,
  Membership,
  Message,
  Note,
  Paginated,
  Role,
  Template,
  User,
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
  channelId?: string;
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
  type: "incoming" | "status";
  conversationId: string;
  contactName?: string;
  body?: string;
}

/**
 * The one door between screens and data. Screens call this — never fetch().
 * The mock implementation (apps/web/mocks) returns seeded fake data with
 * delays and occasional errors; Part 2 swaps in the real API client.
 */
export interface ApiClient {
  /** The signed-in user, or null when signed out. */
  getMe(): Promise<User | null>;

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

  listChannels(): Promise<Channel[]>;

  // Compose (SPEC › Compose and templates).
  /** Find a contact by exact phone (E.164); null when unknown. */
  lookupContact(phone: string): Promise<Contact | null>;
  composeSend(input: {
    channelId: string;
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
