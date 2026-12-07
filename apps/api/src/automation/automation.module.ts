import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ChannelsModule } from "../channels/channels.module";
import { ApiSendController, AutomationController } from "./automation.controller";

@Module({
  imports: [AuthModule, ChannelsModule],
  controllers: [AutomationController, ApiSendController],
})
export class AutomationModule {}
