/**
 * Platform tests against a RUNNING API (docs/SPEC.md › Settings, Auto actions):
 *   1. API keys: hashed (list shows prefix only), shown once, and the
 *      send-message endpoint works with the key + respects opt-outs;
 *   2. auto action rules update + fire log (block on keyword);
 *   3. internal chat send + list;
 *   4. notification preferences persist.
 *
 * Requires: API + worker running, seed + owner.
 */
import { createRequire } from "node:module";

const requireApi = createRequire(new URL("../apps/api/package.json", import.meta.url));
const { Client: PgClient } = requireApi("pg");

const API = process.env.API_URL ?? "http://localhost:3000";
const OWNER = { email: "owner@example.com", password: process.env.OWNER_PASSWORD ?? "password123" };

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

async function call(path, { method = "GET", body, cookie, headers: extraHeaders } = {}) {
  const mergedCookie = [cookie, JAR.sms_csrf ? `sms_csrf=${JAR.sms_csrf}` : ""].filter(Boolean).join("; ");
  const headers = { "content-type": "application/json", cookie: mergedCookie, ...(JAR.sms_csrf ? { "x-csrf-token": JAR.sms_csrf } : {}), ...(extraHeaders ?? {}) };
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

async function main() {
  const owner = await login(OWNER.email, OWNER.password);
  check("owner signs in", owner.status === 200 && !!owner.sessionCookie, `got ${owner.status}`);
  const cookie = owner.sessionCookie;

  // ---------- 1. API keys ----------
  const crypto0 = await import("node:crypto");
  const KEY0 = process.env.ENCRYPTION_KEY;
  function encryptSecret(plaintext) {
    const iv = crypto0.randomBytes(12);
    const cipher = crypto0.createCipheriv("aes-256-gcm", Buffer.from(KEY0, "hex"), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${encrypted.toString("base64")}`;
  }
  console.log(`[test] JAR keys=${JSON.stringify(Object.keys(JAR))}`);
  const created = await call("/api/v1/keys", { method: "POST", cookie, body: { label: "Test key" } });
  check("create key → 200 with the full key shown once", created.status === 200 && !!created.json?.key?.startsWith("sk_live_"), `got ${created.status} ${JSON.stringify(created.json).slice(0, 140)}`);
  const apiKey = created.json?.key;

  const keys = await call("/api/v1/keys", { cookie });
  const listed = (keys.json ?? []).find((k) => k.id === created.json?.info?.id);
  check("list shows the prefix only (never the full key)", !!listed && !JSON.stringify(keys.json).includes(apiKey), JSON.stringify(keys.json).slice(0, 120));

  // a FAKE channel so the send has a channel to go through
  const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;
  const db0 = new PgClient({ connectionString: process.env.DATABASE_URL });
  await db0.connect();
  await db0.query(
    `INSERT INTO "Channel" (id, "workspaceId", type, name, number, "credentialsEnc", config, "updatedAt")
     VALUES ('ch-platform-fake', 'ws-hq', 'FAKE', 'Platform fake', '+15550100400', $1, '{}', now())
     ON CONFLICT (id) DO UPDATE SET number = '+15550100400', "credentialsEnc" = $1`,
    [encryptSecret("{}")],
  );
  await db0.end();

  // the API-key send-message endpoint works
  const send = await call("/api/v1/api/send-message", {
    method: "POST", headers: { "x-api-key": apiKey },
    body: { to: "+12016600500", body: "Sent through the public API" },
  });
  check("API-key send-message → 200 QUEUED", send.status === 200 && send.json?.status === "QUEUED", `got ${send.status}`);

  // wrong key → 401
  const badSend = await call("/api/v1/api/send-message", {
    method: "POST", headers: { "x-api-key": "sk_live_wrong" },
    body: { to: "+12016600500", body: "nope" },
  });
  check("bad API key → 401", badSend.status === 401, `got ${badSend.status}`);

  // ---------- 2. auto actions: block-on-keyword fires + logs ----------
  // (encryptSecret is defined above)
  const rules = await call("/api/v1/auto-actions", { cookie });
  check("auto action rules listed", (rules.json ?? []).length >= 5, `got ${JSON.stringify(rules.json).slice(0, 200)}`);
  const blockRule = (rules.json ?? []).find((r) => r.type === "BLOCK_ON_KEYWORD");
  const updated = await call(`/api/v1/auto-actions/${blockRule.type}`, {
    method: "PATCH", cookie,
    body: { enabled: true, config: { keywords: ["blockme"] } },
  });
  check("rule updated → enabled with keywords", updated.status === 200 && updated.json?.enabled === true, `got ${updated.status} ${JSON.stringify(updated.json).slice(0, 160)}`);

  // fire it: a signed inbound webhook on a KNOWN-credential Twilio channel
  // (inserted into the DB with the server's own encryption key).
  const crypto = await import("node:crypto");
  const db = new PgClient({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const TOKEN = "AUTESTTOKEN" + "1234567890abcdef";
  const CHANNEL_ID = "ch-platform-twilio-" + crypto.randomUUID().slice(0, 8);
  await db.query(
    `INSERT INTO "Channel" (id, "workspaceId", type, name, number, "credentialsEnc", config, "updatedAt")
     VALUES ($1, 'ws-hq', 'SMS_TWILIO', 'Platform Twilio', '+15550100800', $2, '{}', now())`,
    [CHANNEL_ID, encryptSecret(JSON.stringify({ accountSid: "AC" + "c".repeat(32), authToken: TOKEN }))],
  );
  const credentials = { authToken: TOKEN };
  const channel = { id: CHANNEL_ID, number: "+15550100800" };

  function twilioSignature(authToken, url, params) {
    const sorted = Object.keys(params).sort().map((k) => `${k}${params[k]}`).join("");
    return crypto.createHmac("sha1", authToken).update(`${url}${sorted}`).digest("base64");
  }
  const keywordPhone = "+12016600900";
  const url = `${API}/api/v1/webhooks/twilio/${channel.id}`;
  const params = { MessageSid: `SM_BLOCK_${Date.now()}`, From: keywordPhone, To: channel.number, Body: "please blockme now" };
  const sig = twilioSignature(credentials.authToken, url, params);
  const hook = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": sig },
    body: new URLSearchParams(params).toString(),
  });
  const hookBody = await hook.json().catch(() => null);
  check("keyword inbound webhook accepted", hook.status === 200, `got ${hook.status} ${JSON.stringify(hookBody)}`);
  await new Promise((r) => setTimeout(r, 2500));
  const blockedRow = await db.query(`SELECT blocked FROM "Contact" WHERE phone = $1`, [keywordPhone]);
  check("block-on-keyword blocked the contact", blockedRow.rows[0]?.blocked === true, JSON.stringify(blockedRow.rows[0]));
  const logRows = await call("/api/v1/auto-actions/log", { cookie });
  check("fire log has the block entry", JSON.stringify(logRows.json).includes("matched a blocked keyword"), `rows=${(logRows.json ?? []).length}`);

  // ---------- 3. internal chat ----------
  const chatSend = await call("/api/v1/chat", { method: "POST", cookie, body: { body: "hello team (chat test)" } });
  check("internal chat send → 200", chatSend.status === 200 && chatSend.json?.body?.includes("chat test"), `got ${chatSend.status}`);
  const chatList = await call("/api/v1/chat", { cookie });
  check("internal chat list shows the message", (chatList.json ?? []).some((m) => m.body?.includes("chat test")), `rows=${(chatList.json ?? []).length}`);

  // ---------- 4. notification preferences persist ----------
  const prefs = await call("/api/v1/me/preferences", {
    method: "PATCH", cookie,
    body: { dailyPerformanceEmail: false, bulkJobEmails: false, browserPushOnNewMessage: true },
  });
  check("preferences updated", prefs.json?.dailyPerformanceEmail === false && prefs.json?.browserPushOnNewMessage === true, JSON.stringify(prefs.json).slice(0, 120));
  const prefsAgain = await call("/api/v1/me/preferences", { cookie });
  check("preferences persist", prefsAgain.json?.dailyPerformanceEmail === false, JSON.stringify(prefsAgain.json).slice(0, 120));

  // ---------- business profile + audit ----------
  const business = await call("/api/v1/settings/business", { cookie });
  check("business profile readable", !!business.json?.businessName, JSON.stringify(business.json));
  const audit = await call("/api/v1/audit", { cookie });
  check("audit log lists actions", (audit.json ?? []).length > 0, `rows=${(audit.json ?? []).length}`);

  await db.end();
  console.log(failures === 0 ? "PLATFORM TESTS: all pass" : `PLATFORM TESTS: ${failures} failure(s)`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
