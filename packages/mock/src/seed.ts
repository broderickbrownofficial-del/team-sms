import {
  type AdminStats,
  type AutoActionLogEntry,
  type AutoActionRule,
  type BulkJob,
  type Channel,
  type ChannelProviderType,
  type BulkJobRecipient,
  type BulkRecipientStatus,
  type Contact,
  type ContactList,
  type Conversation,
  type ConversationStatus,
  type FollowUp,
  type InternalChatMessage,
  type Message,
  type MessageStatus,
  type Note,
  type RegistrationStatus,
  type Role,
  type Segment,
  type Template,
  type User,
  type Workspace,
  type WorkspaceProvider,
} from "@sms/shared";
import { minutesAgo, mulberry32, pick } from "./util";

const FIRST = ["Ava", "Liam", "Noah", "Emma", "Olivia", "Ethan", "Mia", "Lucas", "Sofia", "Mason", "Isla", "Leo", "Chloe", "Henry", "Grace", "Owen", "Ruby", "Jack", "Nora", "Eli"];
const LAST = ["Carter", "Nguyen", "Patel", "Gomez", "Brooks", "Reed", "Foster", "Kaur", "Silva", "Barnes", "Cohen", "Ellis", "Hayes", "Ingram", "Diaz", "Monroe", "Vance", "Whitaker", "Yates", "Klein"];
const TAGS = ["dump truck", "hot lead", "vip", "repeat customer", "new"];
const INBOUND = ["Hi, I saw your ad — what are your rates?", "Can you quote me for Friday?", "Is this still available?", "Thanks, that works for me.", "What area do you cover?", "Please send more info.", "Calling you back later today.", "STOP"];
const OUTBOUND = ["Hi! Yes, we have availability this week.", "Quote attached — let us know if anything looks off.", "Thanks for reaching out! We cover the whole metro area.", "You're all set for Friday 9am. Reply here if anything changes.", "Anything else we can help with today?"];
const ERRORS: Array<{ code: string; message: string }> = [
  { code: "30003", message: "Phone unreachable" },
  { code: "30005", message: "Unknown destination carrier" },
  { code: "30006", message: "Landline or blocked number" },
  { code: "30007", message: "Filtered by carrier" },
];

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
  bulkJobs: BulkJob[];
  bulkRecipients: BulkJobRecipient[];
  segments: Segment[];
  internalChat: InternalChatMessage[];
  channels: Channel[];
  autoActions: AutoActionRule[];
  actionLog: AutoActionLogEntry[];
  adminStats: (rangeDays: number) => AdminStats;
}

function buildUsers(): User[] {
  const base = [
    { id: "u-mike", email: "mike@example.com", displayName: "Mike (Owner)", role: "OWNER" as Role },
    { id: "u-sara", email: "sara@example.com", displayName: "Sara Ahmed", role: "ADMIN" as Role },
    { id: "u-dan", email: "dan@example.com", displayName: "Dan Kowalski", role: "AGENT" as Role },
    { id: "u-priya", email: "priya@example.com", displayName: "Priya Nair", role: "AGENT" as Role },
    { id: "u-tom", email: "tom@example.com", displayName: "Tom Becker", role: "AGENT" as Role },
  ];
  return base.map((b, i) => ({
    ...b,
    photoUrl: null,
    status: "ACTIVE" as const,
    // Global role on the user; per-workspace roles live in memberships.
    signature: `— ${b.displayName.split(" ")[0]} · Team SMS`,
    lastSignInAt: minutesAgo(mulberry32(7 + i), 60 * (i + 1)).toISOString(),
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
    contacts: 300,
    conversations: 40,
    listNames: ["20 oct", "1 Dec", "Dump truck leads"],
    templates: 5,
    campaigns: 3,
    notes: 25,
    followUps: 8,
    chatLines: 10,
  },
  {
    id: "ws-sales",
    name: "Sales Line",
    number: "+18556204567",
    provider: "TWILIO" as WorkspaceProvider,
    registrationStatus: "PENDING" as RegistrationStatus,
    bulkService: "MG0a1b2c3d4e5f6a7b",
    contacts: 60,
    conversations: 8,
    listNames: ["Q4 pipeline"],
    templates: 2,
    campaigns: 1,
    notes: 5,
    followUps: 3,
    chatLines: 4,
  },
  {
    id: "ws-support",
    name: "Support Line",
    number: "+18443219090",
    provider: "TELNYX" as WorkspaceProvider,
    registrationStatus: "VERIFIED" as RegistrationStatus,
    bulkService: null,
    contacts: 30,
    conversations: 5,
    listNames: ["Support VIP"],
    templates: 1,
    campaigns: 0,
    notes: 3,
    followUps: 2,
    chatLines: 3,
  },
];

const TEMPLATE_BODIES = [
  { title: "Appointment reminder", body: "Hi {{CUSTOMER_NAME}}, this is {{BUSINESS_NAME}}. Reminder of your appointment on [date] at [time]. Reply HELP for help or STOP to opt out.", folder: "Support" },
  { title: "Promo blast", body: "{{CUSTOMER_NAME}}, our biggest sale of the year is on — 20% off everything this week only. — {{BUSINESS_NAME}}", folder: "Marketing" },
  { title: "New service launch", body: "{{CUSTOMER_NAME}}, we just launched [service name] in your area. Want details? Reply YES or call {{BUSINESS_NAME}}.", folder: "Marketing" },
  { title: "Follow-up nudge", body: "Hi {{CUSTOMER_NAME}}, following up on the quote for the job at [Address]. Any questions? — {{BUSINESS_NAME}}", folder: "Sales" },
  { title: "Reorder reminder", body: "{{CUSTOMER_NAME}}, you're likely due for a refill. Reply REFILL and we'll sort it out. — {{BUSINESS_NAME}}", folder: "Support" },
];

const CAMPAIGN_DEFS = [
  { name: "October promo", size: 2000, daysAgo: 20 },
  { name: "Black Friday blast", size: 850, daysAgo: 10 },
  { name: "Dump truck re-engagement", size: 1500, daysAgo: 3 },
];

function buildPartition(
  def: (typeof WS_DEFS)[number],
  wIdx: number,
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
  const w = `w${wIdx}`;
  const rng = mulberry32(100 + wIdx);

  // Contacts
  const contacts: Contact[] = [];
  for (let i = 0; i < def.contacts; i++) {
    const optedOut = i % 15 === 0;
    const blocked = i % 37 === 0;
    const listIds: string[] = [];
    if (def.listNames[0] && i < def.contacts * 0.4) listIds.push(`l-${w}-1`);
    if (def.listNames[1] && i >= def.contacts * 0.66) listIds.push(`l-${w}-2`);
    if (def.listNames[2] && i % 3 === 0) listIds.push(`l-${w}-3`);
    contacts.push({
      id: `c-${w}-${String(i + 1).padStart(4, "0")}`,
      workspaceId: def.id,
      phone: `+1555${555 + wIdx}${String(100 + i).padStart(4, "0")}`,
      firstName: FIRST[i % FIRST.length],
      lastName: LAST[(i * 7) % LAST.length],
      customFields: { state: pick(rng, ["FL", "TX", "GA", "OH"]) },
      tags: i % 4 === 0 ? [TAGS[0]] : i % 5 === 0 ? [TAGS[1]] : [],
      blocked,
      blockedAt: blocked ? minutesAgo(rng, 60 * 24 * 5).toISOString() : null,
      optedOut,
      optedOutAt: optedOut ? minutesAgo(rng, 60 * 24 * (1 + (i % 40))).toISOString() : null,
      optOutKeyword: optedOut ? (i % 30 === 0 ? "UNSUBSCRIBE" : "STOP") : null,
      consentSource: i % 6 === 0 ? "WEB_FORM" : "IMPORT",
      consentAt: new Date(Date.now() - (60 - (i % 50)) * 86_400_000).toISOString(),
      listIds,
      createdAt: new Date(Date.now() - (60 - (i % 50)) * 86_400_000).toISOString(),
    });
  }

  // Lists
  const lists: ContactList[] = def.listNames.map((name, i) => ({
    id: `l-${w}-${i + 1}`,
    workspaceId: def.id,
    name,
    contactCount: contacts.filter((c) => c.listIds.includes(`l-${w}-${i + 1}`)).length,
    createdAt: new Date(Date.now() - (40 - i * 5) * 86_400_000).toISOString(),
  }));

  // Conversations + messages
  const conversations: Conversation[] = [];
  const messages: Message[] = [];
  const statuses: ConversationStatus[] = [
    ...Array(Math.max(1, Math.round(def.conversations * 0.7))).fill("INBOX"),
    ...Array(Math.max(1, Math.round(def.conversations * 0.2))).fill("ARCHIVED"),
    ...Array(Math.max(1, Math.round(def.conversations * 0.1))).fill("TRASH"),
  ] as ConversationStatus[];

  for (let i = 0; i < def.conversations; i++) {
    const contact = contacts[(i * 7 + 3) % contacts.length];
    const convId = `conv-${w}-${String(i + 1).padStart(3, "0")}`;
    const assigned = i % 3 === 0 ? users[1 + (i % 4)].id : i % 3 === 1 ? users[2].id : null;
    const n = 3 + Math.floor(rng() * 5);
    let lastAt: Date | null = null;
    let lastPreview: string | null = null;

    for (let m = 0; m < n; m++) {
      const inbound = m % 2 === 1;
      const created = minutesAgo(rng, 60 * 24 * Math.max(1, 14 - i / 3) * (1 - m / n) + 30);
      let status: MessageStatus = inbound ? "RECEIVED" : "DELIVERED";
      let errorCode: string | null = null;
      let errorMessage: string | null = null;
      if (!inbound) {
        const r = rng();
        if (r > 0.97) status = "FAILED";
        else if (r > 0.94) status = "UNDELIVERED";
        else if (r > 0.88) status = "SENT";
        if (status === "FAILED" || status === "UNDELIVERED") {
          const err = pick(rng, ERRORS);
          errorCode = err.code;
          errorMessage = err.message;
        }
      }
      const body = inbound ? pick(rng, INBOUND) : pick(rng, OUTBOUND);
      const sender = inbound ? null : users[1 + (i % 4)];
      messages.push({
        id: `m-${w}-${i + 1}-${m + 1}`,
        workspaceId: def.id,
        conversationId: convId,
        to: contact.phone,
        direction: inbound ? "INBOUND" : "OUTBOUND",
        status,
        body,
        senderUserId: sender?.id ?? null,
        senderName: sender?.displayName ?? null,
        mediaUrls: [],
        errorCode,
        errorMessage,
        scheduledAt: null,
        createdAt: created.toISOString(),
      });
      if (!lastAt || created > lastAt) {
        lastAt = created;
        lastPreview = body;
      }
    }

    conversations.push({
      id: convId,
      workspaceId: def.id,
      contactId: contact.id,
      status: statuses[i % statuses.length],
      assignedToUserId: assigned,
      unreadCount: i % 5 === 0 ? 1 + Math.floor(rng() * 2) : 0,
      lastMessageAt: lastAt?.toISOString() ?? null,
      lastMessagePreview: lastPreview,
      archivedAt: statuses[i % statuses.length] === "ARCHIVED" ? minutesAgo(rng, 60 * 24).toISOString() : null,
      trashedAt: statuses[i % statuses.length] === "TRASH" ? minutesAgo(rng, 60 * 24).toISOString() : null,
      createdAt: minutesAgo(rng, 60 * 24 * Math.max(2, 15 - i / 3)).toISOString(),
    });
  }

  // Notes + follow-ups
  const notes: Note[] = [];
  for (let i = 0; i < def.notes; i++) {
    const contact = contacts[(i * 13) % contacts.length];
    notes.push({
      id: `n-${w}-${i + 1}`,
      workspaceId: def.id,
      contactId: contact.id,
      authorId: users[1 + (i % 4)].id,
      authorName: users[1 + (i % 4)].displayName,
      body: pick(rng, ["Prefers texts to calls.", "Quote sent, waiting on reply.", "VIP — owner handles these.", "Asked to skip promos."]),
      createdAt: minutesAgo(rng, 60 * 24 * (i + 1)).toISOString(),
    });
  }

  const followUps: FollowUp[] = [];
  for (let i = 0; i < def.followUps; i++) {
    const contact = contacts[(i * 23 + 5) % contacts.length];
    followUps.push({
      id: `f-${w}-${i + 1}`,
      workspaceId: def.id,
      contactId: contact.id,
      conversationId: i < def.followUps / 2 ? conversations[i % conversations.length].id : null,
      ownerId: users[2 + (i % 3)].id,
      dueAt: new Date(Date.now() + (i - 2) * 86_400_000).toISOString(),
      note: pick(rng, ["Call back about the quote", "Check if the crew arrived", "Send the catalog", "Confirm Friday slot"]),
      tags: i % 2 === 0 ? ["call back"] : ["quote"],
      status: "PENDING",
      completedAt: null,
      createdAt: minutesAgo(rng, 60 * 24 * (i + 2)).toISOString(),
    });
  }

  // Templates
  const templates: Template[] = TEMPLATE_BODIES.slice(0, def.templates).map((t, i) => ({
    id: `t-${w}-${i + 1}`,
    workspaceId: def.id,
    title: t.title,
    body: t.body,
    folder: t.folder,
  }));

  // Bulk campaigns
  const bulkJobs: BulkJob[] = [];
  const bulkRecipients: BulkJobRecipient[] = [];
  for (let j = 0; j < def.campaigns; j++) {
    const cdef = CAMPAIGN_DEFS[j % CAMPAIGN_DEFS.length];
    const size = Math.round(cdef.size / (wIdx + 1));
    const jobId = `job-${w}-${j + 1}`;
    const startedAt = new Date(Date.now() - cdef.daysAgo * 86_400_000);
    const job: BulkJob = {
      id: jobId,
      workspaceId: def.id,
      name: cdef.name,
      via: "BULK_SERVICE",
      createdById: "u-mike",
      body: j === 2 ? "{{first_name}}, need a dump truck rental this month? Reply QUOTE for a same-day price." : "Sale this week only — 20% off. Reply STOP to opt out.",
      status: "COMPLETED",
      schedule: { at: null, dripCount: null, dripMinutes: null, windowStart: "09:00", windowEnd: "19:00", windowOff: false },
      removed: { duplicates: 12, optedOut: 34, blocked: 2, invalid: 5 },
      scheduledAt: null,
      startedAt: startedAt.toISOString(),
      finishedAt: new Date(startedAt.getTime() + size * 700).toISOString(),
      counts: { total: 0, sent: 0, delivered: 0, failed: 0, skipped: 0 },
      createdAt: startedAt.toISOString(),
    };
    for (let i = 0; i < size; i++) {
      const contact = contacts[(i * 11 + j * 53) % contacts.length];
      let status: BulkRecipientStatus = "DELIVERED";
      const r = rng();
      if (r > 0.995) status = "FAILED";
      else if (r > 0.975) status = "UNDELIVERED";
      else if (r > 0.955) status = "SENT";
      else if (r > 0.93) status = "SKIPPED";
      const err = status === "FAILED" || status === "UNDELIVERED" ? pick(rng, ERRORS) : null;
      bulkRecipients.push({
        id: `br-${w}-${j + 1}-${i + 1}`,
        workspaceId: def.id,
        jobId,
        contactId: contact.id,
        phone: contact.phone,
        status,
        sentAt: status === "SKIPPED" ? null : new Date(startedAt.getTime() + i * 700).toISOString(),
        errorCode: err?.code ?? null,
        errorMessage: err?.message ?? null,
      });
      job.counts.total++;
      if (status === "SENT" || status === "DELIVERED" || status === "UNDELIVERED" || status === "FAILED") job.counts.sent++;
      if (status === "DELIVERED") job.counts.delivered++;
      if (status === "FAILED") job.counts.failed++;
      if (status === "SKIPPED") job.counts.skipped++;
    }
    bulkJobs.push(job);
  }

  // Segments
  const segments: Segment[] = [];
  if (wIdx === 0) {
    segments.push({
      id: `seg-${w}-1`,
      workspaceId: def.id,
      name: "Dump truck FL not messaged in 7 days",
      filters: { tag: "dump truck", customFieldKey: "state", customFieldValue: "FL", notMessagedInDays: 7 },
      createdAt: new Date(Date.now() - 12 * 86_400_000).toISOString(),
    });
  }
  if (wIdx === 1 && def.listNames[0]) {
    segments.push({
      id: `seg-${w}-1`,
      workspaceId: def.id,
      name: "Q4 pipeline — never replied",
      filters: { listId: `l-${w}-1`, replied: "NEVER" },
      createdAt: new Date(Date.now() - 4 * 86_400_000).toISOString(),
    });
  }

  // Internal chat
  const chatLines = [
    "Morning all — campaign finished, checking the fallout.",
    "Nice. Anything worth reviewing?",
    "Exported the failures for the report.",
    "Reminder: archive your finished conversations!",
  ].slice(0, def.chatLines);
  const internalChat: InternalChatMessage[] = chatLines.map((body, i) => ({
    id: `ic-${w}-${i + 1}`,
    workspaceId: def.id,
    authorId: users[i % users.length].id,
    authorName: users[i % users.length].displayName,
    body,
    mediaUrls: [],
    createdAt: minutesAgo(mulberry32(3 + i + wIdx), 60 * (i + 1)).toISOString(),
  }));

  // Channels: exactly one number channel + optional bulk Messaging Service.
  const channelDefs: Array<{ kind: "NUMBER" | "BULK_SERVICE"; label: string }> =
    wIdx === 1
      ? [
          { kind: "NUMBER", label: "SMS (with Twilio)" },
          { kind: "BULK_SERVICE", label: "MR. Official Marketing #2" },
        ]
      : wIdx === 2
        ? [
            { kind: "NUMBER", label: "Sales Line" },
            { kind: "BULK_SERVICE", label: "Sales Bulk" },
          ]
        : [{ kind: "NUMBER", label: "Support Line" }];

  const typeFor = (kind: "NUMBER" | "BULK_SERVICE"): ChannelProviderType =>
    kind === "BULK_SERVICE"
      ? "SMS_TWILIO_MESSAGING_SERVICE"
      : def.provider === "TWILIO"
        ? "SMS_TWILIO"
        : def.provider === "TELNYX"
          ? "SMS_TELNYX"
          : "SMS_SIGNALHOUSE";

  const channels: Channel[] = channelDefs.map((cd, i) => {
    const type = typeFor(cd.kind);
    const isBulk = cd.kind === "BULK_SERVICE";
    const keyPrefix = type === "SMS_TWILIO" || type === "SMS_TWILIO_MESSAGING_SERVICE" ? "twlo" : type === "SMS_TELNYX" ? "tlnx" : "sgh";
    return {
      id: `ch-${w}-${i + 1}`,
      workspaceId: def.id,
      kind: cd.kind,
      type,
      label: cd.label,
      number: isBulk ? null : def.number,
      messagingServiceSid: isBulk ? "MGxxxxxxxx" : null,
      channelKey: isBulk ? `twlo_${def.id}` : `${keyPrefix}_${def.number.replace("+", "")}`,
      accountSid: type === "SMS_TELNYX" ? null : "ACxxxxxxxx",
      authToken: "5be3xxxx4bff",
      senders: isBulk ? [def.number] : [],
      forwardingNumber: null,
      alphanumericSender: null,
      createdAt: new Date(Date.now() - 60 * 86_400_000).toISOString(),
    };
  });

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
    { type: "MOVE_ON_REPLY", label: "Move contact on reply", enabled: false, config: { targetListId: lists[2]?.id ?? lists[0]?.id ?? null } },
  ];

  const actionLog: AutoActionLogEntry[] = [
    {
      id: `al-${w}-1`,
      workspaceId: def.id,
      type: "AUTO_ARCHIVE_ON_OPTOUT" as const,
      at: minutesAgo(mulberry32(11 + wIdx), 60 * 30).toISOString(),
      detail: "Archived conversation — contact replied STOP.",
    },
    {
      id: `al-${w}-2`,
      workspaceId: def.id,
      type: "BLOCK_ON_ERROR" as const,
      at: minutesAgo(mulberry32(12 + wIdx), 60 * 50).toISOString(),
      detail: "Blocked +15555550100 after permanent error 30006 (landline).",
    },
  ].slice(0, wIdx === 0 ? 2 : 1);

  const adminStats = buildAdminStats(def, ws, conversations, messages, contacts, bulkRecipients, bulkJobs, users);

  return { workspace: ws, lists, contacts, conversations, messages, notes, followUps, templates, bulkJobs, bulkRecipients, segments, internalChat, channels, autoActions, actionLog, adminStats };
}

export function buildAdminStats(
  def: (typeof WS_DEFS)[number],
  ws: Workspace,
  conversations: Conversation[],
  messages: Message[],
  contacts: Contact[],
  bulkRecipients: BulkJobRecipient[],
  bulkJobs: BulkJob[],
  users: User[],
): (rangeDays: number) => AdminStats {
  const ERR_NAMES: Record<string, string> = {
    "30003": "Phone unreachable",
    "30005": "Unknown destination carrier",
    "30006": "Landline or blocked number",
    "30007": "Filtered by carrier",
  };

  return (rangeDays: number) => {
    const from = Date.now() - rangeDays * 86_400_000;

    const perDay = new Map<string, { sent: number; delivered: number; undelivered: number; failed: number }>();
    const bump = (iso: string, key: "sent" | "delivered" | "undelivered" | "failed") => {
      const date = iso.slice(0, 10);
      const row = perDay.get(date) ?? { sent: 0, delivered: 0, undelivered: 0, failed: 0 };
      row[key]++;
      perDay.set(date, row);
    };
    const bumpSent = (iso: string) => bump(iso, "sent");
    for (const r of bulkRecipients) {
      if (!r.sentAt || new Date(r.sentAt).getTime() < from) continue;
      bumpSent(r.sentAt);
      if (r.status === "DELIVERED") bump(r.sentAt, "delivered");
      else if (r.status === "UNDELIVERED") bump(r.sentAt, "undelivered");
      else if (r.status === "FAILED") bump(r.sentAt, "failed");
    }
    for (const m of messages) {
      if (m.direction !== "OUTBOUND" || new Date(m.createdAt).getTime() < from || m.status === "QUEUED") continue;
      bumpSent(m.createdAt);
      if (m.status === "DELIVERED") bump(m.createdAt, "delivered");
      else if (m.status === "UNDELIVERED") bump(m.createdAt, "undelivered");
      else if (m.status === "FAILED") bump(m.createdAt, "failed");
    }

    const failures = new Map<string, number>();
    for (const r of bulkRecipients) {
      if (r.errorCode && r.sentAt && new Date(r.sentAt).getTime() >= from) {
        failures.set(r.errorCode, (failures.get(r.errorCode) ?? 0) + 1);
      }
    }
    for (const m of messages) {
      if (m.errorCode && new Date(m.createdAt).getTime() >= from) {
        failures.set(m.errorCode, (failures.get(m.errorCode) ?? 0) + 1);
      }
    }

    const wsRow = { sent: 0, delivered: 0, failed: 0, undelivered: 0, lastActivityAt: null as string | null };
    for (const m of messages) {
      if (m.direction !== "OUTBOUND" || new Date(m.createdAt).getTime() < from) continue;
      if (m.status === "DELIVERED") wsRow.delivered++;
      else if (m.status === "FAILED") wsRow.failed++;
      else if (m.status === "UNDELIVERED") wsRow.undelivered++;
      if (m.status !== "QUEUED") wsRow.sent++;
      if (!wsRow.lastActivityAt || m.createdAt > wsRow.lastActivityAt) wsRow.lastActivityAt = m.createdAt;
    }
    for (const r of bulkRecipients) {
      if (!r.sentAt || new Date(r.sentAt).getTime() < from) continue;
      if (r.status === "DELIVERED") wsRow.delivered++;
      else if (r.status === "FAILED") wsRow.failed++;
      else if (r.status === "UNDELIVERED") wsRow.undelivered++;
      wsRow.sent++;
    }

    // Bulk sends attribute to whoever started the job.
    const creatorOf = new Map(bulkJobs.map((j) => [j.id, j.createdById ?? "u-mike"]));
    const bulkByUser = new Map<string, BulkJobRecipient[]>();
    for (const r of bulkRecipients) {
      if (!r.sentAt || new Date(r.sentAt).getTime() < from) continue;
      const creator = creatorOf.get(r.jobId) ?? "u-mike";
      const list = bulkByUser.get(creator) ?? [];
      list.push(r);
      bulkByUser.set(creator, list);
    }

    const team = users
      .filter((u) => messages.some((m) => m.senderUserId === u.id) || bulkByUser.has(u.id) || u.role === "ADMIN" || u.role === "OWNER")
      .map((u) => {
        const mine = messages.filter((m) => m.senderUserId === u.id && new Date(m.createdAt).getTime() >= from && m.status !== "QUEUED");
        const bulk = bulkByUser.get(u.id) ?? [];
        return {
          userId: u.id,
          displayName: u.displayName,
          role: u.role,
          status: "ACTIVE" as const,
          sent: mine.length + bulk.length,
          delivered: mine.filter((m) => m.status === "DELIVERED").length + bulk.filter((r) => r.status === "DELIVERED").length,
          failed: mine.filter((m) => m.status === "FAILED").length + bulk.filter((r) => r.status === "FAILED").length,
          optOuts: 0,
          repliesHandled: mine.filter((m) => m.direction === "OUTBOUND").length,
          lastSignInAt: u.lastSignInAt,
        };
      });

    const recentOptOuts = contacts
      .filter((c) => c.optedOut && c.optedOutAt)
      .sort((a, b) => (a.optedOutAt! < b.optedOutAt! ? 1 : -1))
      .slice(0, 5)
      .map((c) => ({
        contactId: c.id,
        phone: c.phone,
        repliedText: c.optOutKeyword ?? "STOP",
        workspaceId: def.id,
        bulkJobId: bulkJobs[0]?.id ?? null,
        at: c.optedOutAt!,
      }));

    type Totals = { sent: number; delivered: number; failed: number; undelivered: number; optOuts: number; replies: number };
    const totals = Array.from(perDay.values()).reduce<Totals>(
      (acc, d) => ({
        sent: acc.sent + d.sent,
        delivered: acc.delivered + d.delivered,
        failed: acc.failed + d.failed,
        undelivered: acc.undelivered + d.undelivered,
        optOuts: 0,
        replies: 0,
      }),
      { sent: 0, delivered: 0, failed: 0, undelivered: 0, optOuts: 0, replies: 0 },
    );
    totals.optOuts = contacts.filter((c) => c.optedOut && c.optedOutAt && new Date(c.optedOutAt).getTime() >= from).length;
    totals.replies = messages.filter((m) => m.direction === "INBOUND" && new Date(m.createdAt).getTime() >= from && m.body.toUpperCase() !== "STOP").length;

    return {
      range: { from: new Date(from).toISOString(), to: new Date().toISOString(), days: rangeDays },
      totals,
      perDay: Array.from(perDay.entries())
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([date, v]) => ({ date, ...v })),
      failures: Array.from(failures.entries())
        .sort(([, a], [, b]) => b - a)
        .map(([code, count]) => ({ code, name: ERR_NAMES[code] ?? "Unknown error", count })),
      numbers: [
        {
          workspaceId: ws.id,
          name: ws.name,
          number: ws.number,
          status: ws.status,
          registrationStatus: ws.registrationStatus,
          ...wsRow,
          optOuts: contacts.filter((c) => c.optedOut).length,
        },
      ],
      team,
      recentOptOuts,
    };
  };
}

function buildSeed(): SeedData {
  const users = buildUsers();
  const workspaces: Workspace[] = [];
  const partitions = WS_DEFS.map((def, i) => {
    const p = buildPartition(def, i + 1, users);
    workspaces.push(p.workspace);
    return p;
  });
  return { users, workspaces, partitions };
}

export const seed: SeedData = buildSeed();
