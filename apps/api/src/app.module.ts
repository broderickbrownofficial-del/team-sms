import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from "./auth/auth.module";
import { HealthModule } from "./health/health.module";
import { PrismaModule } from "./prisma/prisma.module";
import { ChannelsModule } from "./channels/channels.module";
import { BulkModule } from "./bulk/bulk.module";
import { EventsModule } from "./events/events.module";
import { ContactsModule } from "./contacts/contacts.module";
import { ConversationsModule } from "./conversations/conversations.module";
import { ProvidersModule } from "./providers/providers.module";
import { TeamModule } from "./team/team.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true }),
    PrismaModule,
    AuthModule,
    TeamModule,
    EventsModule,
    HealthModule,
    ProvidersModule,
    ChannelsModule,
    ContactsModule,
    ConversationsModule,
    BulkModule,
  ],
})
export class AppModule {}
