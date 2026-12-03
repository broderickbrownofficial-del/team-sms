import {
  type AdminStats,
  type AutoActionRule,
  type BulkJob,
  type BulkJobRecipient,
  type BulkRecipientStatus,
  type Channel,
  type Contact,
  type ContactList,
  type Conversation,
  type ConversationStatus,
  type FollowUp,
  type InternalChatMessage,
  type Message,
  type MessageStatus,
  type Note,
  type Segment,
  type Template,
  type User,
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
  channels: Channel[];
  lists: ContactList[];
  contacts: Contact[];
  conversations: Conversation[];
  messages: Message[];
  notes: Note[];
  followUps: FollowUp[];
  templates: Template[];
  bulkJobs: BulkJob[];
  bulkRecipients: BulkJobRecipient[];
  autoActions: AutoActionRule[];
  internalChat: InternalChatMessage[];
  segments: Segment[];
  adminStats: (rangeDays: number) => AdminStats;
}

function buildUsers(): User[] {
  const base = [
    { id: "u-owner", email: "mike@example.com", displayName: "Mike (Owner)", role: "OWNER" as const },
    { id: "u-admin", email: "sara@example.com", displayName: "Sara Ahmed", role: "ADMIN" as const },
    { id: "u-agent-1", email: "dan@example.com", displayName: "Dan Kowalski", role: "AGENT" as const },
    { id: "u-agent-2", email: "priya@example.com", displayName: "Priya Nair", role: "AGENT" as const },
    { id: "u-agent-3", email: "tom@example.com", displayName: "Tom Becker", role: "AGENT" as const },
  ];
  return base.map((b, i) => ({
    ...b,
    photoUrl: null,
    status: "ACTIVE" as const,
    signature: b.role === "OWNER" ? "— Mike · Team SMS" : `— ${b.displayName.split(" ")[0]} · Team SMS`,
    lastSignInAt: minutesAgo(mulberry32(7 + i), 60 * (i + 1)).toISOString(),
    createdAt: new Date(Date.now() - (90 - i) * 86_400_000).toISOString(),
  }));
}

function buildChannels(): Channel[] {
  return [
    {
      id: "ch-tollfree",
      name: "SMS (with Twilio)",
      type: "TWILIO_NUMBER",
      number: "+18887821117",
      status: "ACTIVE",
      registrationStatus: "VERIFIED",
      createdAt: new Date(Date.now() - 120 * 86_400_000).toISOString(),
    },
    {
      id: "ch-mrkting",
      name: "MR. Official Marketing #2",
      type: "TWILIO_MESSAGING_SERVICE",
      number: null,
      status: "ACTIVE",
      registrationStatus: "PENDING",
      createdAt: new Date(Date.now() - 45 * 86_400_000).toISOString(),
    },
  ];
}

function buildLists(): ContactList[] {
  return [
    { id: "l-oct", name: "20 oct", contactCount: 120, createdAt: new Date(Date.now() - 44 * 86_400_000).toISOString() },
    { id: "l-dec", name: "1 Dec", contactCount: 100, createdAt: new Date(Date.now() - 2 * 86_400_000).toISOString() },
    { id: "l-dump", name: "Dump truck leads", contactCount: 110, createdAt: new Date(Date.now() - 30 * 86_400_000).toISOString() },
  ];
}

function buildContacts(lists: ContactList[]): Contact[] {
  const rng = mulberry32(42);
  const contacts: Contact[] = [];
  for (let i = 0; i < 300; i++) {
    const optedOut = i % 15 === 0;
    const optedOutAt = optedOut ? minutesAgo(rng, 60 * 24 * (1 + (i % 40))).toISOString() : null;
    const listIds: string[] = [];
    if (i < 120) listIds.push(lists[0].id);
    if (i >= 200) listIds.push(lists[1].id);
    if (i % 3 === 0) listIds.push(lists[2].id);
    contacts.push({
      id: `c-${String(i + 1).padStart(4, "0")}`,
      // Fictional 555 range: +1 555 555 0100 … +1 555 555 0399
      phone: `+1555555${String(100 + i).padStart(4, "0")}`,
      firstName: FIRST[i % FIRST.length],
      lastName: LAST[(i * 7) % LAST.length],
      customFields: { state: pick(rng, ["FL", "TX", "GA", "OH"]) },
      tags: i % 4 === 0 ? [TAGS[0]] : i % 5 === 0 ? [TAGS[1]] : [],
      blocked: i % 37 === 0,
      blockedAt: null,
      optedOut,
      optedOutAt,
      optOutKeyword: optedOut ? (i % 30 === 0 ? "UNSUBSCRIBE" : "STOP") : null,
      consentSource: i % 6 === 0 ? "WEB_FORM" : "IMPORT",
      consentAt: new Date(Date.now() - (60 - (i % 50)) * 86_400_000).toISOString(),
      listIds,
      createdAt: new Date(Date.now() - (60 - (i % 50)) * 86_400_000).toISOString(),
    });
  }
  return contacts;
}

function buildConversationsAndMessages(contacts: Contact[], users: User[]): { conversations: Conversation[]; messages: Message[] } {
  const rng = mulberry32(99);
  const conversations: Conversation[] = [];
  const messages: Message[] = [];
  const statuses: ConversationStatus[] = [
    ...Array(28).fill("INBOX"),
    ...Array(8).fill("ARCHIVED"),
    ...Array(4).fill("TRASH"),
  ] as ConversationStatus[];

  for (let i = 0; i < 40; i++) {
    const contact = contacts[(i * 7 + 3) % contacts.length];
    const channel = i % 3 === 0 ? "ch-tollfree" : "ch-mrkting";
    const assigned = i % 3 === 0 ? users[1 + (i % 4)].id : i % 3 === 1 ? users[2].id : null;
    const convId = `conv-${String(i + 1).padStart(3, "0")}`;
    const n = 3 + Math.floor(rng() * 5);
    let lastAt: Date | null = null;
    let lastPreview: string | null = null;

    for (let m = 0; m < n; m++) {
      const inbound = m % 2 === 1;
      const created = minutesAgo(rng, 60 * 24 * (14 - i / 3) * (1 - m / n) + 30);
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
        id: `m-${i + 1}-${m + 1}`,
        conversationId: convId,
        to: contact.phone,
        channelId: channel,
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
      contactId: contact.id,
      channelId: channel,
      status: statuses[i],
      assignedToUserId: assigned,
      unreadCount: i % 5 === 0 ? 1 + Math.floor(rng() * 2) : 0,
      lastMessageAt: lastAt?.toISOString() ?? null,
      archivedAt: statuses[i] === "ARCHIVED" ? minutesAgo(rng, 60 * 24).toISOString() : null,
      trashedAt: statuses[i] === "TRASH" ? minutesAgo(rng, 60 * 24).toISOString() : null,
      lastMessagePreview: lastPreview,
      createdAt: minutesAgo(rng, 60 * 24 * (15 - i / 3)).toISOString(),
    });
  }
  return { conversations, messages };
}

function buildTemplates(): Template[] {
  return [
    { id: "t-1", title: "Appointment reminder", body: "Hi {{CUSTOMER_NAME}}, this is {{BUSINESS_NAME}}. Reminder of your appointment on [date] at [time]. Reply HELP for help or STOP to opt out.", folder: "Support" },
    { id: "t-2", title: "Promo blast", body: "{{CUSTOMER_NAME}}, our biggest sale of the year is on — 20% off everything this week only. — {{BUSINESS_NAME}}", folder: "Marketing" },
    { id: "t-3", title: "New service launch", body: "{{CUSTOMER_NAME}}, we just launched [service name] in your area. Want details? Reply YES or call {{BUSINESS_NAME}}.", folder: "Marketing" },
    { id: "t-4", title: "Follow-up nudge", body: "Hi {{CUSTOMER_NAME}}, following up on the quote for the job at [Address]. Any questions? — {{BUSINESS_NAME}}", folder: "Sales" },
    { id: "t-5", title: "Reorder reminder", body: "{{CUSTOMER_NAME}}, you're likely due for a refill. Reply REFILL and we'll sort it out. — {{BUSINESS_NAME}}", folder: "Support" },
  ];
}

function buildBulkJobs(contacts: Contact[]): { jobs: BulkJob[]; recipients: BulkJobRecipient[] } {
  const rng = mulberry32(7);
  const jobs: BulkJob[] = [];
  const recipients: BulkJobRecipient[] = [];
  const defs: Array<{ name: string; size: number; daysAgo: number }> = [
    { name: "October promo", size: 2000, daysAgo: 20 },
    { name: "Black Friday blast", size: 850, daysAgo: 10 },
    { name: "Dump truck re-engagement", size: 1500, daysAgo: 3 },
  ];

  defs.forEach((def, j) => {
    const jobId = `job-${j + 1}`;
    const startedAt = new Date(Date.now() - def.daysAgo * 86_400_000);
    const job: BulkJob = {
      id: jobId,
      name: def.name,
      channelId: "ch-mrkting",
      body: j === 2 ? "{{first_name}}, need a dump truck rental this month? Reply QUOTE for a same-day price." : "Sale this week only — 20% off. Reply STOP to opt out.",
      status: "COMPLETED",
      scheduledAt: null,
      startedAt: startedAt.toISOString(),
      finishedAt: new Date(startedAt.getTime() + def.size * 700).toISOString(),
      counts: { total: 0, sent: 0, delivered: 0, failed: 0, skipped: 0 },
      createdAt: startedAt.toISOString(),
    };
    for (let i = 0; i < def.size; i++) {
      const contact = contacts[(i * 11 + j * 53) % contacts.length];
      let status: BulkRecipientStatus = "DELIVERED";
      const r = rng();
      if (r > 0.995) status = "FAILED";
      else if (r > 0.975) status = "UNDELIVERED";
      else if (r > 0.955) status = "SENT";
      else if (r > 0.93) status = "SKIPPED";
      const err = status === "FAILED" || status === "UNDELIVERED" ? pick(rng, ERRORS) : null;
      recipients.push({
        id: `br-${j + 1}-${i + 1}`,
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
    jobs.push(job);
  });
  return { jobs, recipients };
}

function buildAutoActions(): AutoActionRule[] {
  return [
    { type: "AFTER_HOURS_REPLY", label: "After-hours auto reply", enabled: false, config: { message: "Thanks for your message! We're away right now and will reply during business hours." } },
    { type: "AUTO_ARCHIVE_ON_OPTOUT", label: "Auto archive on opt-out", enabled: true, config: {} },
    { type: "BLOCK_ON_ERROR", label: "Block contact on error", enabled: true, config: {} },
    { type: "BLOCK_ON_KEYWORD", label: "Block contact on keyword", enabled: false, config: { keywords: ["competitor", "spam"] } },
    { type: "MOVE_ON_REPLY", label: "Move contact on reply", enabled: false, config: {} },
    { type: "FALLBACK_CHANNEL", label: "Fallback channel on error", enabled: false, config: {} },
    { type: "RECURRING_MESSAGING", label: "Recurring messaging", enabled: false, config: {} },
  ];
}

function buildInternalChat(users: User[]): InternalChatMessage[] {
  const lines = [
    "Morning all — October promo campaign finished at 98% delivered.",
    "Nice. Any fallout worth reviewing?",
    "Nine landlines, one carrier filter. Exported for the report.",
    "I'm on the Dec list import later today.",
    "Reminder: archive your finished conversations!",
    "Priya, the new templates are up in the Marketing folder.",
    "Thanks — using the follow-up nudge one now.",
    "Tom, can you take the inbox after lunch?",
    "On it.",
    "Standup moved to 10:15 tomorrow.",
  ];
  return lines.map((body, i) => ({
    id: `ic-${i + 1}`,
    authorId: users[i % users.length].id,
    authorName: users[i % users.length].displayName,
    body,
    createdAt: minutesAgo(mulberry32(3 + i), 60 * (i + 1)).toISOString(),
  }));
}

function buildAdminStats(
  users: User[],
  channels: Channel[],
  conversations: Conversation[],
  messages: Message[],
  contacts: Contact[],
  bulkRecipients: BulkJobRecipient[],
): (rangeDays: number) => AdminStats {
  const ERR_NAMES: Record<string, string> = {
    "30003": "Phone unreachable",
    "30005": "Unknown destination carrier",
    "30006": "Landline or blocked number",
    "30007": "Filtered by carrier",
  };
  const convChannel = new Map(conversations.map((c) => [c.id, c.channelId]));

  return (rangeDays: number) => {
    const from = Date.now() - rangeDays * 86_400_000;

    const perDay = new Map<string, { delivered: number; undelivered: number; failed: number }>();
    const bump = (iso: string, key: "delivered" | "undelivered" | "failed") => {
      const date = iso.slice(0, 10);
      const row = perDay.get(date) ?? { delivered: 0, undelivered: 0, failed: 0 };
      row[key]++;
      perDay.set(date, row);
    };
    for (const r of bulkRecipients) {
      if (!r.sentAt || new Date(r.sentAt).getTime() < from) continue;
      if (r.status === "DELIVERED") bump(r.sentAt, "delivered");
      else if (r.status === "UNDELIVERED") bump(r.sentAt, "undelivered");
      else if (r.status === "FAILED") bump(r.sentAt, "failed");
    }
    for (const m of messages) {
      if (m.direction !== "OUTBOUND" || new Date(m.createdAt).getTime() < from) continue;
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

    const numbers = channels.map((ch) => {
      const row = { sent: 0, delivered: 0, failed: 0, undelivered: 0, lastActivityAt: null as string | null };
      for (const m of messages) {
        if (m.direction !== "OUTBOUND" || (m.conversationId ? convChannel.get(m.conversationId) : undefined) !== ch.id) continue;
        if (m.status === "DELIVERED") row.delivered++;
        else if (m.status === "FAILED") row.failed++;
        else if (m.status === "UNDELIVERED") row.undelivered++;
        if (m.status !== "QUEUED") row.sent++;
        if (!row.lastActivityAt || m.createdAt > row.lastActivityAt) row.lastActivityAt = m.createdAt;
      }
      for (const r of bulkRecipients) {
        if (!r.sentAt) continue;
        const date = new Date(r.sentAt);
        void date;
        if (ch.id === "ch-mrkting") {
          if (r.status === "DELIVERED") row.delivered++;
          else if (r.status === "FAILED") row.failed++;
          else if (r.status === "UNDELIVERED") row.undelivered++;
          row.sent++;
        }
      }
      return {
        channelId: ch.id,
        name: ch.name,
        number: ch.number,
        status: ch.status,
        registrationStatus: ch.registrationStatus,
        ...row,
        optOuts: contacts.filter((c) => c.optedOut && ch.id === "ch-mrkting").length,
      };
    });

    const team = users.map((u) => {
      const mine = messages.filter((m) => m.senderUserId === u.id && new Date(m.createdAt).getTime() >= from);
      return {
        userId: u.id,
        displayName: u.displayName,
        role: u.role,
        status: "ACTIVE" as const,
        sent: mine.length,
        delivered: mine.filter((m) => m.status === "DELIVERED").length,
        failed: mine.filter((m) => m.status === "FAILED").length,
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
        channelId: "ch-mrkting",
        bulkJobId: "job-1",
        at: c.optedOutAt!,
      }));

    type Totals = { sent: number; delivered: number; failed: number; undelivered: number; optOuts: number; replies: number };
    const totals = Array.from(perDay.values()).reduce<Totals>(
      (acc, d) => ({
        sent: acc.sent + d.delivered + d.undelivered + d.failed,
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
      numbers,
      team,
      recentOptOuts,
    };
  };
}

function buildSeed(): SeedData {
  const users = buildUsers();
  const channels = buildChannels();
  const lists = buildLists();
  const contacts = buildContacts(lists);
  const { conversations, messages } = buildConversationsAndMessages(contacts, users);
  const { jobs: bulkJobs, recipients: bulkRecipients } = buildBulkJobs(contacts);

  const rng = mulberry32(5);
  const notes: Note[] = [];
  for (let i = 0; i < 25; i++) {
    const contact = contacts[(i * 13) % contacts.length];
    notes.push({
      id: `n-${i + 1}`,
      contactId: contact.id,
      authorId: users[1 + (i % 4)].id,
      authorName: users[1 + (i % 4)].displayName,
      body: pick(rng, ["Prefers texts to calls.", "Quote sent, waiting on reply.", "VIP — owner handles these.", "Asked to skip promos."]),
      createdAt: minutesAgo(rng, 60 * 24 * (i + 1)).toISOString(),
    });
  }

  const followUps: FollowUp[] = [];
  for (let i = 0; i < 8; i++) {
    const contact = contacts[(i * 23 + 5) % contacts.length];
    followUps.push({
      id: `f-${i + 1}`,
      contactId: contact.id,
      conversationId: i < 5 ? `conv-${(i % 28) + 1}` : null,
      ownerId: users[2 + (i % 3)].id,
      dueAt: new Date(Date.now() + (i - 2) * 86_400_000).toISOString(),
      note: pick(rng, ["Call back about the quote", "Check if the crew arrived", "Send the catalog", "Confirm Friday slot"]),
      tags: i % 2 === 0 ? ["call back"] : ["quote"],
      status: "PENDING",
      createdAt: minutesAgo(rng, 60 * 24 * (i + 2)).toISOString(),
    });
  }

  return {
    users,
    channels,
    lists,
    contacts,
    conversations,
    messages,
    notes,
    followUps,
    templates: buildTemplates(),
    bulkJobs,
    bulkRecipients,
    autoActions: buildAutoActions(),
    internalChat: buildInternalChat(users),
    segments: [
      {
        id: "seg-1",
        name: "Dump truck FL not messaged in 7 days",
        filters: { tag: "dump truck", customFieldKey: "state", customFieldValue: "FL", notMessagedInDays: 7 },
        createdAt: new Date(Date.now() - 12 * 86_400_000).toISOString(),
      },
    ],
    adminStats: buildAdminStats(users, channels, conversations, messages, contacts, bulkRecipients),
  };
}

export const seed: SeedData = buildSeed();
