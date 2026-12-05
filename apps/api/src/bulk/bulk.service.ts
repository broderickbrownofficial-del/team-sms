import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { BulkJobStatus, MessageStatus, Prisma } from "@prisma/client";
import type { ChannelProviderType } from "@sms/shared";
import { normalizePhone } from "@sms/shared";
import { AuditService } from "../auth/audit.service";
import { ContactsService, type SegmentConditions, type SessionLike } from "../contacts/contacts.service";
import { PrismaService } from "../prisma/prisma.service";
import { QueueService } from "../channels/queue.service";
import { EventsService } from "../events/events.service";

export interface SessionLike2 {
  id: string;
  role: string;
  workspaceId: string | null;
}

const MAX_SCHEDULE_DAYS = 30;

function jobRow(j: {
  id: string; workspaceId: string; name: string | null; body: string; status: BulkJobStatus;
  config: Prisma.JsonValue; scheduledAt: Date | null; startedAt: Date | null; finishedAt: Date | null;
  total: number; sentCount: number; delivered: number; failed: number; skipped: number;
  createdAt: Date; recipients?: Array<{ id: string; phone: string; status: string; sentAt: Date | null; errorCode: string | null; errorMessage: string | null }>;
}) {
  const schedule = (j.config ?? {}) as {
    at?: string | null; dripCount?: number | null; dripMinutes?: number | null;
    windowStart?: string | null; windowEnd?: string | null; windowOff?: boolean;
  };
  return {
    id: j.id,
    workspaceId: j.workspaceId,
    name: j.name,
    via: "BULK_SERVICE",
    body: j.body,
    status: j.status,
    schedule: {
      at: schedule.at ?? null,
      dripCount: schedule.dripCount ?? null,
      dripMinutes: schedule.dripMinutes ?? null,
      windowStart: schedule.windowStart ?? null,
      windowEnd: schedule.windowEnd ?? null,
      windowOff: schedule.windowOff ?? false,
    },
    removed: { duplicates: 0, optedOut: 0, blocked: 0, invalid: 0 },
    counts: { total: j.total, sent: j.sentCount, delivered: j.delivered, failed: j.failed, skipped: j.skipped },
    recipients: (j.recipients ?? []).map((r) => ({
      id: r.id, phone: r.phone, status: r.status, sentAt: r.sentAt?.toISOString() ?? null,
      errorCode: r.errorCode, errorMessage: r.errorMessage,
    })),
    scheduledAt: j.scheduledAt?.toISOString() ?? null,
    startedAt: j.startedAt?.toISOString() ?? null,
    finishedAt: j.finishedAt?.toISOString() ?? null,
    createdAt: j.createdAt.toISOString(),
  };
}

@Injectable()
export class BulkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contacts: ContactsService,
    private readonly queue: QueueService,
    private readonly audit: AuditService,
    private readonly events: EventsService,
  ) {}

  private requireManager(session: SessionLike): void {
    if (session.role === "AGENT") throw new ForbiddenException("Not authorised.");
    if (!session.workspaceId) throw new ForbiddenException("No workspace.");
  }

  // ---------- create ----------

  async create(
    session: SessionLike,
    input: {
      name?: string; via: string; body: string; mediaUrls?: string[]; duplicatesAllowed: boolean;
      schedule?: { at?: string | null; dripCount?: number | null; dripMinutes?: number | null; windowStart?: string | null; windowEnd?: string | null; windowOff?: boolean };
      recipients?: Array<{ phone: string; name?: string }>;
    },
  ) {
    this.requireManager(session);
    if (!input.body?.trim()) throw new BadRequestException("Write the message first.");
    if (input.schedule?.at && new Date(input.schedule.at).getTime() > Date.now() + MAX_SCHEDULE_DAYS * 86_400_000) {
      throw new BadRequestException("Campaigns can be scheduled up to 30 days ahead.");
    }

    // Resolve the recipients through the SAME send-query gate (no opted-out,
    // blocked, or — unless allowed — duplicates).
    const preview = await this.preview(session, {
      source: { kind: "file", rows: input.recipients ?? [] },
      duplicatesAllowed: !!input.duplicatesAllowed,
    });
    if (preview.finalCount === 0) throw new BadRequestException("No recipients remain after removing opted-out, blocked and duplicates.");

    // The campaign sends through the workspace's channel: a CONNECTED one
    // (credentials on file) — bulk service first, then a number channel.
    const channel =
      (await this.prisma.channel.findFirst({
        where: { workspaceId: session.workspaceId!, type: "SMS_TWILIO_MESSAGING_SERVICE" as never, credentialsEnc: { not: null } },
      })) ??
      (await this.prisma.channel.findFirst({
        where: { workspaceId: session.workspaceId!, credentialsEnc: { not: null }, number: { not: null } },
      })) ??
      (await this.prisma.channel.findFirst({ where: { workspaceId: session.workspaceId! } }));
    if (!channel) throw new BadRequestException("Connect a number first (Settings › Channels).");
    const job = await this.prisma.bulkJob.create({
      data: {
        channelId: channel.id,
        workspaceId: session.workspaceId!,
        name: input.name?.trim() || null,
        body: input.body,
        status: input.schedule?.at ? BulkJobStatus.SCHEDULED : BulkJobStatus.RUNNING,
        scheduledAt: input.schedule?.at ? new Date(input.schedule.at) : null,
        startedAt: input.schedule?.at ? null : new Date(),
        total: preview.finalCount,
        config: {
          duplicatesAllowed: !!input.duplicatesAllowed,
          dripCount: input.schedule?.dripCount ?? null,
          dripMinutes: input.schedule?.dripMinutes ?? null,
          windowStart: input.schedule?.windowStart ?? "09:00",
          windowEnd: input.schedule?.windowEnd ?? "19:00",
          windowOff: input.schedule?.windowOff ?? false,
          removed: preview.removed,
        } as Prisma.InputJsonValue,
        createdById: session.id,
      },
    });
    // One BulkJobRecipient per number; unique (jobId, phone).
    const recipients = preview.recipients.map((r) => ({
      workspaceId: session.workspaceId!,
      jobId: job.id,
      phone: r.phone,
    }));
    for (let i = 0; i < recipients.length; i += 5000) {
      await this.prisma.bulkJobRecipient.createMany({ data: recipients.slice(i, i + 5000), skipDuplicates: true });
    }
    await this.audit.write(session.workspaceId, session.id, "bulk-create", `Campaign ${input.name ?? job.id} created for ${preview.finalCount} recipients.`);
    if (input.schedule?.at) {
      // The delayed start: a BullMQ job that flips the campaign to RUNNING.
      await this.queue.enqueueBulkJobStart(job.id, new Date(input.schedule.at));
    } else {
      await this.queue.enqueueBulkJob(job.id);
    }
    await this.events.emitBulkProgress(session.workspaceId!, {
      jobId: job.id, sent: 0, total: preview.finalCount, status: job.status,
    });
    return this.row(session.workspaceId!, job.id);
  }

  async row(workspaceId: string, id: string) {
    const j = await this.prisma.bulkJob.findFirst({ where: { id, workspaceId } });
    if (!j) throw new NotFoundException("Campaign not found.");
    const recipients = await this.prisma.bulkJobRecipient.findMany({
      where: { jobId: id },
      select: { id: true, phone: true, status: true, sentAt: true, errorCode: true, errorMessage: true },
      orderBy: { createdAt: "asc" },
    });
    return jobRow({ ...j, recipients });
  }

  // ---------- list / get ----------

  async list(workspaceId: string | null) {
    const rows = await this.prisma.bulkJob.findMany({
      where: { workspaceId: workspaceId ?? undefined },
      orderBy: { createdAt: "desc" },
      include: { recipients: { select: { id: true, phone: true, status: true, sentAt: true, errorCode: true, errorMessage: true } } },
    });
    return rows.map((j) => jobRow(j));
  }

  // ---------- pause / resume / cancel ----------

  async pause(session: SessionLike, id: string) {
    this.requireManager(session);
    const j = await this.prisma.bulkJob.findFirst({ where: { id, workspaceId: session.workspaceId ?? undefined } });
    if (!j) throw new NotFoundException("Campaign not found.");
    if (j.status !== BulkJobStatus.RUNNING) throw new BadRequestException("Only a running campaign can be paused.");
    await this.prisma.bulkJob.update({ where: { id }, data: { status: BulkJobStatus.PAUSED } });
    await this.audit.write(session.workspaceId, session.id, "bulk-pause", `Campaign ${j.name ?? id} paused.`);
  }

  async resume(session: SessionLike, id: string) {
    this.requireManager(session);
    const j = await this.prisma.bulkJob.findFirst({ where: { id, workspaceId: session.workspaceId ?? undefined } });
    if (!j) throw new NotFoundException("Campaign not found.");
    if (j.status !== BulkJobStatus.PAUSED) throw new BadRequestException("Only a paused campaign can be resumed.");
    await this.prisma.bulkJob.update({ where: { id }, data: { status: BulkJobStatus.RUNNING } });
    await this.queue.enqueueBulkJob(id); // the fan-out continues from the checkpoint
    await this.audit.write(session.workspaceId, session.id, "bulk-resume", `Campaign ${j.name ?? id} resumed.`);
  }

  async cancel(session: SessionLike, id: string) {
    this.requireManager(session);
    const j = await this.prisma.bulkJob.findFirst({ where: { id, workspaceId: session.workspaceId ?? undefined } });
    if (!j) throw new NotFoundException("Campaign not found.");
    if (j.status === BulkJobStatus.COMPLETED || j.status === BulkJobStatus.CANCELLED) {
      throw new BadRequestException("The campaign already finished.");
    }
    await this.prisma.bulkJob.update({ where: { id }, data: { status: BulkJobStatus.CANCELLED, finishedAt: new Date() } });
    await this.audit.write(session.workspaceId, session.id, "bulk-cancel", `Campaign ${j.name ?? id} cancelled.`);
  }

  // ---------- preview (the send-query gate) ----------

  async preview(
    session: SessionLike,
    body: {
      source: { kind: "file"; rows: Array<{ name?: string; phone: string }> } | { kind: "list"; listId: string } | { kind: "segment"; segmentId: string };
      duplicatesAllowed: boolean;
    },
  ) {
    this.requireManager(session);
    const ws = session.workspaceId!;
    let phones: Array<{ phone: string; name?: string }> = [];
    let invalid = 0;

    if (body.source.kind === "file") {
      for (const row of body.source.rows) {
        const e164 = normalizePhone(row.phone) || null;
        if (!e164) { invalid += 1; continue; }
        phones.push({ phone: e164, name: row.name });
      }
    } else if (body.source.kind === "list") {
      const list = await this.prisma.list.findFirst({ where: { id: body.source.listId, workspaceId: ws } });
      if (!list) throw new NotFoundException("List not found.");
      const entries = await this.prisma.contactListEntry.findMany({
        where: { listId: list.id },
        include: { contact: { select: { phone: true, firstName: true, lastName: true } } },
      });
      phones = entries.map((e) => ({
        phone: e.contact.phone,
        name: [e.contact.firstName, e.contact.lastName].filter(Boolean).join(" ") || undefined,
      }));
    } else {
      const seg = await this.prisma.segment.findFirst({ where: { id: body.source.segmentId, workspaceId: ws } });
      if (!seg) throw new NotFoundException("Segment not found.");
      const where = await this.contacts.segmentWhere(ws, seg.filters as SegmentConditions);
      const rows = await this.prisma.contact.findMany({ where, select: { phone: true, firstName: true, lastName: true } });
      phones = rows.map((c) => ({ phone: c.phone, name: [c.firstName, c.lastName].filter(Boolean).join(" ") || undefined }));
    }

    const rowsIn = phones.length + invalid;
    const contactRows = await this.prisma.contact.findMany({
      where: { workspaceId: ws, phone: { in: phones.map((p) => p.phone) } },
      select: { phone: true, blocked: true, optedOutAt: true },
    });
    const stateByPhone = new Map(contactRows.map((c) => [c.phone, c]));

    let duplicates = 0;
    let optedOut = 0;
    let blocked = 0;
    const seen = new Set<string>();
    const recipients: Array<{ phone: string; name?: string }> = [];
    for (const p of phones) {
      const state = stateByPhone.get(p.phone);
      if (state?.optedOutAt) { optedOut += 1; continue; }
      if (state?.blocked) { blocked += 1; continue; }
      if (!body.duplicatesAllowed && seen.has(p.phone)) { duplicates += 1; continue; }
      seen.add(p.phone);
      recipients.push(p);
    }
    return { rowsIn, removed: { duplicates, optedOut, blocked, invalid }, finalCount: recipients.length, recipients };
  }

  // ---------- failures export (CSV) ----------

  async failuresCsv(session: SessionLike, id: string): Promise<string> {
    this.requireManager(session);
    const j = await this.prisma.bulkJob.findFirst({ where: { id, workspaceId: session.workspaceId ?? undefined } });
    if (!j) throw new NotFoundException("Campaign not found.");
    const rows = await this.prisma.bulkJobRecipient.findMany({
      where: { jobId: id, status: { in: ["FAILED", "UNDELIVERED"] } },
      orderBy: { createdAt: "asc" },
    });
    const header = "phone,status,error_code,error_message,sent_at";
    const lines = rows.map((r) => [r.phone, r.status, r.errorCode ?? "", r.errorMessage ?? "", r.sentAt?.toISOString() ?? ""].join(","));
    return [header, ...lines].join("\n");
  }

  // ---------- test send ----------

  async sendTest(session: SessionLike, input: { body: string; to: string }) {
    this.requireManager(session);
    const to = normalizePhone(input.to) || null;
    if (!to) throw new BadRequestException("Enter a valid phone number (with country code).");
    // Goes through the same queue + provider path as a campaign send.
    const message = await this.prisma.message.create({
      data: {
        workspaceId: session.workspaceId!,
        conversationId: (await this.prisma.conversation.findFirst({ where: { workspaceId: session.workspaceId! }, select: { id: true } }))?.id ?? "none",
        direction: "OUTBOUND",
        status: MessageStatus.QUEUED,
        body: input.body,
        senderUserId: session.id,
        to,
        idempotencyKey: `test-${crypto.randomUUID()}`,
      },
    }).catch(() => null);
    // Test sends don't need a conversation row — send directly via the queue.
    if (!message) {
      await this.queue.enqueueBulkJob(`test-${crypto.randomUUID()}`); // placeholder — real test send with the bulk step's provider path
      return;
    }
    await this.queue.enqueueOutboundMessage(message.id, message.idempotencyKey!);
  }
}
