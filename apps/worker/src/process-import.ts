import { PrismaClient } from "@prisma/client";
import IORedis from "ioredis";
import type { Redis } from "ioredis";
import { parsePhoneNumberWithError } from "libphonenumber-js";

/**
 * Contact-import processor (docs/SPEC.md › Contacts): stream the uploaded
 * rows, normalise every number to E.164 with libphonenumber, dedupe in-batch
 * and against the workspace, count opted-out, and upsert in batches. Progress
 * is published on redis so the API's Socket.IO gateway can stream it to the
 * Contacts screen.
 */

const prisma = new PrismaClient();

const BATCH = 1000;
const PROGRESS_EVERY = 500;

let redis: Redis | null = null;
function publisher(): Redis {
  if (!redis) {
    redis = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      maxRetriesPerRequest: null,
      lazyConnect: true,
    });
    redis.connect().catch(() => {});
  }
  return redis;
}

async function publish(workspaceId: string, event: string, data: unknown): Promise<void> {
  try {
    await publisher().publish("ws-events", JSON.stringify({ workspaceId, event, data }));
  } catch {
    /* progress is best-effort */
  }
}

export async function processImportJob(importJobId: string): Promise<void> {
  const job = await prisma.importJob.findUnique({ where: { id: importJobId } });
  if (!job || job.status === "DONE" || job.status === "FAILED") return;
  const workspaceId = job.workspaceId;
  const rows = ((job.payload as { rows?: Array<{ name?: string; phone: string; custom?: Record<string, string> }> })?.rows ?? []);
  await prisma.importJob.update({ where: { id: job.id }, data: { status: "RUNNING", total: rows.length } });

  let processed = 0;
  let added = 0;
  let updated = 0;
  let duplicates = 0;
  let invalid = 0;
  let optedOut = 0;
  const seen = new Set<string>();
  const touchedIds: string[] = [];

  // Preload existing phones for the whole workspace once (dupes + updates).
  const existingContacts = new Map<string, { id: string; optedOut: boolean }>();
  const existingRows = await prisma.contact.findMany({
    where: { workspaceId },
    select: { id: true, phone: true, optedOutAt: true },
  });
  for (const c of existingRows) {
    existingContacts.set(c.phone, { id: c.id, optedOut: c.optedOutAt !== null });
  }

  let batch: Array<{ name: string | null; phoneE164: string; custom: Record<string, string> }> = [];

  async function flush() {
    if (batch.length === 0) return;
    const toCreate = batch.filter((r) => !existingContacts.has(r.phoneE164));
    const toUpdate = batch.filter((r) => existingContacts.has(r.phoneE164));

    if (toCreate.length > 0) {
      const created = await prisma.contact.createMany({
        data: toCreate.map((r) => ({
          workspaceId,
          phone: r.phoneE164,
          firstName: r.name?.split(" ")[0] ?? null,
          lastName: r.name?.split(" ").slice(1).join(" ") || null,
          customFields: r.custom,
          consentSource: "IMPORT" as const,
          consentAt: new Date(),
        })),
        skipDuplicates: true,
      });
      added += created.count;
      const createdRows = await prisma.contact.findMany({
        where: { workspaceId, phone: { in: toCreate.map((r) => r.phoneE164) } },
        select: { id: true, phone: true },
      });
      for (const row of createdRows) {
        existingContacts.set(row.phone, { id: row.id, optedOut: false });
        touchedIds.push(row.id);
      }
    }
    for (const r of toUpdate) {
      const existing = existingContacts.get(r.phoneE164);
      if (existing) touchedIds.push(existing.id);
      if (r.name) {
        await prisma.contact.updateMany({
          where: { workspaceId, phone: r.phoneE164, firstName: null },
          data: { firstName: r.name.split(" ")[0] ?? null, lastName: r.name.split(" ").slice(1).join(" ") || null },
        });
      }
    }
    updated += toUpdate.length;
    batch = [];
  }

  for (const row of rows) {
    // E.164 via libphonenumber (docs/SPEC.md › import).
    let e164: string | null = null;
    try {
      const parsed = parsePhoneNumberWithError(row.phone, "US");
      e164 = parsed.isValid() ? parsed.number : null;
    } catch {
      e164 = null;
    }
    if (!e164) {
      invalid += 1;
    } else if (seen.has(e164)) {
      duplicates += 1;
    } else {
      seen.add(e164);
      if (existingContacts.get(e164)?.optedOut) optedOut += 1; // imported, never bulk-messaged
      batch.push({ name: row.name ?? null, phoneE164: e164, custom: row.custom ?? {} });
      if (batch.length >= BATCH) await flush();
    }
    processed += 1;
    if (processed % PROGRESS_EVERY === 0) {
      await prisma.importJob.update({
        where: { id: job.id },
        data: { processed, added, updated, duplicates, invalid, optedOut },
      });
      await publish(workspaceId, "import:progress", {
        jobId: job.id, processed, total: rows.length, added, duplicates, invalid, optedOut,
      });
    }
  }
  await flush();

  await prisma.importJob.update({
    where: { id: job.id },
    data: {
      status: "DONE",
      processed,
      total: rows.length,
      added,
      updated,
      duplicates,
      invalid,
      optedOut,
      finishedAt: new Date(),
    },
  });
  if (job.listId) {
    for (let i = 0; i < touchedIds.length; i += 5000) {
      await prisma.contactListEntry.createMany({
        data: touchedIds.slice(i, i + 5000).map((contactId) => ({ contactId, listId: job.listId! })),
        skipDuplicates: true,
      });
    }
  }
  await publish(workspaceId, "import:done", {
    jobId: job.id,
    summary: { processed, total: rows.length, added, updated, duplicates, invalid, optedOut, finishedAt: new Date().toISOString() },
  });
}

if (require.main === module) {
  const id = process.argv[2];
  if (!id) {
    console.error("usage: node process-import.js <importJobId>");
    process.exit(1);
  }
  processImportJob(id)
    .then(() => {
      console.log("import done", id);
      return prisma.$disconnect();
    })
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
