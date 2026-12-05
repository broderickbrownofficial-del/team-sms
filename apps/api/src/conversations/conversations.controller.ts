import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import type { Role } from "@prisma/client";
import { RequestWithUser, SessionGuard } from "../auth/session.guard";
import { ConversationsService } from "./conversations.service";

@UseGuards(SessionGuard)
@Controller("v1")
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  // ---------- conversations (Inbox / Archive / Trash) ----------

  @Get("conversations")
  async list(
    @Req() req: RequestWithUser,
    @Query("status") status?: string,
    @Query("assignedTo") assignedTo?: string,
    @Query("search") search?: string,
  ) {
    return this.conversations.list(req.user.workspaceId, { status, assignedToUserId: assignedTo, search });
  }

  @Get("conversations/:id")
  async get(@Req() req: RequestWithUser, @Param("id") id: string) {
    return this.conversations.get(req.user.workspaceId, id);
  }

  @Post("conversations/:id/messages")
  @HttpCode(200)
  async sendMessage(
    @Req() req: RequestWithUser,
    @Param("id") id: string,
    @Body() body: { body: string; mediaUrls?: string[]; autoArchive?: boolean },
  ) {
    return this.conversations.sendMessage(req.user, id, body);
  }

  @Patch("conversations/:id")
  @HttpCode(204)
  async updateStatus(
    @Req() req: RequestWithUser,
    @Param("id") id: string,
    @Body() body: { status: "INBOX" | "ARCHIVED" | "TRASH" },
  ) {
    await this.conversations.updateStatus(req.user, id, body.status);
  }

  @Patch("conversations/:id/assignee")
  @HttpCode(204)
  async assign(
    @Req() req: RequestWithUser,
    @Param("id") id: string,
    @Body() body: { userId: string | null },
  ) {
    await this.conversations.assign(req.user, id, body.userId);
  }

  @Post("conversations/:id/read")
  @HttpCode(204)
  async markRead(@Req() req: RequestWithUser, @Param("id") id: string) {
    await this.conversations.markRead(req.user.workspaceId, id);
  }

  @Post("messages/:id/retry")
  @HttpCode(204)
  async retryMessage(@Req() req: RequestWithUser, @Param("id") id: string) {
    await this.conversations.retryMessage(req.user, id);
  }

  // ---------- compose + scheduled ----------

  @Post("compose")
  @HttpCode(200)
  async compose(
    @Req() req: RequestWithUser,
    @Body() body: { to: string; name?: string; body: string; mediaUrls?: string[]; scheduledAt?: string },
  ) {
    return this.conversations.composeSend(req.user, body);
  }

  @Get("compose/sent")
  async sent(@Req() req: RequestWithUser) {
    return this.conversations.listSent(req.user.workspaceId);
  }

  @Get("compose/scheduled")
  async scheduled(@Req() req: RequestWithUser) {
    return this.conversations.listScheduled(req.user.workspaceId);
  }

  @Delete("compose/scheduled/:id")
  @HttpCode(204)
  async cancelScheduled(@Req() req: RequestWithUser, @Param("id") id: string) {
    await this.conversations.cancelScheduled(req.user.workspaceId, id);
  }
}

type RoleValue = Role;
void (undefined as unknown as RoleValue | undefined);
