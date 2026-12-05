import { Module } from "@nestjs/common";
import { AuditService } from "./audit.service";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { SessionGuard } from "./session.guard";

@Module({
  controllers: [AuthController],
  providers: [AuthService, AuditService, SessionGuard],
  exports: [AuthService, AuditService, SessionGuard],
})
export class AuthModule {}
