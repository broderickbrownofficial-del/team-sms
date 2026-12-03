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
  Membership,
  Message,
  Note,
  Paginated,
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

/**
 * The one door between screens and data. Screens call this — never fetch().
 * The mock implementation (apps/web/mocks) returns seeded fake data with
 * delays and occasional errors; Part 2 swaps in the real API client.
 */
export interface ApiClient {
  /** The signed-in user (mock: the Owner). Drives Admin visibility. */
  getMe(): Promise<User | null>;

  listConversations(params?: ListConversationsParams): Promise<Paginated<Conversation>>;
  getConversation(
    id: string,
  ): Promise<{ conversation: Conversation; contact: Contact; messages: Message[] } | null>;

  listContacts(params?: ListContactsParams): Promise<Paginated<Contact>>;
  getContact(
    id: string,
  ): Promise<{ contact: Contact; notes: Note[]; followUps: FollowUp[] } | null>;

  listChannels(): Promise<Channel[]>;
  listTemplates(): Promise<Template[]>;

  listBulkJobs(): Promise<BulkJob[]>;
  getBulkJob(id: string): Promise<{ job: BulkJob; recipients: BulkJobRecipient[] } | null>;

  listTeam(): Promise<Membership[]>;
  listAutoActions(): Promise<AutoActionRule[]>;
  listInternalChat(): Promise<InternalChatMessage[]>;

  getAdminStats(rangeDays: number): Promise<AdminStats>;
}
