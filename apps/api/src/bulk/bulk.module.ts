import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ContactsModule } from "../contacts/contacts.module";
import { BulkController } from "./bulk.controller";

@Module({
  imports: [AuthModule, ContactsModule],
  controllers: [BulkController],
})
export class BulkModule {}
