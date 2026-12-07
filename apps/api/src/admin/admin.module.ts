import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ChannelsModule } from "../channels/channels.module";
import { AdminController } from "./admin.controller";

@Module({
  imports: [AuthModule, ChannelsModule],
  controllers: [AdminController],
})
export class AdminModule {}
