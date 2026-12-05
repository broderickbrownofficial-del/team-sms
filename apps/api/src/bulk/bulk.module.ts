import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { ContactsModule } from "../contacts/contacts.module";
import { BulkController } from "./bulk.controller";
import { BulkService } from "./bulk.service";

@Module({
  imports: [AuthModule, ContactsModule],
  controllers: [BulkController],
  providers: [BulkService],
  exports: [BulkService],
})
export class BulkModule {}
