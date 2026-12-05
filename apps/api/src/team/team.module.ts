import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { InvitePublicController, TeamController } from "./team.controller";

@Module({
  imports: [AuthModule],
  controllers: [TeamController, InvitePublicController],
})
export class TeamModule {}
