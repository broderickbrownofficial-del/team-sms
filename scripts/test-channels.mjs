/**
 * Channels webhook tests against a RUNNING API (docs/SPEC.md › Channels):
 *   1. a bad provider signature is rejected (403) — nothing stored;
 *   2. a duplicate delivery is ignored — one event, one message;
 *   3. a status never moves backwards: delivered then sent stays delivered.
 *
 * Requires: the API running (DATABASE_URL + ENCRYPTION_KEY shared), the worker
 * running (redis), and a workspace + owner seeded.
 */
import crypto from "node:crypto";
import { createRequire } from "node:module";

// pg and @node-rs/argon2 are dependencies of the API app (pnpm resolves them there).
const apiRequire = createRequire(new URL("../apps/api/package.json", import.meta.url));
const PgClient = apiRequire("pg").Client;

const API = process.env.API_URL ?? "http://localhost:3000";
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;
if (!ENCRYPTION_KEY || ENCRYPTION_KEY.length !== 64) {
  console.error("ENCRYPTION_KEY (64 hex chars) is required — the same key the API uses.");
  process.exit(1);
}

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

function encryptSecret(plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(ENCRYPTION_KEY, "hex"), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

/** Twilio's signature: base64(HMAC-SHA1(authToken, url + sortedParams)). */
function twilioSignature(authToken, url, params) {
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}${params[k]}`)
    .join("");
  return crypto.createHmac("sha1", authToken).update(`${url}${sorted}`).digest("base64");
}

const TOKEN = "AUTESTTOKEN" + "1234567890abcdef";
const ACCOUNT_SID = "AC" + "a".repeat(32);
const CHANNEL_ID = "ch-test-" + crypto.randomUUID().slice(0, 8);
const NUMBER = "+15550100099";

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

async function postTwilioWebhook(channelId, params, { badSignature = false, status = false } = {}) {
  const url = `${API}/api/v1/webhooks/twilio/${status ? "status/" : ""}${channelId}`;
  const raw = new URLSearchParams(params).toString();
  const signature = badSignature
    ? "bad-signature-not-from-twilio="
    : twilioSignature(TOKEN, url, params);
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "x-twilio-signature": signature,
    },
    body: raw,
  });
  return res.status;
}

async function main() {
  const db = new PgClient({ connectionString: process.env.DATABASE_URL });
  await db.connect();

  // A Twilio channel with KNOWN credentials (encrypted with the server's key).
  await db.query(
    `INSERT INTO "Channel" (id, "workspaceId", type, name, number, "credentialsEnc", config, "updatedAt")
     VALUES ($1, $2, 'SMS_TWILIO', $3, $4, $5, '{}', now())
     ON CONFLICT (id) DO NOTHING`,
    [CHANNEL_ID, "ws-hq", "Test Twilio", NUMBER, encryptSecret(JSON.stringify({ accountSid: ACCOUNT_SID, authToken: TOKEN }))],
  );

  // 1. BAD SIGNATURE rejected: 403 and NOTHING stored.
  const bad = await postTwilioWebhook(CHANNEL_ID, {
    MessageSid: "SM_BAD_SIG", From: "+15551110001", To: NUMBER, Body: "forged", MessageStatus: "received",
  }, { badSignature: true });
  check("bad signature rejected → 403", bad === 403, `got ${bad}`);
  const badCount = await db.query(`SELECT count(*)::int AS n FROM "WebhookEvent" WHERE "channelId" = $1`, [CHANNEL_ID]);
  check("bad signature stores nothing", badCount.rows[0].n === 0, `rows=${badCount.rows[0].n}`);

  // 2. VALID signature accepted + DUPLICATE ignored.
  const inboundParams = {
    MessageSid: "SM_TEST_INBOUND", From: "+15551110002", To: NUMBER,
    Body: "hello from the webhook test", MessageStatus: "received",
  };
  const first = await postTwilioWebhook(CHANNEL_ID, inboundParams);
  check("valid signature accepted → 200", first === 200, `got ${first}`);
  const second = await postTwilioWebhook(CHANNEL_ID, inboundParams);
  check("duplicate delivery answered 200", second === 200, `got ${second}`);
  await new Promise((r) => setTimeout(r, 2000)); // worker processes
  const eventCount = await db.query(`SELECT count(*)::int AS n FROM "WebhookEvent" WHERE "providerEventId" LIKE $1`, ["SM_TEST_INBOUND%"]);
  check("duplicate ignored (one event row)", eventCount.rows[0].n === 1, `rows=${eventCount.rows[0].n}`);
  const msgCount = await db.query(`SELECT count(*)::int AS n FROM "Message" WHERE "providerMessageId" = $1`, ["SM_TEST_INBOUND"]);
  check("duplicate ignored (one message)", msgCount.rows[0].n === 1, `rows=${msgCount.rows[0].n}`);
  const conv = await db.query(
    `SELECT c.id FROM "Conversation" c JOIN "Message" m ON m."conversationId" = c.id WHERE m."providerMessageId" = $1`,
    ["SM_TEST_INBOUND"],
  );
  check("inbound created a conversation", conv.rows.length === 1);

  // 3. Status never moves backwards: delivered, then sent → stays delivered.
  await db.query(
    `INSERT INTO "Message" (id, "workspaceId", "conversationId", direction, status, body, "providerMessageId", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, 'OUTBOUND', 'SENT', 'outbound test', $4, now(), now())`,
    ["m-test-status", "ws-hq", conv.rows[0].id, "SM_TEST_STATUS"],
  );
  const delivered = await postTwilioWebhook(CHANNEL_ID, {
    MessageSid: "SM_TEST_STATUS", MessageStatus: "delivered", To: NUMBER,
  }, { status: true });
  check("delivered receipt accepted", delivered === 200, `got ${delivered}`);
  let afterDelivered = { rows: [{ status: "SENT" }] };
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 500));
    afterDelivered = await db.query(`SELECT status FROM "Message" WHERE "providerMessageId" = $1`, ["SM_TEST_STATUS"]);
    if (afterDelivered.rows[0]?.status === "DELIVERED") break;
  }
  check("message delivered", afterDelivered.rows[0]?.status === "DELIVERED", afterDelivered.rows[0]?.status);
  const sentLate = await postTwilioWebhook(CHANNEL_ID, {
    MessageSid: "SM_TEST_STATUS", MessageStatus: "sent", To: NUMBER,
  }, { status: true });
  check("late sent receipt accepted", sentLate === 200, `got ${sentLate}`);
  await new Promise((r) => setTimeout(r, 2000)); // give the worker a chance to (wrongly) process it
  const afterSent = await db.query(`SELECT status FROM "Message" WHERE "providerMessageId" = $1`, ["SM_TEST_STATUS"]);
  check("delivered then sent STAYS delivered", afterSent.rows[0]?.status === "DELIVERED", afterSent.rows[0]?.status);

  await db.end();
  console.log(failures === 0 ? "CHANNEL TESTS: all pass" : `CHANNEL TESTS: ${failures} failure(s)`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
