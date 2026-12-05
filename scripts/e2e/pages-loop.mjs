/**
 * Pages-mode smoke test (the F9c regression): load the four entry URLs signed
 * OUT and signed IN, wait 10 s, and fail if the URL changes more than once or
 * any interstitial text appears.
 *
 * Run:  pnpm test:e2e        (builds the pages export, serves it, runs this)
 */
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const PORT = process.env.E2E_PORT ?? "4173";
const BASE = `http://localhost:${PORT}/team-sms`;
const INTERSTITIAL = ["Taking you to", "Opening the workspace", "404.html"];

function startServer() {
  const proc = spawn("node", ["scripts/gh-serve.mjs", "site-out", "team-sms", PORT], { stdio: "pipe" });
  proc.stdout.on("data", () => {});
  proc.stderr.on("data", (d) => process.stderr.write(d));
  return proc;
}

async function main() {
  const server = startServer();
  try {
    // wait for the server
    for (let i = 0; i < 40; i++) {
      const ok = await fetch(`${BASE}/login/`).then((r) => r.ok).catch(() => false);
      if (ok) break;
      await sleep(250);
    }

    const browser = await chromium.launch();
    let failures = 0;

    async function watch(label, path, signedIn) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      let last = null;
      let started = false;
      let changes = 0;
      const trail = [];
      page.on("framenavigated", (f) => {
        if (f !== page.mainFrame()) return;
        const u = f.url().replace(/\/$/, "");
        if (!started) return;
        if (u !== last) { changes++; trail.push(u); last = u; }
      });
      await page.goto(`${BASE}${path}`, { waitUntil: "load" });
      started = true;
      last = page.url().replace(/\/$/, "");
      await page.waitForTimeout(10_000);
      const body = ((await page.textContent("body").catch(() => "")) || "").replace(/\s+/g, " ");
      const finalUrl = page.url();
      const interstitials = INTERSTITIAL.filter((t) => body.toLowerCase().includes(t.toLowerCase()));
      let verdict = "PASS";
      if (changes > 1) verdict = `FAIL: url changed ${changes}x (${trail.join(" -> ")})`;
      else if (interstitials.length) verdict = `FAIL: interstitial text: ${interstitials.join(", ")}`;
      else if (signedIn && path !== "/login/" && finalUrl.includes("/login")) verdict = "FAIL: bounced to login";
      else if (!signedIn && path !== "/login/" && !finalUrl.includes("/login")) verdict = "FAIL: signed-out access did not land on login";
      console.log(`${verdict === "PASS" ? "PASS" : "FAIL"} ${label} ${path} -> ${finalUrl} | changes=${changes}`);
      if (verdict !== "PASS") failures++;
      await page.close();
    }

    // signed out
    for (const path of ["/", "/inbox/", "/login/", "/admin/"]) await watch("out", path, false);

    // signed in (log in once; the session persists in the context's localStorage)
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const login = await ctx.newPage();
    let banner = null;
    for (let t = 0; t < 6 && !banner; t++) {
      await login.goto(`${BASE}/login/`, { waitUntil: "load" });
      await login.fill('input[type=email]', "mike@example.com");
      await login.fill('input[type=password]', "password123");
      await login.click('button[type=submit]');
      banner = await login.waitForSelector("text=Dev mock email", { timeout: 5000 }).catch(() => null);
    }
    if (!banner) throw new Error("no code banner — login page broken");
    const hint = (await login.$$eval("p", els => els.map(e => e.textContent).find(t => t?.includes("code is")))) ?? "";
    await login.waitForTimeout(300);
    await login.fill('input[placeholder="123456"]', hint.match(/\d{6}/)[0]);
    await login.waitForTimeout(300);
    await login.click('button:has-text("Verify and sign in")');
    await login.waitForSelector("aside", { timeout: 30000 });
    await login.close();
    for (const path of ["/", "/inbox/", "/login/", "/admin/"]) {
      const page = await ctx.newPage();
      // re-attach the watcher per page
      let last = null;
      let started = false;
      let changes = 0;
      page.on("framenavigated", (f) => {
        if (f !== page.mainFrame()) return;
        const u = f.url().replace(/\/$/, "");
        if (!started) return;
        if (u !== last) { changes++; last = u; }
      });
      await page.goto(`${BASE}${path}`, { waitUntil: "load" });
      started = true;
      last = page.url().replace(/\/$/, "");
      await page.waitForTimeout(10_000);
      const body = ((await page.textContent("body").catch(() => "")) || "").replace(/\s+/g, " ");
      const finalUrl = page.url();
      const interstitials = INTERSTITIAL.filter((t) => body.toLowerCase().includes(t.toLowerCase()));
      let verdict = "PASS";
      if (changes > 1) verdict = `FAIL: url changed ${changes}x`;
      else if (interstitials.length) verdict = `FAIL: interstitial: ${interstitials.join(", ")}`;
      else if (path !== "/login/" && finalUrl.includes("/login")) verdict = "FAIL: bounced to login";
      console.log(`${verdict === "PASS" ? "PASS" : "FAIL"} in ${path} -> ${finalUrl} | changes=${changes}`);
      if (verdict !== "PASS") failures++;
      await page.close();
    }
    await ctx.close();
    await browser.close();
    console.log(failures === 0 ? "E2E: all pass" : `E2E: ${failures} failure(s)`);
    process.exitCode = failures === 0 ? 0 : 1;
  } finally {
    server.kill("SIGTERM");
  }
}

main();
