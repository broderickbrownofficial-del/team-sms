/**
 * Contacts tests against a RUNNING API (docs/SPEC.md › Contacts):
 *   1. a 50,000-row import completes in the background and reports a summary;
 *   2. opted-out contacts are never returned by any send query;
 *   3. STOP opts out + archives, START re-subscribes, HELP auto-replies.
 *
 * Requires: API (DATABASE_URL + ENCRYPTION_KEY), worker (redis), seed + owner.
 */
import { createRequire } from "node:module";

const API = process.env.API_URL ?? "http://localhost:3000";
const OWNER = { email: "owner@example.com", password: process.env.OWNER_PASSWORD ?? "password123" };
const IMPORT_ROWS = Number(process.env.IMPORT_ROWS ?? 50_000);

// A tiny cookie jar: keeps the session + csrf cookies, echoes the csrf header.
const JAR = {};
function jarCookieHeader() {
  return Object.entries(JAR).map(([k, v]) => `${k}=${v}`).join("; ");
}
function jarFromResponse(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
  for (const line of raw) {
    const m = /^([^=;]+)=([^;]*)/.exec(line);
    if (m && m[1] === "sms_csrf") JAR[m[1]] = decodeURIComponent(m[2]);
  }
}

let failures = 0;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

const require = createRequire(new URL("../apps/api/package.json", import.meta.url));
const { Client: PgClient } = require("pg");

async function call(path, { method = "GET", body, cookie } = {}) {
  const mergedCookie = [cookie, JAR.sms_csrf ? `sms_csrf=${JAR.sms_csrf}` : ""].filter(Boolean).join("; ");
  const headers = { "content-type": "application/json", cookie: mergedCookie, ...(JAR.sms_csrf ? { "x-csrf-token": JAR.sms_csrf } : {}) };
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  jarFromResponse(res);
  const json = res.status === 204 ? null : await res.json().catch(() => null);
  const setCookie = res.headers.get("set-cookie") ?? "";
  const session = /sms_session=([^;]+)/.exec(setCookie)?.[1];
  return { status: res.status, json, sessionCookie: session ? `sms_session=${session}` : undefined };
}

async function login(email, password) {
  const started = await call("/api/v1/auth/sign-in", { method: "POST", body: { email, password } });
  const code = started.json?.codeHint;
  if (!code) return started;
  return call("/api/v1/auth/verify", { method: "POST", body: { email, code } });
}

function randomPhone(i) {
  // Valid US numbers (area code 201), unique per row. 555-range numbers are
  // rejected by libphonenumber as fictional.
  return `+1201${String(5550000 + i).slice(0, 7)}`;
}

async function main() {
  const owner = await login(OWNER.email, OWNER.password);
  check("owner signs in", owner.status === 200 && !!owner.sessionCookie, `got ${owner.status}`);
  const cookie = owner.sessionCookie;

  // ---------- 1. the 50,000-row import completes ----------
  const rows = Array.from({ length: IMPORT_ROWS }, (_, i) => ({
    name: `Import Person ${i}`,
    phone: randomPhone(i),
    custom: { state: "FL", batch: "50k" },
  }));
  // a few invalid + in-sheet duplicates mixed in, and two findable rows
  rows[5].phone = "not-a-phone";
  rows[6].phone = rows[7].phone; // duplicate in sheet
  rows[100].name = "Optout Unique 100";
  rows[101].name = "Optout Keep 101";

  const started = await call("/api/v1/contacts/import", { method: "POST", cookie, body: { rows } });
  check("import accepted → 200 with a job id", started.status === 200 && !!started.json?.jobId, `got ${started.status}`);

  const jobId = started.json?.jobId;
  const t0 = Date.now();
  let done = null;
  for (let i = 0; i < 240; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const status = await call(`/api/v1/contacts/import/${jobId}`, { cookie });
    if (status.json?.status === "DONE" || status.json?.status === "FAILED") { done = status.json; break; }
  }
  check("50k import completes in the background", done?.status === "DONE", `status=${done?.status} in ${Math.round((Date.now() - t0) / 1000)}s`);
  const s = done?.summary ?? {};
  check("summary: added ≈ rows minus invalid/dupes", s.added >= IMPORT_ROWS - 10 && s.invalid >= 1 && s.duplicates >= 1, JSON.stringify(s));
  const count = await call("/api/v1/contacts?pageSize=1", { cookie });
  check("contacts table holds the imported rows", count.json?.total >= IMPORT_ROWS - 10, `total=${count.json?.total}`);

  // ---------- 2. opted-out contacts never returned by any send query ----------
  const list = await call("/api/v1/lists", { method: "POST", cookie, body: { name: "Send query test" } });
  check("create list → 200", list.status === 200, `got ${list.status}`);
  const search = await call("/api/v1/contacts?search=Optout", { cookie });
  const target = (search.json?.items ?? []).find((c) => c.phone === randomPhone(100));
  const optedPhone = randomPhone(100);
  check("found the contact to opt out", !!target, `want ${optedPhone}`);
  if (target) {
    await call(`/api/v1/contacts/${target.id}`, { method: "PATCH", cookie, body: { blocked: false } });
  }
  // opt them out (as the manual opt-out would)
  await fetch(`${API}/api/v1/contacts/${target.id}`, {
    method: "PATCH", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ consentSource: "MANUAL" }),
  });
  const db = new PgClient({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(`UPDATE "Contact" SET "optedOutAt" = now(), "optOutKeyword" = 'STOP' WHERE id = $1`, [target.id]);
  await db.query(`INSERT INTO "ContactListEntry" ("contactId", "listId") VALUES ($1, $2) ON CONFLICT DO NOTHING`, [target.id, list.json.id]);
  // a second, not-opted-out contact in the list
  const keep = (await call("/api/v1/contacts?search=Optout", { cookie })).json.items.find((c) => c.phone === randomPhone(101));
  await db.query(`INSERT INTO "ContactListEntry" ("contactId", "listId") VALUES ($1, $2) ON CONFLICT DO NOTHING`, [keep.id, list.json.id]);
  await db.end();

  const preview = await call("/api/v1/bulk/preview", {
    method: "POST", cookie,
    body: { source: { kind: "list", listId: list.json.id }, duplicatesAllowed: false },
  });
  const returnedPhones = (preview.json?.recipients ?? []).map((r) => r.phone);
  check("send query excludes opted-out contacts", !returnedPhones.includes(randomPhone(100)), `phones=${returnedPhones.length}`);
  check("send query keeps the opted-in contact", returnedPhones.includes(randomPhone(101)));
  check("preview reports the opt-out removal", preview.json?.removed?.optedOut === 1, JSON.stringify(preview.json?.removed));

  // ---------- 3. keyword handling in the webhook processor ----------
  // a Twilio-signed inbound STOP — create a signed channel row like the channel tests do
  const crypto = await import("node:crypto");
  const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;
  function encryptSecret(plaintext) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(ENCRYPTION_KEY, "hex"), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${encrypted.toString("base64")}`;
  }
  const TOKEN = "AUTESTTOKEN1234567890abcdef";
  const CHANNEL_ID = "ch-contacts-test-" + crypto.randomUUID().slice(0, 8);
  const db2 = new PgClient({ connectionString: process.env.DATABASE_URL });
  await db2.connect();
  await db2.query(
    `INSERT INTO "Channel" (id, "workspaceId", type, name, number, "credentialsEnc", config, "updatedAt")
     VALUES ($1, 'ws-hq', 'SMS_TWILIO', 'Keyword channel', '+15550100999', $2, '{}', now())
     ON CONFLICT (id) DO NOTHING`,
    [CHANNEL_ID, encryptSecret(JSON.stringify({ accountSid: "AC" + "a".repeat(32), authToken: TOKEN }))],
  );
  await db2.end();

  const keywordPhone = randomPhone(200).replace("+", "");
  async function signedInbound(params) {
    const url = `${API}/api/v1/webhooks/twilio/${CHANNEL_ID}`;
    const sorted = Object.keys(params).sort().map((k) => `${k}${params[k]}`).join("");
    const sig = crypto.createHmac("sha1", TOKEN).update(`${url}${sorted}`).digest("base64");
    return fetch(url, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": sig },
      body: new URLSearchParams(params).toString(),
    }).then((r) => r.status);
  }
  const db3 = new PgClient({ connectionString: process.env.DATABASE_URL });
  await db3.connect();
  const poll = async (query, args, want, tries = 20) => {
    for (let i = 0; i < tries; i++) {
      await new Promise((r) => setTimeout(r, 500));
      const r = await db3.query(query, args);
      if (want(r.rows[0])) return r.rows[0];
    }
    return null;
  };

  // a normal inbound first — the keyword number gets a thread like a real contact
  const helloStatus = await signedInbound({ MessageSid: `SM_HELLO_${Date.now()}`, From: keywordPhone, To: "+15550100999", Body: "Hi, quick question" });
  check("inbound webhook accepted", helloStatus === 200, `got ${helloStatus}`);
  await new Promise((r) => setTimeout(r, 2500));
  const stopStatus = await signedInbound({ MessageSid: `SM_STOP_${Date.now()}`, From: keywordPhone, To: "+15550100999", Body: "STOP" });
  check("STOP webhook accepted", stopStatus === 200, `got ${stopStatus}`);
  const optRow = await poll(
    `SELECT "optOutKeyword" FROM "Contact" WHERE phone = $1`, ["+" + keywordPhone],
    (r) => r?.optOutKeyword === "STOP",
  );
  check("STOP opts the contact out", !!optRow);
  const archived = await poll(
    `SELECT c.status FROM "Conversation" c JOIN "Contact" ct ON ct.id = c."contactId" WHERE ct.phone = $1`, ["+" + keywordPhone],
    (r) => r?.status === "ARCHIVED",
  );
  check("opt-out archives the conversation", !!archived);

  const startStatus = await signedInbound({ MessageSid: `SM_START_${Date.now()}`, From: keywordPhone, To: "+15550100999", Body: "START" });
  check("START webhook accepted", startStatus === 200, `got ${startStatus}`);
  const resub = await poll(
    `SELECT "optOutKeyword" FROM "Contact" WHERE phone = $1`, ["+" + keywordPhone],
    (r) => r?.optOutKeyword === null,
  );
  check("START re-subscribes", !!resub);

  const helpStatus = await signedInbound({ MessageSid: `SM_HELP_${Date.now()}`, From: keywordPhone, To: "+15550100999", Body: "HELP" });
  check("HELP webhook accepted", helpStatus === 200, `got ${helpStatus}`);
  const helpReply = await poll(
    `SELECT m.body FROM "Message" m JOIN "Conversation" cv ON cv.id = m."conversationId" JOIN "Contact" ct ON ct.id = cv."contactId" WHERE ct.phone = $1 AND m.direction = 'OUTBOUND'`,
    ["+" + keywordPhone],
    (r) => r?.body?.includes("STOP"),
  );
  check("HELP auto-replies with opt-out instructions", !!helpReply);

  await db3.end();
  console.log(failures === 0 ? "CONTACT TESTS: all pass" : `CONTACT TESTS: ${failures} failure(s)`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
