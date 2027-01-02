/* global process, fetch, AbortSignal, console */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createRequire } from "node:module";

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) throw new Error("PLAYWRIGHT_MODULE_PATH must point to the installed Playwright package.");
const require = createRequire(import.meta.url);
const { chromium } = require(modulePath);
const baseUrl = process.env.PIL_CHILD_PICTURE_BROWSER_BASE_URL ?? "http://127.0.0.1:3102";
const server = spawn("pnpm", ["exec", "next", "start", "--hostname", "127.0.0.1", "--port", "3102"], {
  cwd: process.cwd(),
  stdio: "inherit",
  env: process.env,
});

const studentMe = {
  user: { id: "student-1", displayName: "Test Elev", email: "elev@example.test", role: "STUDENT" },
  memberships: [],
  teacherOf: [],
  studentOf: [],
};

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Next.js server exited early with code ${server.exitCode}.`);
    try {
      const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(1_000);
  }
  assert.equal(ready, true, "Next.js production server did not become ready.");
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  let loginPayload = null;
  await page.route("**/auth/child-picture-login", async (route) => {
    if (route.request().method() !== "POST") return route.fulfill({ status: 405, body: "Method not allowed" });
    loginPayload = route.request().postDataJSON();
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.route("**/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify(studentMe),
  }));

  await page.goto(`${baseUrl}/login/billeder`, { waitUntil: "networkidle" });
  await page.getByText(/Første gang logger du ind med magic link/).waitFor();
  assert.equal(await page.getByRole("link", { name: "Tilbage til almindeligt login ←" }).getAttribute("href"), "/login");
  await page.getByLabel("E-mail").fill("Elev@Example.Test");
  for (const name of ["Træ", "Bil", "Hus", "Kat", "Blomst", "Stjerne"]) {
    await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  }
  await page.getByRole("button", { name: "Log ind med billeder", exact: true }).click();
  await page.waitForURL("**/student");
  assert.deepEqual(loginPayload, {
    email: "elev@example.test",
    sequence: ["tree", "car", "house", "cat", "flower", "star"],
  });
  assert.deepEqual(pageErrors, []);
  console.log("PASS child picture login guide, own six-picture sequence and login redirect");
  await page.close();
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
