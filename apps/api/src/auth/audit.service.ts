import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";

/** Every sign-in, invite, failure and removal goes to the Audit log (SPEC › Access). */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async write(
    workspaceId: string | null,
    actorId: string | null,
    action: string,
    detail: string,
    meta: { targetType?: string; targetId?: string; ip?: string } = {},
  ): Promise<void> {
    this.logger.log(`${action}: ${detail}`);
    const data: Prisma.AuditLogUncheckedCreateInput = {
      action,
      metadata: { detail } as Prisma.InputJsonValue,
      workspaceId: workspaceId ?? undefined,
      actorId: actorId ?? undefined,
      targetType: meta.targetType,
      targetId: meta.targetId,
      ip: meta.ip,
    };
    await this.prisma.auditLog.create({ data }).catch(() => {});
  }
}
