import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import type { ChannelProviderType } from "@sms/shared";
import { ChannelsService } from "./channels.service";
import { RequestWithUser, SessionGuard } from "../auth/session.guard";

@UseGuards(SessionGuard)
@Controller("api/v1/channels")
export class ChannelsController {
  constructor(private readonly channels: ChannelsService) {}

  private base(): string {
    // The webhook URLs we register on the provider must be publicly reachable.
    return process.env.PUBLIC_URL ?? process.env.WEB_URL ?? "http://localhost:3000";
  }

  @Get()
  async list(@Req() req: RequestWithUser) {
    return this.channels.list(req.user.workspaceId);
  }

  @Get("available-numbers")
  async availableNumbers(@Req() req: RequestWithUser, @Query("type") type: ChannelProviderType) {
    return this.channels.listAvailableNumbers(req.user, type ?? "SMS_TWILIO");
  }

  @Get(":id")
  async get(@Req() req: RequestWithUser, @Param("id") id: string) {
    return this.channels.get(req.user.workspaceId, id);
  }

  @Post()
  async connect(
    @Req() req: RequestWithUser,
    @Body() body: { type: ChannelProviderType; label?: string; accountSid?: string; authToken?: string; apiKey?: string; publicKey?: string; number?: string; messagingServiceSid?: string },
  ) {
    return this.channels.connect(req.user, body, this.base());
  }

  @Patch(":id")
  async updateDetails(
    @Req() req: RequestWithUser,
    @Param("id") id: string,
    @Body() body: { label?: string; number?: string },
  ) {
    return this.channels.updateDetails(req.user, id, body);
  }

  @Patch(":id/auth")
  async updateAuth(
    @Req() req: RequestWithUser,
    @Param("id") id: string,
    @Body() body: { accountSid?: string; authToken?: string; apiKey?: string; publicKey?: string },
  ) {
    return this.channels.updateAuth(req.user, id, body);
  }

  @Put(":id/call-forwarding")
  @HttpCode(204)
  async callForwarding(
    @Req() req: RequestWithUser,
    @Param("id") id: string,
    @Body() body: { number: string | null },
  ) {
    await this.channels.setCallForwarding(req.user, id, body.number);
  }

  @Put(":id/alphanumeric-sender")
  @HttpCode(204)
  async alphanumericSender(
    @Req() req: RequestWithUser,
    @Param("id") id: string,
    @Body() body: { sender: string | null },
  ) {
    await this.channels.setAlphanumericSender(req.user, id, body.sender);
  }

  @Delete(":id")
  @HttpCode(204)
  async delete(@Req() req: RequestWithUser, @Param("id") id: string, @Query("confirmNumber") confirmNumber?: string) {
    await this.channels.delete(req.user, id, confirmNumber);
  }
}
