import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ForbiddenException } from "@nestjs/common";
import { RequestWithUser, SessionGuard } from "../auth/session.guard";
import { PrismaService } from "../prisma/prisma.service";

/** Templates + notes + follow-ups (docs/API.md › Compose, Contacts panel). */
@UseGuards(SessionGuard)
@Controller("v1")
export class ContentController {
  constructor(private readonly prisma: PrismaService) {}

  private ws(req: RequestWithUser): string {
    if (!req.user.workspaceId) throw new ForbiddenException("No workspace.");
    return req.user.workspaceId;
  }

  // ---------- templates ----------

  @Get("templates")
  async listTemplates(@Req() req: RequestWithUser) {
    const rows = await this.prisma.template.findMany({
      where: { workspaceId: this.ws(req) },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((t) => ({ id: t.id, workspaceId: t.workspaceId, title: t.title, body: t.body, folder: t.folder }));
  }

  @Post("templates")
  async createTemplate(@Req() req: RequestWithUser, @Body() body: { title: string; body: string; folder?: string | null }) {
    const ws = this.ws(req);
    if (!body.title.trim() || !body.body.trim()) throw new ForbiddenException("Title and body are required.");
    const t = await this.prisma.template.create({
      data: { workspaceId: ws, title: body.title.trim(), body: body.body, folder: body.folder?.trim() || null, createdById: req.user.id },
    });
    return { id: t.id, workspaceId: t.workspaceId, title: t.title, body: t.body, folder: t.folder };
  }

  @Patch("templates/:id")
  async updateTemplate(
    @Req() req: RequestWithUser,
    @Param("id") id: string,
    @Body() body: { title?: string; body?: string; folder?: string | null },
  ) {
    const ws = this.ws(req);
    const t = await this.prisma.template.findFirst({ where: { id, workspaceId: ws } });
    if (!t) throw new ForbiddenException("Template not found.");
    const updated = await this.prisma.template.update({
      where: { id },
      data: {
        title: body.title !== undefined ? body.title.trim() || t.title : t.title,
        body: body.body !== undefined ? body.body : t.body,
        folder: body.folder !== undefined ? body.folder?.trim() || null : t.folder,
      },
    });
    return { id: updated.id, workspaceId: updated.workspaceId, title: updated.title, body: updated.body, folder: updated.folder };
  }

  @Delete("templates/:id")
  @HttpCode(204)
  async deleteTemplate(@Req() req: RequestWithUser, @Param("id") id: string) {
    const ws = this.ws(req);
    const t = await this.prisma.template.findFirst({ where: { id, workspaceId: ws } });
    if (!t) throw new ForbiddenException("Template not found.");
    await this.prisma.template.delete({ where: { id } });
  }

  // ---------- notes (contact panel) ----------

  @Post("contacts/:id/notes")
  async addNote(@Req() req: RequestWithUser, @Param("id") id: string, @Body() body: { body: string }) {
    const ws = this.ws(req);
    const contact = await this.prisma.contact.findFirst({ where: { id, workspaceId: ws } });
    if (!contact) throw new ForbiddenException("Contact not found.");
    const n = await this.prisma.note.create({
      data: { workspaceId: ws, contactId: id, authorId: req.user.id, body: body.body },
    });
    return { id: n.id, contactId: n.contactId, authorId: n.authorId, body: n.body, createdAt: n.createdAt.toISOString() };
  }

  // ---------- follow-ups ----------

  @Post("contacts/:id/follow-ups")
  async addFollowUp(
    @Req() req: RequestWithUser,
    @Param("id") id: string,
    @Body() body: { note: string; dueAt: string; tags?: string[] },
  ) {
    const ws = this.ws(req);
    const contact = await this.prisma.contact.findFirst({ where: { id, workspaceId: ws } });
    if (!contact) throw new ForbiddenException("Contact not found.");
    const f = await this.prisma.followUp.create({
      data: {
        workspaceId: ws,
        contactId: id,
        ownerId: req.user.id,
        note: body.note,
        dueAt: new Date(body.dueAt),
        tags: body.tags ?? [],
      },
    });
    return {
      id: f.id, contactId: f.contactId, conversationId: f.conversationId, ownerId: f.ownerId,
      dueAt: f.dueAt.toISOString(), note: f.note, tags: f.tags, status: f.status,
      completedAt: f.completedAt?.toISOString() ?? null, createdAt: f.createdAt.toISOString(),
    };
  }

  @Get("follow-ups")
  async listFollowUps(@Req() req: RequestWithUser) {
    const rows = await this.prisma.followUp.findMany({
      where: { workspaceId: this.ws(req), status: "PENDING" },
      orderBy: { dueAt: "asc" },
    });
    return rows.map((f) => ({
      id: f.id, contactId: f.contactId, conversationId: f.conversationId, ownerId: f.ownerId,
      dueAt: f.dueAt.toISOString(), note: f.note, tags: f.tags, status: f.status,
      completedAt: f.completedAt?.toISOString() ?? null, createdAt: f.createdAt.toISOString(),
    }));
  }

  @Post("follow-ups/:id/done")
  @HttpCode(204)
  async markFollowUpDone(@Req() req: RequestWithUser, @Param("id") id: string) {
    const ws = this.ws(req);
    const f = await this.prisma.followUp.findFirst({ where: { id, workspaceId: ws } });
    if (!f) throw new ForbiddenException("Follow-up not found.");
    await this.prisma.followUp.update({ where: { id }, data: { status: "DONE", completedAt: new Date() } });
  }
}
