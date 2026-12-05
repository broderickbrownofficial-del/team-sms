import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import argon2 from "@node-rs/argon2";

/**
 * `pnpm create-owner --email you@team.example --name "Your Name"`
 *
 * There is NO sign-up endpoint (docs/SPEC.md › Access): the first Owner (and
 * any replacement) is created by this CLI on the server. The CLI prints a
 * temporary password; the Owner changes it after the first sign-in.
 */

const prisma = new PrismaClient();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  const name = arg("name")?.trim();
  const workspaceName = arg("workspace")?.trim();
  if (!email || !/.+@.+\..+/.test(email)) fail("Usage: pnpm create-owner --email you@example.com --name \"Your Name\" [--workspace \"Textla HQ\"]");
  if (!name) fail("Usage: pnpm create-owner --email you@example.com --name \"Your Name\"");

  // --password overrides the generated one (CI / scripted setups).
  const givenPassword = arg("password");
  if (givenPassword !== undefined && givenPassword.length < 8) fail("The password must be at least 8 characters.");
  const temporaryPassword = givenPassword ?? (crypto.randomUUID().slice(0, 13) + "Aa1");
  const passwordHash = await argon2.hash(temporaryPassword);

  // The first Owner creates the initial workspace; later Owners join one that
  // exists (workspace management lives in the admin panel).
  let workspace = await prisma.workspace.findFirst({ orderBy: { createdAt: "asc" } });
  if (!workspace) {
    workspace = await prisma.workspace.create({
      data: {
        name: workspaceName ?? "Textla HQ",
        // A placeholder number — connect the real number in Settings › Number.
        number: "+10000000000",
        provider: "TWILIO",
      },
    });
    console.log(`workspace created: ${workspace.name} (${workspace.id})`);
  }

  const user = await prisma.user.upsert({
    where: { email },
    update: { role: "OWNER", status: "ACTIVE", workspaceId: workspace.id },
    create: {
      email,
      displayName: name,
      passwordHash,
      role: "OWNER",
      status: "ACTIVE",
      workspaceId: workspace.id,
    },
  });

  await prisma.membership.upsert({
    where: { userId: user.id },
    update: { role: "OWNER", status: "ACTIVE", workspaceId: workspace.id },
    create: { userId: user.id, workspaceId: workspace.id, role: "OWNER" },
  });

  await prisma.auditLog.create({
    data: {
      workspaceId: workspace.id,
      actorId: user.id,
      action: "owner-create",
      metadata: { detail: `${email} created as the Owner via create-owner CLI.` },
    },
  });

  console.log(`Owner ready: ${email} (workspace: ${workspace.name})`);
  console.log(`Temporary password: ${temporaryPassword}`);
  console.log("Sign in with it, then change it in Settings › My profile.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
