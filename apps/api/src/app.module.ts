import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { AuthModule } from "./auth/auth.module";
import { AdminModule } from "./admin/admin.module";
import { AutomationModule } from "./automation/automation.module";
import { BulkModule } from "./bulk/bulk.module";
import { ChannelsModule } from "./channels/channels.module";
import { ContactsModule } from "./contacts/contacts.module";
import { ConversationsModule } from "./conversations/conversations.module";
import { EventsModule } from "./events/events.module";
import { HealthModule } from "./health/health.module";
import { PrismaModule } from "./prisma/prisma.module";
import { ProvidersModule } from "./providers/providers.module";
import { SettingsModule } from "./settings/settings.module";
import { TeamModule } from "./team/team.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true }),
    PrismaModule,
    AuthModule,
    TeamModule,
    ChannelsModule,
    ContactsModule,
    ConversationsModule,
    BulkModule,
    AdminModule,
    AutomationModule,
    SettingsModule,
    EventsModule,
    HealthModule,
    ProvidersModule,
  ],
})
export class AppModule {}
