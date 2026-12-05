import { PrismaClient, ChannelType } from "@prisma/client";
import { type ChannelProviderType } from "@sms/shared";
// The SAME fake data the frontend mocks serve (docs/SPEC.md › F8h): one
// workspace, the team logins, the connected number channel — no demo contacts,
// conversations or campaigns. Everything else is created in the app.
import { seed } from "@sms/mock";

const prisma = new PrismaClient();

/** The shared provider types map 1:1 onto the Prisma ChannelType enum. */
function providerTypeToChannelType(type: ChannelProviderType): ChannelType {
  switch (type) {
    case "SMS_TWILIO":
      return ChannelType.SMS_TWILIO;
    case "SMS_TELNYX":
      return ChannelType.SMS_TELNYX;
    case "SMS_SIGNALHOUSE":
      return ChannelType.SMS_SIGNALHOUSE;
    case "SMS_TWILIO_MESSAGING_SERVICE":
      return ChannelType.SMS_TWILIO_MESSAGING_SERVICE;
  }
}

async function main() {
  // Workspaces (one sending number + optional bulk Messaging Service each).
  for (const ws of seed.workspaces) {
    await prisma.workspace.upsert({
      where: { id: ws.id },
      update: {
        name: ws.name,
        number: ws.number,
        provider: ws.provider,
        bulkServiceSid: ws.bulkService ?? null,
        registrationStatus: ws.registrationStatus,
      },
      create: {
        id: ws.id,
        name: ws.name,
        number: ws.number,
        provider: ws.provider,
        bulkServiceSid: ws.bulkService ?? null,
        registrationStatus: ws.registrationStatus,
      },
    });
  }

  // Users — each login belongs to exactly ONE workspace — plus their Membership.
  for (const u of seed.users) {
    await prisma.user.upsert({
      where: { id: u.id },
      update: {
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        status: u.status,
        workspaceId: u.workspaceId,
        signature: u.signature,
      },
      create: {
        id: u.id,
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        status: u.status,
        workspaceId: u.workspaceId,
        signature: u.signature,
        lastSignInAt: u.lastSignInAt ? new Date(u.lastSignInAt) : null,
        createdAt: new Date(u.createdAt),
      },
    });
    if (u.workspaceId) {
      await prisma.membership.upsert({
        where: { userId: u.id },
        update: { workspaceId: u.workspaceId, role: u.role },
        create: { userId: u.id, workspaceId: u.workspaceId, role: u.role },
      });
    }
  }

  // Partitions: channels + default auto actions per workspace. The content
  // tables (contacts, conversations, messages, campaigns, …) start EMPTY —
  // the team creates their data in the app.
  for (const part of seed.partitions) {
    for (const ch of part.channels) {
      await prisma.channel.upsert({
        where: { id: ch.id },
        update: {
          name: ch.label,
          number: ch.number,
          messagingServiceSid: ch.messagingServiceSid,
          registrationStatus: "UNKNOWN",
        },
        create: {
          id: ch.id,
          workspaceId: part.workspace.id,
          type: providerTypeToChannelType(ch.type),
          name: ch.label,
          number: ch.number,
          messagingServiceSid: ch.messagingServiceSid,
          registrationStatus: "UNKNOWN",
          createdAt: new Date(ch.createdAt),
        },
      });
    }

    for (const rule of part.autoActions) {
      await prisma.autoAction.upsert({
        where: { workspaceId_type: { workspaceId: part.workspace.id, type: rule.type } },
        update: { enabled: rule.enabled, config: rule.config as object },
        create: {
          workspaceId: part.workspace.id,
          type: rule.type,
          enabled: rule.enabled,
          config: rule.config as object,
        },
      });
    }

    await prisma.workspaceSettings.upsert({
      where: { workspaceId: part.workspace.id },
      update: { businessName: part.workspace.name },
      create: { workspaceId: part.workspace.id, businessName: part.workspace.name },
    });
  }

  console.log(
    `Seeded ${seed.workspaces.length} workspace(s), ${seed.users.length} logins, ` +
      `${seed.partitions.reduce((n, p) => n + p.channels.length, 0)} channel(s). Content tables start empty.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
