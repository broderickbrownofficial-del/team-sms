import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ConsentSource, ImportJobStatus, Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { QueueService } from "../channels/queue.service";

/** Segment = saved filter (docs/SPEC.md › Contacts). */
export interface SegmentConditions {
  tag?: string | null;
  listId?: string | null;
  customFieldKey?: string | null;
  customFieldValue?: string | null;
  notMessagedInDays?: number | null;
  replied?: "EVER" | "NEVER" | null;
}

export interface SessionLike {
  id: string;
  role: string;
  workspaceId: string | null;
}

export interface ContactShape {
  id: string;
  workspaceId: string;
  phone: string;
  firstName: string | null;
  lastName: string | null;
  customFields: Record<string, string>;
  tags: string[];
  blocked: boolean;
  blockedAt: string | null;
  optedOut: boolean;
  optedOutAt: string | null;
  optOutKeyword: string | null;
  consentSource: string | null;
  consentAt: string | null;
  listIds: string[];
  createdAt: string;
}

function contactRow(c: {
  id: string; workspaceId: string; phone: string; firstName: string | null; lastName: string | null;
  customFields: Prisma.JsonValue; tags: string[]; blocked: boolean; blockedAt: Date | null;
  optedOutAt: Date | null; optOutKeyword: string | null; consentSource: string | null;
  consentAt: Date | null; createdAt: Date; lists?: Array<{ listId: string }>;
}): ContactShape {
  return {
    id: c.id,
    workspaceId: c.workspaceId,
    phone: c.phone,
    firstName: c.firstName,
    lastName: c.lastName,
    customFields: (c.customFields ?? {}) as Record<string, string>,
    tags: c.tags,
    blocked: c.blocked,
    blockedAt: c.blockedAt?.toISOString() ?? null,
    optedOut: c.optedOutAt !== null,
    optedOutAt: c.optedOutAt?.toISOString() ?? null,
    optOutKeyword: c.optOutKeyword,
    consentSource: c.consentSource,
    consentAt: c.consentAt?.toISOString() ?? null,
    listIds: (c.lists ?? []).map((l) => l.listId),
    createdAt: c.createdAt.toISOString(),
  };
}

const CONTACT_INCLUDE = { lists: { select: { listId: true } } } as const;

@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
  ) {}

  // ---------- contacts ----------

  async list(workspaceId: string | null, params: { listId?: string; search?: string; page?: number; pageSize?: number }) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const where: Prisma.ContactWhereInput = { workspaceId };
    if (params.listId) where.lists = { some: { listId: params.listId } };
    if (params.search) {
      const q = params.search.trim();
      where.OR = [{ phone: { contains: q } }, { firstName: { contains: q, mode: "insensitive" } }, { lastName: { contains: q, mode: "insensitive" } }];
    }
    const pageSize = Math.min(200, Math.max(1, params.pageSize ?? 50));
    const page = Math.max(1, params.page ?? 1);
    const [total, rows] = await Promise.all([
      this.prisma.contact.count({ where }),
      this.prisma.contact.findMany({
        where,
        include: CONTACT_INCLUDE,
        orderBy: [{ createdAt: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    return { items: rows.map((c) => contactRow(c)), total };
  }

  async get(workspaceId: string | null, id: string) {
    const c = await this.prisma.contact.findFirst({
      where: { id, workspaceId: workspaceId ?? undefined },
      include: { lists: { select: { listId: true } } },
    });
    if (!c) return null;
    const [notes, followUps] = await Promise.all([
      this.prisma.note.findMany({ where: { contactId: id }, orderBy: { createdAt: "desc" } }),
      this.prisma.followUp.findMany({ where: { contactId: id }, orderBy: { dueAt: "asc" } }),
    ]);
    return {
      contact: contactRow(c),
      notes: notes.map((n) => ({
        id: n.id, contactId: n.contactId, authorId: n.authorId, body: n.body,
        createdAt: n.createdAt.toISOString(),
      })),
      followUps: followUps.map((f) => ({
        id: f.id, contactId: f.contactId, conversationId: f.conversationId, ownerId: f.ownerId,
        dueAt: f.dueAt.toISOString(), note: f.note, tags: f.tags, status: f.status,
        completedAt: f.completedAt?.toISOString() ?? null, createdAt: f.createdAt.toISOString(),
      })),
    };
  }

  async update(
    workspaceId: string | null,
    id: string,
    patch: {
      firstName?: string | null; lastName?: string | null; tags?: string[]; blocked?: boolean;
      customFields?: Record<string, string>; consentSource?: string | null; consentAt?: string;
    },
  ) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const existing = await this.prisma.contact.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException("Contact not found.");
    const data: Prisma.ContactUncheckedUpdateInput = {
      firstName: patch.firstName === null ? null : patch.firstName,
      lastName: patch.lastName === null ? null : patch.lastName,
      ...(patch.tags ? { tags: patch.tags } : {}),
      blocked: patch.blocked,
      blockedAt: patch.blocked === true ? new Date() : patch.blocked === false ? null : undefined,
      customFields: patch.customFields ? (patch.customFields as Prisma.InputJsonValue) : undefined,
      consentSource: patch.consentSource === null ? null : patch.consentSource !== undefined ? (patch.consentSource as ConsentSource) : undefined,
      consentAt: patch.consentAt ? new Date(patch.consentAt) : undefined,
    };
    const updated = await this.prisma.contact.update({
      where: { id },
      data,
      include: CONTACT_INCLUDE,
    });
    return contactRow(updated);
  }

  async toggleBlock(workspaceId: string | null, id: string) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const existing = await this.prisma.contact.findFirst({ where: { id, workspaceId } });
    if (!existing) throw new NotFoundException("Contact not found.");
    return this.update(workspaceId, id, { blocked: !existing.blocked });
  }

  // ---------- lists ----------

  async listLists(workspaceId: string | null) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const rows = await this.prisma.list.findMany({
      where: { workspaceId },
      include: { _count: { select: { entries: true } } },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((l) => ({
      id: l.id,
      workspaceId: l.workspaceId,
      name: l.name,
      contactCount: l._count.entries,
      createdAt: l.createdAt.toISOString(),
    }));
  }

  async createList(workspaceId: string | null, name: string) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    if (!name.trim()) throw new NotFoundException("List name is required.");
    const list = await this.prisma.list.create({
      data: { workspaceId, name: name.trim() },
    });
    return { id: list.id, workspaceId: list.workspaceId, name: list.name, contactCount: 0, createdAt: list.createdAt.toISOString() };
  }

  async addContactsToList(workspaceId: string | null, listId: string, contactIds: string[]) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const list = await this.prisma.list.findFirst({ where: { id: listId, workspaceId } });
    if (!list) throw new NotFoundException("List not found.");
    await this.prisma.contactListEntry.createMany({
      data: contactIds.map((contactId) => ({ contactId, listId })),
      skipDuplicates: true,
    });
  }

  // ---------- segments ----------

  /** Builds the WHERE for a saved filter, shared by list + count. */
  async segmentWhere(workspaceId: string, filters: SegmentConditions): Promise<Prisma.ContactWhereInput> {
    const where: Prisma.ContactWhereInput = { workspaceId };
    if (filters.tag) where.tags = { has: filters.tag };
    if (filters.listId) where.lists = { some: { listId: filters.listId } };
    if (filters.customFieldKey && filters.customFieldValue) {
      where.customFields = { path: [filters.customFieldKey], equals: filters.customFieldValue };
    }
    if (filters.notMessagedInDays) {
      const cutoff = new Date(Date.now() - filters.notMessagedInDays * 86_400_000);
      where.conversations = {
        none: { messages: { some: { createdAt: { gte: cutoff } } } },
      };
    }
    if (filters.replied === "NEVER") {
      where.conversations = { ...where.conversations, none: { messages: { some: { direction: "INBOUND" } } } };
    } else if (filters.replied === "EVER") {
      where.conversations = { ...where.conversations, some: { messages: { some: { direction: "INBOUND" } } } };
    }
    return where;
  }

  async listSegments(workspaceId: string | null) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const rows = await this.prisma.segment.findMany({ where: { workspaceId }, orderBy: { createdAt: "desc" } });
    const withCounts = await Promise.all(
      rows.map(async (seg) => ({
        id: seg.id,
        workspaceId: seg.workspaceId,
        name: seg.name,
        filters: seg.filters as SegmentConditions,
        contactCount: await this.prisma.contact.count({ where: await this.segmentWhere(workspaceId, seg.filters as SegmentConditions) }),
        createdAt: seg.createdAt.toISOString(),
      })),
    );
    return withCounts;
  }

  async saveSegment(workspaceId: string | null, name: string, filters: SegmentConditions) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    if (!name.trim()) throw new NotFoundException("Segment name is required.");
    const segment = await this.prisma.segment.create({
      data: { workspaceId, name: name.trim(), filters: filters as Prisma.InputJsonValue },
    });
    return { id: segment.id, workspaceId, name: segment.name, filters, contactCount: await this.countSegment(workspaceId, filters), createdAt: segment.createdAt.toISOString() };
  }

  async deleteSegment(workspaceId: string | null, id: string) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const seg = await this.prisma.segment.findFirst({ where: { id, workspaceId } });
    if (!seg) throw new NotFoundException("Segment not found.");
    await this.prisma.segment.delete({ where: { id } });
  }

  async countSegment(workspaceId: string, filters: SegmentConditions): Promise<number> {
    return this.prisma.contact.count({ where: await this.segmentWhere(workspaceId, filters) });
  }

  // ---------- import (background job; SPEC › Contacts) ----------

  async startImport(
    workspaceId: string | null,
    input: { listId?: string | null; rows: Array<{ name?: string; phone: string; custom?: Record<string, string> }> },
  ): Promise<{ jobId: string; status: string }> {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    if (input.listId) {
      const list = await this.prisma.list.findFirst({ where: { id: input.listId, workspaceId } });
      if (!list) throw new NotFoundException("List not found.");
    }
    const job = await this.prisma.importJob.create({
      data: {
        workspaceId,
        listId: input.listId ?? null,
        total: input.rows.length,
        // The sheet rides in the job row — the worker streams through it in batches.
        payload: { rows: input.rows } as Prisma.InputJsonValue,
      },
    });
    await this.queue.enqueueImportJob(job.id);
    return { jobId: job.id, status: job.status };
  }

  async importStatus(workspaceId: string | null, jobId: string) {
    if (!workspaceId) throw new ForbiddenException("No workspace.");
    const job = await this.prisma.importJob.findFirst({ where: { id: jobId, workspaceId } });
    if (!job) throw new NotFoundException("Import job not found.");
    return {
      jobId: job.id,
      status: job.status as ImportJobStatus,
      total: job.total,
      processed: job.processed,
      summary: job.finishedAt
        ? {
            processed: job.processed,
            total: job.total,
            added: job.added,
            updated: job.updated,
            duplicates: job.duplicates,
            invalid: job.invalid,
            optedOut: job.optedOut,
            finishedAt: job.finishedAt.toISOString(),
          }
        : null,
    };
  }
}
