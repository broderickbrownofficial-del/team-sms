/**
 * Bulk messaging tests against a RUNNING API (docs/SPEC.md › Bulk messaging):
 *   1. a campaign fans out one recipient per number, live progress, completes;
 *   2. KILL the worker mid-job, restart → no duplicates, the job completes;
 *   3. pause / resume / cancel change the fan-out;
 *   4. scheduling > 30 days ahead is rejected.
 *
 * Requires: API + worker (DATABASE_URL, ENCRYPTION_KEY, redis), seed + owner.
 */
import { createRequire } from "node:module";
import crypto from "node:crypto";

const requireApi = createRequire(new URL("../apps/api/package.json", import.meta.url));
const { Client: PgClient } = requireApi("pg");

const API = process.env.API_URL ?? "http://localhost:3000";
const OWNER = { email: "owner@example.com", password: process.env.OWNER_PASSWORD ?? "password123" };
const RECIPIENTS = Number(process.env.BULK_RECIPIENTS ?? 40);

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
    signal: AbortSignal.timeout(20_000),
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

function phone(i) {
  return `+1201${String(6600000 + i).slice(0, 7)}`;
}

// The test must NEVER hang the CI step: hard exit + a progress trace.
setTimeout(() => { console.error("[test] HARD TIMEOUT — the test overran 6 minutes"); process.exit(1); }, 6 * 60_000);

async function main() {
  const owner = await login(OWNER.email, OWNER.password);
  check("owner signs in", owner.status === 200 && !!owner.sessionCookie, `got ${owner.status}`);
  const cookie = owner.sessionCookie;

  // a FAKE channel so sends stay in-process (no real Twilio in CI)
  const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;
  function encryptSecret(plaintext) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", Buffer.from(ENCRYPTION_KEY, "hex"), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${encrypted.toString("base64")}`;
  }
  let db = new PgClient({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  await db.query(`UPDATE "Channel" SET number = NULL WHERE type = 'FAKE' AND "credentialsEnc" IS NULL`);
  await db.query(
    `INSERT INTO "Channel" (id, "workspaceId", type, name, number, "credentialsEnc", config, "updatedAt")
     VALUES ('ch-bulk-fake', 'ws-hq', 'FAKE', 'Bulk fake', '+15550100600', $1, '{}', now())
     ON CONFLICT (id) DO UPDATE SET number = '+15550100600', "credentialsEnc" = $1`,
    [encryptSecret("{}")],
  );
  await db.end();

  // import the recipients
  const rows = Array.from({ length: RECIPIENTS }, (_, i) => ({ name: `Bulk Person ${i}`, phone: phone(i) }));
  rows[3].phone = "bad-number"; // invalid
  rows[4].phone = rows[5].phone; // duplicate
  const imported = await call("/api/v1/contacts/import", { method: "POST", cookie, body: { rows } });
  check("recipients imported", imported.status === 200, `got ${imported.status}`);
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const st = await call(`/api/v1/contacts/import/${imported.json?.jobId}`, { cookie });
    if (st.json?.status === "DONE") break;
  }

  // ---------- 1+2. the campaign fans out; kill the worker mid-job ----------
  const created = await call("/api/v1/bulk/jobs", {
    method: "POST", cookie,
    body: {
      name: "Kill test",
      via: "NUMBER",
      body: "Bulk test message to {{CUSTOMER_NAME}}",
      duplicatesAllowed: false,
      schedule: { at: null, dripCount: null, dripMinutes: null, windowStart: null, windowEnd: null, windowOff: true },
      recipients: rows,
    },
  });
  check("campaign created → 200 RUNNING", created.status === 200 && created.json?.status === "RUNNING", `got ${created.status} ${JSON.stringify(created.json).slice(0, 200)}`);
  const jobId = created.json?.id;
  const recipientCount = created.json?.counts?.total ?? 0;
  check("one recipient per number (minus invalid+dup)", recipientCount === RECIPIENTS - 2, `total=${recipientCount}`);

  console.log(`[test] letting the worker process a few, then killing it…`);
  await new Promise((r) => setTimeout(r, 6000)); // ~6 sends at the 1s/channel gap
  // KILL the worker (SIGKILL) mid-job — by pid, recorded by the CI step.
  const workerPid = process.env.WORKER_PID_PATH ? (await import("node:fs")).readFileSync(process.env.WORKER_PID_PATH, "utf8").trim() : null;
  if (workerPid) {
    try { process.kill(Number(workerPid), "SIGKILL"); console.log("[test] worker KILLED mid-job (pid " + workerPid + ")"); } catch { console.log("[test] worker already stopped"); }
  } else {
    const { execSync } = await import("node:child_process");
    try { execSync("pkill -9 -f 'worker/dist/index.js' || true", { stdio: "ignore" }); console.log("[test] worker KILLED (pattern)"); } catch { console.log("[test] worker pattern-kill failed"); }
  }
  const midJob = await call(`/api/v1/bulk/jobs/${jobId}`, { cookie });
  const midCount = midJob.json?.counts?.sent ?? 0;
  console.log(`[test] killed with ${midCount}/${recipientCount} sent`);

  // RESTART the worker — jobs must survive
  const { spawn } = await import("node:child_process");
  const worker = spawn("node", ["apps/worker/dist/index.js"], {
    env: process.env, stdio: "ignore", detached: false,
  });
  console.log("[test] worker RESTARTED");

  // the job completes
  let final = null;
  for (let i = 0; i < 180; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const st = await call(`/api/v1/bulk/jobs/${jobId}`, { cookie });
    if (st.json?.status === "COMPLETED" || st.json?.status === "FAILED" || st.json?.status === "CANCELLED") { final = st.json; break; }
  }
  check("job completes after the worker restart", final?.status === "COMPLETED", `status=${final?.status}`);
  const sentCount = final?.counts?.sent ?? 0;
  check("all recipients sent exactly once", sentCount === recipientCount, `sent=${sentCount}/${recipientCount}`);

  // the pg client can drop across the kill/restart window — a closed pg Client
  // cannot revive, so replace it wholesale.
  async function q(sql, args) {
    for (let i = 0; i < 3; i++) {
      try {
        return await db.query(sql, args);
      } catch (e) {
        if (!String(e).includes("closed")) throw e;
        await new Promise((r) => setTimeout(r, 400));
        try { await db.end(); } catch { /* already closed */ }
        db = new PgClient({ connectionString: process.env.DATABASE_URL });
        await db.connect();
      }
    }
    throw new Error("db unreachable");
  }

  // no duplicates: every (jobId, phone) has ONE message; provider ids unique per phone
  const dupCheck = await q(
    `SELECT "to" AS phone, count(*)::int AS n FROM "Message" WHERE "bulkJobId" = $1 GROUP BY "to" HAVING count(*) > 1`,
    [jobId],
  );
  check("no duplicate messages per number", dupCheck.rows.length === 0, `dups=${dupCheck.rows.length}`);
  const progress = await call(`/api/v1/bulk/jobs/${jobId}`, { cookie });
  check("counts match the recipient rows", progress.json?.counts?.sent === (await q(`SELECT count(*)::int AS n FROM "BulkJobRecipient" WHERE "jobId" = $1 AND status = 'SENT'`, [jobId])).rows[0].n);
  await db.end();

  // ---------- 3. pause / resume / cancel ----------
  // The delivery window defers the sends (23:59 local is always later today),
  // so the campaign is deterministically RUNNING-but-waiting.
  const pauseRows = Array.from({ length: 10 }, (_, i) => ({ phone: phone(700 + i) }));
  const pausedJob = await call("/api/v1/bulk/jobs", {
    method: "POST", cookie,
    body: { name: "Pause test", via: "NUMBER", body: "pause test", duplicatesAllowed: false, schedule: { at: null, dripCount: null, dripMinutes: null, windowStart: "23:59", windowEnd: "23:59", windowOff: false }, recipients: pauseRows },
  });
  await new Promise((r) => setTimeout(r, 1500));
  await call(`/api/v1/bulk/jobs/${pausedJob.json?.id}/pause`, { method: "POST", cookie });
  const pausedState = await call(`/api/v1/bulk/jobs/${pausedJob.json?.id}`, { cookie });
  check("pause → PAUSED", pausedState.json?.status === "PAUSED", `got ${pausedState.json?.status}`);
  await call(`/api/v1/bulk/jobs/${pausedJob.json?.id}/resume`, { method: "POST", cookie });
  const resumed = await call(`/api/v1/bulk/jobs/${pausedJob.json?.id}`, { cookie });
  check("resume → RUNNING", resumed.json?.status === "RUNNING", `got ${resumed.json?.status}`);
  const cancel = await call(`/api/v1/bulk/jobs/${pausedJob.json?.id}/cancel`, { method: "POST", cookie });
  const cancelled = await call(`/api/v1/bulk/jobs/${pausedJob.json?.id}`, { cookie });
  check("cancel → CANCELLED", cancel.status === 204 && cancelled.json?.status === "CANCELLED", `got ${cancelled.json?.status}`);

  // ---------- 4. scheduling > 30 days rejected ----------
  console.log("[test] the 30-day schedule check…");
  const far = new Date(Date.now() + 40 * 86_400_000).toISOString();
  const tooFar = await call("/api/v1/bulk/jobs", {
    method: "POST", cookie,
    body: { name: "Far future", via: "NUMBER", body: "x", duplicatesAllowed: false, schedule: { at: far, dripCount: null, dripMinutes: null, windowStart: null, windowEnd: null, windowOff: true }, recipients: [{ phone: phone(800) }] },
  });
  check("schedule > 30 days → 400", tooFar.status === 400, `got ${tooFar.status}`);

  console.log(`[test] reached the end of main()`);
  console.log(failures === 0 ? "BULK TESTS: all pass" : `BULK TESTS: ${failures} failure(s)`);
  // The spawned worker's handles keep the loop alive — leave explicitly.
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
