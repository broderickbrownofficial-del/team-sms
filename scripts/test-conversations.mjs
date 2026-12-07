/**
 * Conversations tests against a RUNNING API (docs/SPEC.md › Channels/Tech stack):
 *   1. two signed-in users' live sockets get the SAME new message event;
 *   2. an agent cannot read (or list) a channel they are not allowed on;
 *   3. scheduled compose creates a delayed job and appears in /compose/scheduled.
 *
 * Requires: API (DATABASE_URL + ENCRYPTION_KEY + redis), worker, seed + owner.
 */
import { createRequire } from "node:module";
import crypto from "node:crypto";

const require2 = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { io } = require2("socket.io-client");

const API = process.env.API_URL ?? "http://localhost:3000";
const OWNER = { email: "owner@example.com", password: process.env.OWNER_PASSWORD ?? "password123" };
const AGENT = { email: "dan@example.com", password: process.env.OWNER_PASSWORD ?? "password123" };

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

/** A socket client authenticated with the session cookie (node: polling keeps headers). */
function liveSocket(cookie) {
  return io(API, {
    withCredentials: true,
    transports: ["polling"],
    extraHeaders: { cookie },
  });
}

function waitForEvent(socket, event, timeoutMs = 10_000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no ${event} in ${timeoutMs}ms`)), timeoutMs);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

async function main() {
  // the owner + an agent (seeded logins, same workspace)
  const owner = await login(OWNER.email, OWNER.password);
  check("owner signs in", owner.status === 200 && !!owner.sessionCookie, `got ${owner.status}`);
  const agent = await login(AGENT.email, AGENT.password);
  check("agent signs in", agent.status === 200 && !!agent.sessionCookie, `got ${agent.status}`);

  // a conversation to talk in — make the FAKE channel the workspace's number
  // (the seed channel has no credentials, and real Twilio isn't reachable in CI)
  const requireApiEarly = createRequire(new URL("../apps/api/package.json", import.meta.url));
  const { Client: PgEarly } = requireApiEarly("pg");
  const EARLY_KEY = process.env.ENCRYPTION_KEY;
  function encryptSecretEarly(plaintext) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(EARLY_KEY, "hex"), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${encrypted.toString("base64")}`;
  }
  const dbEarly = new PgEarly({ connectionString: process.env.DATABASE_URL });
  await dbEarly.connect();
  await dbEarly.query(`UPDATE "Channel" SET number = NULL WHERE "credentialsEnc" IS NULL`);
  await dbEarly.query(
    `INSERT INTO "Channel" (id, "workspaceId", type, name, number, "credentialsEnc", config, "updatedAt")
     VALUES ('ch-fake-live', 'ws-hq', 'FAKE', 'Fake live', '+15550100700', $1, '{}', now())
     ON CONFLICT (id) DO UPDATE SET number = '+15550100700', "credentialsEnc" = $1`,
    [encryptSecretEarly("{}")],
  );
  await dbEarly.end();
  const sent = await call("/api/v1/compose", {
    method: "POST", cookie: owner.sessionCookie,
    body: { to: "+12015559001", name: "Live Test", body: "hello live world" },
  });
  check("compose send → 200", sent.status === 200 && !!sent.json?.conversationId, `got ${sent.status}`);
  const conversationId = sent.json?.conversationId;

  // ---------- 1. two browsers get the SAME new message live ----------
  const socketA = liveSocket(owner.sessionCookie);
  const socketB = liveSocket(agent.sessionCookie);
  const readyA = new Promise((r) => socketA.once("connect", r));
  const readyB = new Promise((r) => socketB.once("connect", r));
  socketA.connect();
  socketB.connect();
  const okA = await readyA.then(() => true).catch(() => false);
  const okB = await readyB.then(() => true).catch(() => false);
  check("both sockets connect", okA && okB);
  const healthNow = await call("/api/health");
  console.log(`DEBUG health.sockets=${healthNow.json?.sockets} (want 2)`);

  const eventA = waitForEvent(socketA, "message:new");
  const eventB = waitForEvent(socketB, "message:new");
  const reply = await call(`/api/v1/conversations/${conversationId}/messages`, {
    method: "POST", cookie: owner.sessionCookie, body: { body: "live to both browsers" },
  });
  check("reply created", reply.status === 200, `got ${reply.status}`);
  try {
    const [a, b] = await Promise.all([eventA, eventB]);
    check("two browsers get the same new message live", a?.message?.id === b?.message?.id && a?.message?.id === reply.json?.id, JSON.stringify({ a: a?.message?.id, b: b?.message?.id }));
  } catch (e) {
    check("two browsers get the same new message live", false, String(e).slice(0, 80));
  }

  // the outbound send goes through the queue → SENT with a provider sid
  let statusNow = "QUEUED";
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const conv = await call(`/api/v1/conversations/${conversationId}`, { cookie: owner.sessionCookie });
    const m = (conv.json?.messages ?? []).find((x) => x.id === reply.json?.id);
    statusNow = m?.status ?? "QUEUED";
    if (statusNow === "SENT") break;
  }
  check("outbound send processed through the queue → SENT", statusNow === "SENT", `status=${statusNow}`);

  // ---------- 2. an agent cannot read a channel they are not allowed on ----------
  const requireApi = createRequire(new URL("../apps/api/package.json", import.meta.url));
  const { Client: PgClient } = requireApi("pg");
  const db = new PgClient({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;
  function encryptSecret(plaintext) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(ENCRYPTION_KEY, "hex"), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${encrypted.toString("base64")}`;
  }
  const secretChannelId = "ch-agent-test-" + crypto.randomUUID().slice(0, 8);
  await db.query(
    `INSERT INTO "Channel" (id, "workspaceId", type, name, number, "credentialsEnc", config, "updatedAt")
     VALUES ($1, 'ws-hq', 'SMS_TWILIO', 'Secret line', '+15550100888', $2, '{}', now())
     ON CONFLICT (id) DO NOTHING`,
    [secretChannelId, encryptSecret(JSON.stringify({ accountSid: "AC" + "b".repeat(32), authToken: "SECRET" }))],
  );
  // agent's channel visibility BEFORE being added
  const agentChannels = await call("/api/v1/channels", { cookie: agent.sessionCookie });
  const seesSecretBefore = (agentChannels.json ?? []).some((c) => c.id === secretChannelId);
  check("agent does NOT see the channel they are not allowed on", !seesSecretBefore, `channels=${(agentChannels.json ?? []).length}`);
  const denied = await call(`/api/v1/channels/${secretChannelId}`, { cookie: agent.sessionCookie });
  check("agent cannot read the channel → 403/404", denied.status === 403 || denied.status === 404, `got ${denied.status}`);
  // grant + retry
  await db.query(`INSERT INTO "ChannelUser" ("channelId", "userId") VALUES ($1, (SELECT id FROM "User" WHERE email = $2)) ON CONFLICT DO NOTHING`, [secretChannelId, AGENT.email]);
  const allowed = await call(`/api/v1/channels/${secretChannelId}`, { cookie: agent.sessionCookie });
  check("allowed agent reads the channel", allowed.status === 200, `got ${allowed.status}`);
  await db.end();
  socketA.close();
  socketB.close();

  // ---------- 3. scheduled compose = a delayed job ----------
  const scheduledAt = new Date(Date.now() + 60 * 60_000).toISOString();
  const scheduled = await call("/api/v1/compose", {
    method: "POST", cookie: owner.sessionCookie,
    body: { to: "+12015559002", name: "Later Person", body: "later message", scheduledAt },
  });
  check("scheduled compose → 200 SCHEDULED", scheduled.status === 200 && scheduled.json?.status === "SCHEDULED", `got ${scheduled.status}`);
  const scheduledList = await call("/api/v1/compose/scheduled", { cookie: owner.sessionCookie });
  check("the scheduled message appears in /compose/scheduled", (scheduledList.json ?? []).some((m) => m.id === scheduled.json?.id), `rows=${(scheduledList.json ?? []).length}`);

  console.log(failures === 0 ? "CONVERSATION TESTS: all pass" : `CONVERSATION TESTS: ${failures} failure(s)`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
