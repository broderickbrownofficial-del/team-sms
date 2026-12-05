import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ChannelsModule } from "../channels/channels.module";
import { ContentController } from "./content.controller";
import { ConversationsController } from "./conversations.controller";
import { ConversationsService } from "./conversations.service";

@Module({
  imports: [AuthModule, ChannelsModule],
  controllers: [ConversationsController, ContentController],
  providers: [ConversationsService],
  exports: [ConversationsService],
})
export class ConversationsModule {}
