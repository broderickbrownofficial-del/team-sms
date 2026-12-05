import { Body, Controller, ForbiddenException, Get, HttpCode, NotFoundException, Post, Req, UseGuards } from "@nestjs/common";
import { normalizePhone } from "@sms/shared";
import { RequestWithUser, SessionGuard } from "../auth/session.guard";
import { ContactsService, type SegmentConditions } from "../contacts/contacts.service";
import { PrismaService } from "../prisma/prisma.service";

/**
 * Bulk messaging (docs/API.md › Bulk messaging) — the PREVIEW half (send
 * queries: who would get a message). Opted-out and blocked contacts are
 * ALWAYS removed; duplicates when not allowed. The send fan-out ships with
 * the bulk step.
 */
@UseGuards(SessionGuard)
@Controller("api/v1/bulk")
export class BulkController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contacts: ContactsService,
  ) {}

  @Get("jobs")
  async listJobs(@Req() req: RequestWithUser) {
    const rows = await this.prisma.bulkJob.findMany({
      where: { workspaceId: req.user.workspaceId ?? undefined },
      orderBy: { createdAt: "desc" },
      include: { recipients: { select: { id: true, phone: true, status: true, sentAt: true, errorCode: true, errorMessage: true } } },
    });
    return rows.map((j) => ({
      ...j,
      createdAt: j.createdAt.toISOString(),
      startedAt: j.startedAt?.toISOString() ?? null,
      finishedAt: j.finishedAt?.toISOString() ?? null,
      scheduledAt: j.scheduledAt?.toISOString() ?? null,
      recipients: j.recipients,
      counts: { total: j.total, sent: j.sentCount, delivered: j.delivered, failed: j.failed, skipped: j.skipped },
      removed: { duplicates: 0, optedOut: 0, blocked: 0, invalid: 0 },
      schedule: { at: null, dripCount: null, dripMinutes: null, windowStart: null, windowEnd: null, windowOff: false },
    }));
  }

  @Post("preview")
  @HttpCode(200)
  async preview(
    @Req() req: RequestWithUser,
    @Body() body: {
      source: { kind: "file"; rows: Array<{ name?: string; phone: string }> } | { kind: "list"; listId: string } | { kind: "segment"; segmentId: string };
      duplicatesAllowed: boolean;
    },
  ): Promise<{ rowsIn: number; removed: { duplicates: number; optedOut: number; blocked: number; invalid: number }; finalCount: number; recipients: Array<{ phone: string; name?: string }> }> {
    const ws = req.user.workspaceId;
    if (!ws) throw new ForbiddenException("No workspace.");
    // Send queries NEVER include opted-out or blocked contacts — they are
    // removed at this first gate (docs/SPEC.md › Contacts).
    let phones: Array<{ phone: string; name?: string }> = [];
    let invalid = 0;

    if (body.source.kind === "file") {
      const seen = new Set<string>();
      for (const row of body.source.rows) {
        const e164 = normalize(row.phone);
        if (!e164) { invalid += 1; continue; }
        phones.push({ phone: e164, name: row.name });
      }
      void seen;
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
      if (state?.optedOutAt) { optedOut += 1; continue; } // can NEVER be bulk-messaged
      if (state?.blocked) { blocked += 1; continue; }
      if (!body.duplicatesAllowed && seen.has(p.phone)) { duplicates += 1; continue; }
      seen.add(p.phone);
      recipients.push(p);
    }

    return { rowsIn, removed: { duplicates, optedOut, blocked, invalid }, finalCount: recipients.length, recipients };
  }
}

function normalize(phone: string): string | null {
  try {
    return normalizePhone(phone) || null;
  } catch {
    return null;
  }
}
