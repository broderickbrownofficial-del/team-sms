import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ProvidersModule } from "../providers/providers.module";
import { ChannelsController } from "./channels.controller";
import { ChannelsService } from "./channels.service";
import { QueueService } from "./queue.service";
import { WebhookController } from "./webhook.controller";

@Module({
  imports: [AuthModule, ProvidersModule],
  controllers: [ChannelsController, WebhookController],
  providers: [ChannelsService, QueueService],
  exports: [QueueService],
})
export class ChannelsModule {}
