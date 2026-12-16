/* global process, fetch, AbortSignal, console */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createRequire } from "node:module";

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) {
  throw new Error("PLAYWRIGHT_MODULE_PATH must point to the installed Playwright package.");
}
const require = createRequire(import.meta.url);
const { chromium } = require(modulePath);

const baseUrl = process.env.PIL_BROWSER_BASE_URL ?? "http://127.0.0.1:3100";
const server = spawn(
  "pnpm",
  ["exec", "next", "start", "--hostname", "127.0.0.1", "--port", "3100"],
  { cwd: process.cwd(), stdio: "inherit", env: process.env },
);

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Next.js server exited early with code ${server.exitCode}.`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) {
        const health = await response.json();
        assert.equal(health.status, "ok");
        assert.equal(health.service, "pil-web");
        ready = true;
        break;
      }
    } catch {
      // The production server is still starting.
    }
    await delay(1_000);
  }
  assert.equal(ready, true, "Next.js production server did not become ready.");

  browser = await chromium.launch({ headless: true });
  const pageErrors = [];
  const page = await browser.newPage();
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: /God øvning/i }).waitFor();
  assert.equal(await page.getByRole("link", { name: /Gå til elevens øverum/i }).count(), 1);
  assert.equal(await page.getByRole("link", { name: /Åbn lærerens arbejdsplads/i }).count(), 1);
  console.log("PASS landing page renders the main learning routes");

  await page.getByRole("link", { name: "Log ind" }).click();
  await page.getByRole("heading", { name: /Velkommen tilbage/i }).waitFor();
  const emailInputs = page.locator('input[type="email"]');
  assert.equal(await emailInputs.count(), 2, "Login and teacher-registration email fields should render.");
  assert.equal(await emailInputs.nth(0).getAttribute("required"), "");
  console.log("PASS login page renders login and teacher-registration forms");

  const protectedPage = await browser.newPage();
  protectedPage.on("pageerror", (error) => pageErrors.push(error.message));
  await protectedPage.route("**/me", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: "Unauthenticated" }),
    }),
  );
  await protectedPage.goto(`${baseUrl}/teacher`, { waitUntil: "domcontentloaded" });
  await protectedPage.waitForURL((url) => url.pathname === "/login", { timeout: 15_000 });
  console.log("PASS protected teacher portal redirects unauthenticated users to login");

  assert.deepEqual(pageErrors, [], "Browser pages should not throw uncaught JavaScript errors.");
  console.log("PASS no uncaught browser JavaScript errors");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
