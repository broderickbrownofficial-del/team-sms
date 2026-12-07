/**
 * Auth + team tests against a RUNNING API with a REAL database.
 * Required checks (docs/SPEC.md › Access):
 *   1. an uninvited email cannot log in (password or Google) — 401;
 *   2. an Admin cannot create an Admin — 403;
 *   3. a disabled user is kicked out — their session dies immediately.
 *
 * Run: DATABASE_URL=... node scripts/test-auth.mjs   (API running at API_URL)
 * The seed/create-owner must have run first (owner@example.com / password123).
 */
import { createRequire } from "node:module";
// pg is a dependency of the API app (pnpm resolves it there).
const require = createRequire(new URL("../apps/api/package.json", import.meta.url));
const { Client: PgClient } = require("pg");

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

async function call(path, { method = "GET", body, cookie } = {}) {
  const mergedCookie = [cookie, JAR.sms_csrf ? `sms_csrf=${JAR.sms_csrf}` : ""].filter(Boolean).join("; ");
  const headers = { "content-type": "application/json", cookie: mergedCookie, ...(JAR.sms_csrf ? { "x-csrf-token": JAR.sms_csrf } : {}) };
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  jarFromResponse(res);
  let json = null;
  if (res.status !== 204) json = await res.json().catch(() => null);
  const setCookie = res.headers.get("set-cookie") ?? "";
  const session = /sms_session=([^;]+)/.exec(setCookie)?.[1];
  return { status: res.status, json, sessionCookie: session ? `sms_session=${session}` : undefined };
}

async function login(email, password) {
  const started = await call("/api/v1/auth/sign-in", { method: "POST", body: { email, password } });
  if (started.status !== 200) return started;
  const code = started.json?.codeHint;
  if (!code) return { status: 500, json: { message: "no codeHint in test mode" } };
  return call("/api/v1/auth/verify", { method: "POST", body: { email, code } });
}

async function main() {
  // 0. the API is up
  const health = await call("/api/health");
  check("api is up", health.status === 200 && health.json?.ok === true, JSON.stringify(health.json));

  // 1. an UNINVITED email cannot log in — password or Google — generic 401
  const pw = await call("/api/v1/auth/sign-in", { method: "POST", body: { email: "uninvited@example.com", password: "whatever123" } });
  check("uninvited password sign-in → 401", pw.status === 401, `got ${pw.status}`);
  const goog = await call("/api/v1/auth/google", { method: "POST", body: { email: "uninvited@example.com" } });
  check("uninvited Google sign-in → 401", goog.status === 401, `got ${goog.status}`);

  // 2. the Owner signs in and invites an ADMIN
  const owner = await login(OWNER.email, OWNER.password);
  check("owner signs in", owner.status === 200 && !!owner.sessionCookie, `got ${owner.status}`);

  const invite = await call("/api/v1/team/invite", {
    method: "POST", cookie: owner.sessionCookie, body: { email: "admin@example.com", role: "ADMIN" },
  });
  check("owner invites an Admin → 200", invite.status === 200 && invite.json?.role === "ADMIN", `got ${invite.status}`);

  // the accept token only exists in the DB (it went out "by email")
  const db = new PgClient({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const tokenRow = await db.query(`SELECT "tokenHash" FROM "Invite" WHERE email = $1 AND status = 'PENDING'`, ["admin@example.com"]);
  const token = tokenRow.rows[0]?.tokenHash;
  check("invite row exists with a token", !!token);

  if (token) {
    const byToken = await call(`/api/v1/invites/by-token/${token}`);
    check("invite by token works", byToken.json?.email === "admin@example.com");
    const accept = await call("/api/v1/invites/accept", { method: "POST", body: { token, password: "password123" } });
    check("accept invite → 204", accept.status === 204, `got ${accept.status}`);
    const reuse = await call("/api/v1/invites/accept", { method: "POST", body: { token, password: "password123" } });
    check("invite is single-use", reuse.status === 404, `got ${reuse.status}`);
  }
  await db.end();

  // the invited Admin signs in
  const admin = await login("admin@example.com", "password123");
  check("admin signs in", admin.status === 200 && !!admin.sessionCookie, `got ${admin.status}`);

  // 3. an Admin CANNOT create an Admin → 403
  const adminInvite = await call("/api/v1/team/invite", {
    method: "POST", cookie: admin.sessionCookie, body: { email: "sneaky-admin@example.com", role: "ADMIN" },
  });
  check("admin cannot create an Admin → 403", adminInvite.status === 403, `got ${adminInvite.status}`);

  // 4. the Owner disables the Admin → kicked out immediately
  const team = await call("/api/v1/team", { cookie: owner.sessionCookie });
  const adminRow = (team.json ?? []).find((m) => m.user?.email === "admin@example.com");
  check("owner sees the admin in the team list", !!adminRow);
  if (adminRow) {
    const disable = await call(`/api/v1/team/${adminRow.user.id}/status`, {
      method: "PATCH", cookie: owner.sessionCookie, body: { disabled: true },
    });
    check("owner disables the admin → 204", disable.status === 204, `got ${disable.status}`);
    const kicked = await call("/api/v1/me", { cookie: admin.sessionCookie });
    check("disabled user is kicked out (me → null)", kicked.json === null, `got ${JSON.stringify(kicked.json)}`);
  }

  // 5. 5 wrong codes → 423 locked
  for (let i = 0; i < 5; i++) {
    await call("/api/v1/auth/sign-in", { method: "POST", body: { email: OWNER.email, password: OWNER.password } });
    await call("/api/v1/auth/verify", { method: "POST", body: { email: OWNER.email, code: "000000" } });
  }
  const locked = await call("/api/v1/auth/verify", { method: "POST", body: { email: OWNER.email, code: "000000" } });
  check("5 wrong codes → 423 locked", locked.status === 423, `got ${locked.status}`);

  console.log(failures === 0 ? "AUTH TESTS: all pass" : `AUTH TESTS: ${failures} failure(s)`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
