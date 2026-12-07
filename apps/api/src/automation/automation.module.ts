import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ChannelsModule } from "../channels/channels.module";
import { AutomationController } from "./automation.controller";

@Module({
  imports: [AuthModule, ChannelsModule],
  controllers: [AutomationController],
})
export class AutomationModule {}
