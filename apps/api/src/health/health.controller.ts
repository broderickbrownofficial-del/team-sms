import { Controller, Get } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { EventsGateway } from "../events/events.gateway";

@Controller("health")
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: EventsGateway,
  ) {}

  @Get()
  async check(): Promise<{ ok: boolean; db: string; uptime: number; sockets: number }> {
    let db = "up";
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      db = "down";
    }
    return { ok: db === "up", db, uptime: Math.round(process.uptime()), sockets: this.gateway.clientCount() };
  }
}
