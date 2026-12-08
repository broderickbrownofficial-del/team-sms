import { PrismaClient } from "@prisma/client";
// The SAME fake data the frontend mocks serve (docs/SPEC.md › F8h): one
// workspace, the team logins, the connected number channel — no demo contacts,
// conversations or campaigns. Everything else is created in the app.
import { seed } from "@sms/mock";

const prisma = new PrismaClient();

/** The shared provider types map 1:1 onto the Prisma ChannelType enum. */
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

  // Partitions: default auto actions per workspace. The content tables
  // (contacts, conversations, messages, campaigns, channels, …) start EMPTY —
  // the Owner connects their own number in the Channels screen.
  for (const part of seed.partitions) {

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
    `Seeded ${seed.workspaces.length} workspace(s), ${seed.users.length} logins. Channels, contacts and conversations start empty — connect your number in the Channels screen.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
