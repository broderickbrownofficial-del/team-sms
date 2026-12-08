/**
 * Admin dashboard tests against a RUNNING API (docs/SPEC.md › Admin dashboard):
 *   1. only Owner/Admin may open it (Agents → 403);
 *   2. totals = sum of the numbers rows = sum of the team rows;
 *   3. the daily-stat rows exist (the 5-min BullMQ refresher);
 *   4. presence arrives from Socket.IO.
 *
 * Requires: API + worker, seed + owner.
 */
import { createRequire } from "node:module";

const requireApi = createRequire(new URL("../apps/api/package.json", import.meta.url));
const { Client: PgClient } = requireApi("pg");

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

async function main() {
  const owner = await login(OWNER.email, OWNER.password);
  check("owner signs in", owner.status === 200 && !!owner.sessionCookie, `got ${owner.status}`);
  const agent = await login(AGENT.email, AGENT.password);
  check("agent signs in", agent.status === 200 && !!agent.sessionCookie, `got ${agent.status}`);

  // 1. only Owner/Admin may open the admin panel (Agent → 403)
  const denied = await call("/api/v1/admin/overview", { cookie: agent.sessionCookie });
  check("agent blocked from the admin overview → 403", denied.status === 403, `got ${denied.status}`);

  const cookie = owner.sessionCookie;
  // a FAKE channel so compose/campaign sends stay in-process
  const crypto2 = await import("node:crypto");
  const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;
  function encryptSecret(plaintext) {
    const iv = crypto2.randomBytes(12);
    const cipher = crypto2.createCipheriv("aes-256-gcm", Buffer.from(ENCRYPTION_KEY, "hex"), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${encrypted.toString("base64")}`;
  }
  const dbSetup = new PgClient({ connectionString: process.env.DATABASE_URL });
  await dbSetup.connect();
  await dbSetup.query(
    `INSERT INTO "Channel" (id, "workspaceId", type, name, number, "credentialsEnc", config, "updatedAt")
     VALUES ('ch-admin-fake', 'ws-hq', 'FAKE', 'Admin fake', '+15550100500', $1, '{}', now())
     ON CONFLICT (id) DO UPDATE SET number = '+15550100500', "credentialsEnc" = $1`,
    [encryptSecret("{}")],
  );
  await dbSetup.end();
  // seed data through the API: a compose + a campaign so the rows exist
  const send1 = await call("/api/v1/compose", { method: "POST", cookie, body: { to: "+12016600700", name: "Admin One", body: "admin overview seed 1" } });
  const send2 = await call("/api/v1/compose", { method: "POST", cookie, body: { to: "+12016600701", name: "Admin Two", body: "admin overview seed 2" } });
  const campaign = await call("/api/v1/bulk/jobs", {
    method: "POST", cookie,
    body: { name: "Overview campaign", via: "NUMBER", body: "overview campaign", duplicatesAllowed: false, schedule: { at: null, dripCount: null, dripMinutes: null, windowStart: null, windowEnd: null, windowOff: true }, recipients: [{ phone: "+12016600702", name: "Admin Three" }, { phone: "+12016600703", name: "Admin Four" }] },
  });
  check("seed sends ran", send1.status === 200 && send2.status === 200 && campaign.status === 200);

  // wait for the campaign to complete + the 5-min DailyStat refresher to run once
  let campaignDone = false;
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const st = await call(`/api/v1/bulk/jobs/${campaign.json?.id}`, { cookie });
    if (st.json?.status === "COMPLETED") { campaignDone = true; break; }
  }
  check("the campaign completed", campaignDone);
  // force-refresh the daily stats by triggering the worker's refresher through the repeatable job (waits up to 5 min) — poll the stat rows via the overview's perDay
  let overview = null;
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    overview = (await call("/api/v1/admin/overview?days=30", { cookie })).json;
    if ((overview?.perDay ?? []).length > 0) break;
  }
  console.log(`[test] overview.totals=${JSON.stringify(overview?.totals)}`);

  // 2. totals = sum(numbers.sent) = sum(team.sent)
  const sumNumbers = overview.numbers.reduce((n, r) => n + r.sent, 0);
  const sumTeam = overview.team.reduce((n, r) => n + r.sent, 0);
  check("totals = sum of the numbers rows", overview.totals.sent === sumNumbers, `totals=${overview.totals.sent} numbers=${sumNumbers}`);
  check("totals = sum of the team rows", overview.totals.sent === sumTeam, `team=${sumTeam}`);
  check("numbers rows exist", overview.numbers.length >= 1);
  check("team rows exist", overview.team.length >= 1);
  check("the daily chart rows exist (5-min refresher)", (overview.perDay ?? []).length > 0, `perDay=${(overview.perDay ?? []).length}`);

  // 3. presence from Socket.IO (the owner has no socket here → offline/away is fine; just the shape)
  const teamRow = overview.team[0];
  check("team rows carry presence from Socket.IO", ["online", "away", "offline"].includes(teamRow.presence), teamRow.presence);

  // 4. memberships + opt-out counts + audit across workspaces
  const memberships = await call("/api/v1/admin/memberships", { cookie });
  check("admin memberships across workspaces", (memberships.json ?? []).length >= 1);
  const optOuts = await call("/api/v1/admin/opt-outs", { cookie });
  check("opt-out counts (privacy: no phones)", Array.isArray(optOuts.json) && !JSON.stringify(optOuts.json).includes("+1"), `rows=${(optOuts.json ?? []).length}`);
  const audit = await call("/api/v1/admin/audit", { cookie });
  check("audit log across workspaces", (audit.json ?? []).length >= 1);

  // workspaces (Owner-only)
  const asOwner = await call("/api/v1/admin/workspaces", { method: "POST", cookie, body: { name: "Overview WS", provider: "TWILIO", number: "+12016600999" } });
  check("owner creates a workspace", asOwner.status === 200 || asOwner.status === 201, `got ${asOwner.status}`);
  const asAgent = await fetch(`${API}/api/v1/admin/workspaces`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: agent.sessionCookie },
    body: JSON.stringify({ name: "Agent WS", provider: "TWILIO", number: "+12016600998" }),
  });
  check("agent cannot create a workspace → 403", asAgent.status === 403, `got ${asAgent.status}`);

  console.log(failures === 0 ? "ADMIN TESTS: all pass" : `ADMIN TESTS: ${failures} failure(s)`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
