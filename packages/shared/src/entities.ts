import type { ChannelType } from "./provider";
import type { Role } from "./roles";

// Every entity and API payload shape lives here, so screens and (in Part 2)
// the API share one contract. Timestamps are ISO strings.

export interface Paginated<T> {
  items: T[];
  total: number;
}

// ---------- Settings ----------

export interface Preferences {
  sendOnEnter: boolean;
  autoArchiveAfterReply: boolean;
  returnArchivedToInbox: boolean;
  autoTranslate: boolean;
  contactPanelDefaultTab: "Profile" | "Notes" | "Follow-ups";
  openFollowUpFormByDefault: boolean;
  defaultFollowUpTags: string[];
  // Notifications (SPEC › Settings › Notifications)
  browserPushOnNewMessage: boolean;
  dailyPerformanceEmail: boolean;
  bulkJobEmails: boolean;
}

/** Only the prefix is ever listed again — the full key is shown once at creation. */
export interface ApiKeyInfo {
  id: string;
  label: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface WebhookInfo {
  id: string;
  url: string;
  events: string[];
  active: boolean;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  workspaceId: string;
  action: string;
  detail: string;
  /** Who did it (display name), null for system entries. */
  person: string | null;
  at: string;
}

// ---------- Workspaces ----------

export type WorkspaceProvider = "TWILIO" | "TELNYX" | "SIGNALHOUSE";

/**
 * One workspace = one business account with exactly one sending number.
 * The optional bulk Messaging Service is used only by Bulk messaging.
 */
export interface Workspace {
  id: string;
  name: string;
  /** E.164 sending number, e.g. "+18776914284". */
  number: string;
  provider: WorkspaceProvider;
  /** Twilio Messaging Service SID, bulk messaging only. */
  bulkService?: string | null;
  registrationStatus: RegistrationStatus;
  status: "ACTIVE" | "PAUSED";
  /** Set when listing for the switcher. */
  unreadCount?: number;
}

// ---------- Team & access ----------

export type UserStatus = "ACTIVE" | "DISABLED";

export interface User {
  id: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  role: Role;
  status: UserStatus;
  /** The ONE workspace this login belongs to. Nobody — not even the Owner or
   *  an Admin — can read another workspace's inbox, contacts or campaigns. */
  workspaceId: string | null;
  /** Auto-added to composed and replied messages (Settings › My profile). */
  signature: string | null;
  lastSignInAt: string | null;
  createdAt: string;
}

export type MembershipStatus = "ACTIVE" | "INVITED" | "DISABLED";

/** Role in ONE workspace; the (global) Owner sees all workspaces. */
export interface Membership {
  id: string;
  workspaceId: string;
  user: Pick<User, "id" | "email" | "displayName" | "photoUrl">;
  role: Role;
  status: MembershipStatus;
  lastSignInAt: string | null;
}

export type InviteStatus = "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";

export interface Invite {
  id: string;
  email: string;
  role: Role;
  status: InviteStatus;
  /** The ONE workspace the invited login will belong to. */
  workspaceId: string | null;
  invitedByUserId: string | null;
  invitedAt: string;
  expiresAt: string;
  acceptedAt: string | null;
}

// ---------- Channels ----------
// (Superseded by Workspaces — one number per workspace. Kept for the
// provider-adapter layer in apps/api; the app UI no longer uses channels.)

export type RegistrationStatus = "UNKNOWN" | "PENDING" | "VERIFIED" | "REJECTED";

// ---------- Contacts ----------

export type ConsentSource = "IMPORT" | "INBOUND_TEXT" | "WEB_FORM" | "MANUAL" | "API" | null;

export interface Contact {
  id: string;
  workspaceId: string;
  /** E.164, e.g. +15555550100 */
  phone: string;
  firstName: string | null;
  lastName: string | null;
  customFields: Record<string, string>;
  tags: string[];
  /** Our choice; reversible. */
  blocked: boolean;
  blockedAt: string | null;
  /** Replied STOP; can never be messaged in bulk. */
  optedOut: boolean;
  optedOutAt: string | null;
  optOutKeyword: string | null;
  consentSource: ConsentSource;
  consentAt: string | null;
  listIds: string[];
  createdAt: string;
}

export interface ContactList {
  id: string;
  workspaceId: string;
  name: string;
  contactCount: number;
  createdAt: string;
}

/** Saved filter — segments are queries, not static lists. */
export interface SegmentConditions {
  listId?: string | null;
  tag?: string | null;
  customFieldKey?: string | null;
  customFieldValue?: string | null;
  notMessagedInDays?: number | null;
  replied?: "EVER" | "NEVER" | null;
}

export interface Segment {
  id: string;
  workspaceId: string;
  name: string;
  filters: SegmentConditions;
  /** Set when listing: how many contacts match right now. */
  contactCount?: number;
  createdAt: string;
}

// ---------- Channels (one number channel per workspace + optional bulk service) ----------

export type ChannelProviderType =
  | "SMS_TWILIO"
  | "SMS_TELNYX"
  | "SMS_SIGNALHOUSE"
  | "SMS_TWILIO_MESSAGING_SERVICE";

export interface Channel {
  id: string;
  workspaceId: string;
  kind: "NUMBER" | "BULK_SERVICE";
  type: ChannelProviderType;
  label: string;
  /** E.164 number; null on the bulk service channel. */
  number: string | null;
  messagingServiceSid: string | null;
  /** Read-only, used when calling our API, e.g. twlo_18887821117. */
  channelKey: string;
  /** 10DLC / toll-free verification state. */
  registrationStatus?: string;
  status?: "ACTIVE" | "PAUSED";
  /** Mock placeholders: ACxxxxxxxx / MGxxxxxxxx — real values encrypted in Part 2. */
  accountSid: string | null;
  authToken: string | null;
  /** Numbers that send through a Messaging Service. */
  senders: string[];
  forwardingNumber: string | null;
  alphanumericSender: string | null;
  createdAt: string;
}

// ---------- Conversations ----------

export type ConversationStatus = "INBOX" | "ARCHIVED" | "TRASH";

export interface Conversation {
  id: string;
  workspaceId: string;
  contactId: string;
  status: ConversationStatus;
  assignedToUserId: string | null;
  unreadCount: number;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  /** Set by listConversations so rows can show a delivered tick. */
  lastMessageDirection?: MessageDirection | null;
  lastMessageStatus?: MessageStatus | null;
  archivedAt: string | null;
  trashedAt: string | null;
  createdAt: string;
}

export type MessageDirection = "INBOUND" | "OUTBOUND";

export type MessageStatus =
  | "QUEUED"
  | "SENT"
  | "DELIVERED"
  | "UNDELIVERED"
  | "FAILED"
  | "RECEIVED";

export interface Message {
  id: string;
  workspaceId: string;
  /** Null for composed/bulk messages that were never tied to a thread. */
  conversationId: string | null;
  /** Recipient phone (E.164) for composed and bulk messages. */
  to: string | null;
  direction: MessageDirection;
  status: MessageStatus;
  body: string;
  senderUserId: string | null;
  senderName: string | null;
  mediaUrls: string[];
  errorCode: string | null;
  errorMessage: string | null;
  /** Set while a message waits for its scheduled time; cancellable. */
  scheduledAt: string | null;
  createdAt: string;
}

// ---------- Contact panel ----------

export interface Note {
  id: string;
  workspaceId: string;
  contactId: string;
  authorId: string | null;
  authorName: string | null;
  body: string;
  createdAt: string;
}

export type FollowUpStatus = "PENDING" | "DONE";

export interface FollowUp {
  id: string;
  workspaceId: string;
  contactId: string;
  conversationId: string | null;
  ownerId: string;
  dueAt: string;
  note: string;
  tags: string[];
  status: FollowUpStatus;
  completedAt: string | null;
  createdAt: string;
}

// ---------- Templates ----------

export interface Template {
  id: string;
  workspaceId: string;
  title: string;
  body: string;
  folder: string | null;
}

// ---------- Bulk messaging ----------

export type BulkJobStatus =
  | "DRAFT"
  | "SCHEDULED"
  | "RUNNING"
  | "PAUSED"
  | "COMPLETED"
  | "CANCELLED"
  | "FAILED";

export interface BulkJobCounts {
  total: number;
  sent: number;
  delivered: number;
  failed: number;
  skipped: number;
}

export interface BulkJobSchedule {
  /** ISO time when null → send now. */
  at: string | null;
  /** Optional drip: N messages every X minutes. */
  dripCount: number | null;
  dripMinutes: number | null;
  /** Delivery window in the contact's local time; 9 am–7 pm by default. */
  windowStart: string | null;
  windowEnd: string | null;
  windowOff: boolean;
}

export interface BulkJobRemoved {
  duplicates: number;
  optedOut: number;
  blocked: number;
  invalid: number;
}

export interface BulkJob {
  id: string;
  workspaceId: string;
  name: string;
  /** Where the send goes out from. */
  via: "NUMBER" | "BULK_SERVICE";
  body: string;
  status: BulkJobStatus;
  /** Who started it — bulk sends attribute to this person in the admin team table. */
  createdById: string | null;
  schedule: BulkJobSchedule;
  removed: BulkJobRemoved;
  scheduledAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  counts: BulkJobCounts;
  createdAt: string;
}

export type BulkRecipientStatus =
  | "QUEUED"
  | "SENT"
  | "DELIVERED"
  | "UNDELIVERED"
  | "FAILED"
  | "SKIPPED";

export interface BulkJobRecipient {
  id: string;
  workspaceId: string;
  jobId: string;
  contactId: string | null;
  phone: string;
  status: BulkRecipientStatus;
  sentAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
}

// ---------- Automation ----------

export type AutoActionType =
  | "AFTER_HOURS_REPLY"
  | "AUTO_ARCHIVE_ON_OPTOUT"
  | "BLOCK_ON_ERROR"
  | "BLOCK_ON_KEYWORD"
  | "MOVE_ON_REPLY"
  | "FALLBACK_CHANNEL"
  | "RECURRING_MESSAGING";

export interface AutoActionRule {
  type: AutoActionType;
  label: string;
  enabled: boolean;
  config: Record<string, unknown>;
}

/** One row of a rule's "last fired" log. */
export interface AutoActionLogEntry {
  id: string;
  workspaceId: string;
  type: AutoActionType;
  at: string;
  detail: string;
}

// ---------- Internal chat ----------

export interface InternalChatMessage {
  id: string;
  workspaceId: string;
  authorId: string | null;
  authorName: string | null;
  body: string;
  mediaUrls: string[];
  createdAt: string;
}

// ---------- Admin dashboard ----------

export interface AdminStats {
  range: { from: string; to: string; days: number };
  totals: {
    sent: number;
    delivered: number;
    failed: number;
    undelivered: number;
    optOuts: number;
    replies: number;
  };
  perDay: Array<{ date: string; sent: number; delivered: number; undelivered: number; failed: number }>;
  failures: Array<{ code: string; name: string; count: number }>;
  numbers: Array<{
    workspaceId: string;
    name: string;
    status: "ACTIVE" | "PAUSED";
    registrationStatus: RegistrationStatus;
    sent: number;
    delivered: number;
    failed: number;
    undelivered: number;
    optOuts: number;
    lastActivityAt: string | null;
  }>;
  team: Array<{
    userId: string;
    displayName: string;
    role: Role;
    status: MembershipStatus;
    sent: number;
    delivered: number;
    failed: number;
    optOuts: number;
    repliesHandled: number;
    lastSignInAt: string | null;
  }>;
  /** Opt-out COUNTS per workspace — never the contacts themselves. */
  optOutsByWorkspace: Array<{
    workspaceId: string;
    name: string;
    count: number;
  }>;
}
