import { Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import type { SegmentConditions } from "./contacts.service";
import { ContactsService } from "./contacts.service";
import { RequestWithUser, SessionGuard } from "../auth/session.guard";

@UseGuards(SessionGuard)
@Controller("v1")
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  // ---------- contacts ----------

  @Get("contacts")
  async list(
    @Req() req: RequestWithUser,
    @Query("listId") listId?: string,
    @Query("search") search?: string,
    @Query("page") page?: string,
    @Query("pageSize") pageSize?: string,
  ) {
    return this.contacts.list(req.user.workspaceId, {
      listId,
      search,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get("contacts/:id")
  async get(@Req() req: RequestWithUser, @Param("id") id: string) {
    return this.contacts.get(req.user.workspaceId, id);
  }

  @Patch("contacts/:id")
  async update(
    @Req() req: RequestWithUser,
    @Param("id") id: string,
    @Body() body: { firstName?: string | null; lastName?: string | null; tags?: string[]; blocked?: boolean; customFields?: Record<string, string>; consentSource?: string | null; consentAt?: string },
  ) {
    return this.contacts.update(req.user.workspaceId, id, body);
  }

  @Post("contacts/:id/toggle-block")
  @HttpCode(204)
  async toggleBlock(@Req() req: RequestWithUser, @Param("id") id: string) {
    await this.contacts.toggleBlock(req.user.workspaceId, id);
  }

  // ---------- lists ----------

  @Get("lists")
  async listLists(@Req() req: RequestWithUser) {
    return this.contacts.listLists(req.user.workspaceId);
  }

  @Post("lists")
  @HttpCode(200)
  async createList(@Req() req: RequestWithUser, @Body() body: { name: string }) {
    return this.contacts.createList(req.user.workspaceId, body.name);
  }

  @Post("lists/:id/contacts")
  @HttpCode(204)
  async addContactsToList(@Req() req: RequestWithUser, @Param("id") id: string, @Body() body: { contactIds: string[] }) {
    await this.contacts.addContactsToList(req.user.workspaceId, id, body.contactIds);
  }

  // ---------- segments ----------

  @Get("segments")
  async listSegments(@Req() req: RequestWithUser) {
    return this.contacts.listSegments(req.user.workspaceId);
  }

  @Post("segments")
  async saveSegment(@Req() req: RequestWithUser, @Body() body: { name: string; filters: SegmentConditions }) {
    return this.contacts.saveSegment(req.user.workspaceId, body.name, body.filters);
  }

  @Post("segments/count")
  @HttpCode(200)
  async countSegment(@Req() req: RequestWithUser, @Body() body: { filters: SegmentConditions }) {
    const ws = req.user.workspaceId;
    if (!ws) throw new ForbiddenException("No workspace.");
    return { count: await this.contacts.countSegment(ws, body.filters) };
  }

  @Delete("segments/:id")
  @HttpCode(204)
  async deleteSegment(@Req() req: RequestWithUser, @Param("id") id: string) {
    await this.contacts.deleteSegment(req.user.workspaceId, id);
  }

  // ---------- import (background; SPEC › Contacts) ----------

  @Post("contacts/import")
  @HttpCode(200)
  async import(
    @Req() req: RequestWithUser,
    @Body() body: { listId?: string | null; rows: Array<{ name?: string; phone: string; custom?: Record<string, string> }> },
  ) {
    return this.contacts.startImport(req.user.workspaceId, body);
  }

  @Get("contacts/import/:jobId")
  async importStatus(@Req() req: RequestWithUser, @Param("jobId") jobId: string) {
    return this.contacts.importStatus(req.user.workspaceId, jobId);
  }
}

