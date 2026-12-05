import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { RequestWithUser, SessionGuard } from "../auth/session.guard";
import { BulkService } from "./bulk.service";

@UseGuards(SessionGuard)
@Controller("v1/bulk")
export class BulkController {
  constructor(private readonly bulk: BulkService) {}

  @Get("jobs")
  async listJobs(@Req() req: RequestWithUser) {
    return this.bulk.list(req.user.workspaceId);
  }

  @Post("jobs")
  @HttpCode(200)
  async createJob(
    @Req() req: RequestWithUser,
    @Body() body: {
      name?: string; via: string; body: string; mediaUrls?: string[]; duplicatesAllowed: boolean;
      schedule?: { at?: string | null; dripCount?: number | null; dripMinutes?: number | null; windowStart?: string | null; windowEnd?: string | null; windowOff?: boolean };
      recipients?: Array<{ phone: string; name?: string }>;
    },
  ) {
    return this.bulk.create(req.user, body);
  }

  @Get("jobs/:id")
  async getJob(@Req() req: RequestWithUser, @Param("id") id: string) {
    return this.bulk.row(req.user.workspaceId!, id);
  }

  @Post("jobs/:id/pause")
  @HttpCode(204)
  async pause(@Req() req: RequestWithUser, @Param("id") id: string) {
    await this.bulk.pause(req.user, id);
  }

  @Post("jobs/:id/resume")
  @HttpCode(204)
  async resume(@Req() req: RequestWithUser, @Param("id") id: string) {
    await this.bulk.resume(req.user, id);
  }

  @Post("jobs/:id/cancel")
  @HttpCode(204)
  async cancel(@Req() req: RequestWithUser, @Param("id") id: string) {
    await this.bulk.cancel(req.user, id);
  }

  @Get("jobs/:id/export")
  async exportFailures(@Req() req: RequestWithUser, @Param("id") id: string, @Res() res: Response) {
    const csv = await this.bulk.failuresCsv(req.user, id);
    res.setHeader("content-type", "text/csv");
    res.setHeader("content-disposition", `attachment; filename="campaign-${id}-failures.csv"`);
    res.send(csv);
  }

  @Post("preview")
  @HttpCode(200)
  async preview(
    @Req() req: RequestWithUser,
    @Body() body: {
      source: { kind: "file"; rows: Array<{ name?: string; phone: string }> } | { kind: "list"; listId: string } | { kind: "segment"; segmentId: string };
      duplicatesAllowed: boolean;
    },
  ) {
    return this.bulk.preview(req.user, body);
  }

  @Post("test")
  @HttpCode(204)
  async sendTest(@Req() req: RequestWithUser, @Body() body: { body: string; to: string }) {
    await this.bulk.sendTest(req.user, body);
  }
}
