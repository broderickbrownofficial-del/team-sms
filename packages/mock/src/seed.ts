import {
  type AdminStats,
  type AutoActionLogEntry,
  type AutoActionRule,
  type Channel,
  type ChannelProviderType,
  type Contact,
  type ContactList,
  type Conversation,
  type FollowUp,
  type InternalChatMessage,
  type Message,
  type Note,
  type RegistrationStatus,
  type Role,
  type Segment,
  type Template,
  type User,
  type Workspace,
  type WorkspaceProvider,
} from "@sms/shared";

/**
 * F8h: the seed starts EMPTY — no demo contacts, conversations, campaigns,
 * templates or extra workspaces. Everything the team sees is created in the
 * app (or the admin panel) and persists in the preview snapshot.
 */

export interface SeedData {
  users: User[];
  workspaces: Workspace[];
  /** Per-workspace data, everything scoped. */
  partitions: Partition[];
}

export interface Partition {
  workspace: Workspace;
  lists: ContactList[];
  contacts: Contact[];
  conversations: Conversation[];
  messages: Message[];
  notes: Note[];
  followUps: FollowUp[];
  templates: Template[];
  bulkJobs: import("@sms/shared").BulkJob[];
  bulkRecipients: import("@sms/shared").BulkJobRecipient[];
  segments: Segment[];
  internalChat: InternalChatMessage[];
  channels: Channel[];
  autoActions: AutoActionRule[];
  actionLog: AutoActionLogEntry[];
  adminStats: (rangeDays: number) => AdminStats;
}

function buildUsers(): User[] {
  const base: Array<{ id: string; email: string; displayName: string; role: Role }> = [
    { id: "u-mike", email: "mike@example.com", displayName: "Mike (Owner)", role: "OWNER" },
    { id: "u-sara", email: "sara@example.com", displayName: "Sara Ahmed", role: "ADMIN" },
    { id: "u-dan", email: "dan@example.com", displayName: "Dan Kowalski", role: "AGENT" },
    { id: "u-priya", email: "priya@example.com", displayName: "Priya Nair", role: "AGENT" },
    { id: "u-tom", email: "tom@example.com", displayName: "Tom Becker", role: "AGENT" },
  ];
  return base.map((b, i) => ({
    ...b,
    photoUrl: null,
    status: "ACTIVE" as const,
    // One login, one workspace — private by default (docs/SPEC.md › Workspaces).
    workspaceId: "ws-hq",
    signature: `— ${b.displayName.split(" ")[0]} · Team SMS`,
    lastSignInAt: null,
    createdAt: new Date(Date.now() - (90 - i) * 86_400_000).toISOString(),
  }));
}

export const WS_DEFS = [
  {
    id: "ws-hq",
    name: "Textla HQ",
    number: "+18776914284",
    provider: "TWILIO" as WorkspaceProvider,
    registrationStatus: "VERIFIED" as RegistrationStatus,
    bulkService: null,
  },
];

export function zeroStats(ws: Workspace): (rangeDays: number) => AdminStats {
  return (rangeDays: number) => ({
    range: { from: new Date(Date.now() - rangeDays * 86_400_000).toISOString(), to: new Date().toISOString(), days: rangeDays },
    totals: { sent: 0, delivered: 0, failed: 0, undelivered: 0, optOuts: 0, replies: 0 },
    perDay: [],
    failures: [],
    // Counts only — never customer phone numbers or message text.
    numbers: [
      {
        workspaceId: ws.id,
        name: ws.name,
        status: ws.status,
        registrationStatus: ws.registrationStatus,
        sent: 0,
        delivered: 0,
        failed: 0,
        undelivered: 0,
        optOuts: 0,
        lastActivityAt: null,
      },
    ],
    team: [],
    optOutsByWorkspace: [{ workspaceId: ws.id, name: ws.name, count: 0 }],
  });
}

function buildPartition(
  def: (typeof WS_DEFS)[number],
  users: User[],
): Partition {
  const ws: Workspace = {
    id: def.id,
    name: def.name,
    number: def.number,
    provider: def.provider,
    bulkService: def.bulkService,
    registrationStatus: def.registrationStatus,
    status: "ACTIVE",
  };

  const type: ChannelProviderType = def.provider === "TWILIO" ? "SMS_TWILIO" : def.provider === "TELNYX" ? "SMS_TELNYX" : "SMS_SIGNALHOUSE";
  const keyPrefix = type === "SMS_TWILIO" ? "twlo" : type === "SMS_TELNYX" ? "tlnx" : "sgh";
  const channels: Channel[] = [
    {
      id: "ch-w1-1",
      workspaceId: def.id,
      kind: "NUMBER",
      type,
      label: `SMS (${def.provider === "TWILIO" ? "Twilio" : def.provider === "TELNYX" ? "Telnyx" : "SignalHouse"})`,
      number: def.number,
      messagingServiceSid: null,
      channelKey: `${keyPrefix}_${def.number.replace("+", "")}`,
      accountSid: type === "SMS_TELNYX" ? null : "ACxxxxxxxx",
      authToken: "5be3xxxx4bff",
      senders: [],
      forwardingNumber: null,
      alphanumericSender: null,
      createdAt: new Date(Date.now() - 60 * 86_400_000).toISOString(),
    },
  ];

  const autoActions: AutoActionRule[] = [
    {
      type: "AFTER_HOURS_REPLY",
      label: "After-hours auto reply",
      enabled: false,
      config: {
        message: "Thanks for your message! We're away right now and will reply during business hours.",
        hours: {
          Mon: { open: "09:00", close: "17:00" },
          Tue: { open: "09:00", close: "17:00" },
          Wed: { open: "09:00", close: "17:00" },
          Thu: { open: "09:00", close: "17:00" },
          Fri: { open: "09:00", close: "17:00" },
          Sat: null,
          Sun: null,
        },
      },
    },
    { type: "AUTO_ARCHIVE_ON_OPTOUT", label: "Auto archive on opt-out", enabled: true, config: {} },
    { type: "BLOCK_ON_ERROR", label: "Block on permanent error", enabled: true, config: {} },
    { type: "BLOCK_ON_KEYWORD", label: "Block on keyword", enabled: false, config: { keywords: ["unsubscribe", "remove me"] } },
    { type: "MOVE_ON_REPLY", label: "Move contact on reply", enabled: false, config: { targetListId: null } },
  ];

  const actionLog: AutoActionLogEntry[] = [];

  return {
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
    channels,
    autoActions,
    actionLog,
    adminStats: zeroStats(ws),
  };
}

function buildSeed(): SeedData {
  const users = buildUsers();
  const workspaces: Workspace[] = [];
  const partitions = WS_DEFS.map((def) => {
    const p = buildPartition(def, users);
    workspaces.push(p.workspace);
    return p;
  });
  return { users, workspaces, partitions };
}

export const seed: SeedData = buildSeed();
