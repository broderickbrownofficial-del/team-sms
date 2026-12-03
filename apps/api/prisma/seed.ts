import { PrismaClient } from "@prisma/client";
import { ChannelType } from "@sms/shared";

const prisma = new PrismaClient();

const AUTO_ACTION_TYPES = [
  "AFTER_HOURS_REPLY",
  "AUTO_ARCHIVE_ON_OPTOUT",
  "BLOCK_ON_ERROR",
  "BLOCK_ON_KEYWORD",
  "MOVE_ON_REPLY",
  "FALLBACK_CHANNEL",
  "RECURRING_MESSAGING",
] as const;

async function main() {
  await prisma.settings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, businessName: "Our Team", timezone: "Asia/Karachi" },
  });

  for (const type of AUTO_ACTION_TYPES) {
    await prisma.autoAction.upsert({
      where: { type },
      update: {},
      create: { type, enabled: type === "AUTO_ARCHIVE_ON_OPTOUT" },
    });
  }

  await prisma.channel.upsert({
    where: { id: "00000000-0000-4000-8000-000000000001" },
    update: {},
    create: {
      id: "00000000-0000-4000-8000-000000000001",
      type: ChannelType.FAKE,
      name: "Local Fake Number",
      config: { from: "+10000000000" },
    },
  });

  const list = await prisma.list.upsert({
    where: { id: "00000000-0000-4000-8000-000000000002" },
    update: {},
    create: { id: "00000000-0000-4000-8000-000000000002", name: "Demo list" },
  });

  const contact = await prisma.contact.upsert({
    where: { phone: "+15550100001" },
    update: {},
    create: {
      phone: "+15550100001",
      firstName: "Demo",
      lastName: "Contact",
      consentSource: "MANUAL",
      consentAt: new Date(),
    },
  });

  await prisma.contactListEntry.upsert({
    where: { contactId_listId: { contactId: contact.id, listId: list.id } },
    update: {},
    create: { contactId: contact.id, listId: list.id },
  });

  console.log("Seed complete: settings, auto actions, FAKE channel, demo contact.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
