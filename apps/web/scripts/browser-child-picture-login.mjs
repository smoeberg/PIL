/* global process, fetch, console, URL */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH || "/tmp/pil-playwright/node_modules/playwright";
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)(modulePath));
} catch (error) {
  if (existsSync(modulePath)) throw error;
  ({ chromium } = await import("playwright"));
}

const baseUrl = process.env.PIL_CHILD_PICTURE_BROWSER_BASE_URL || "http://127.0.0.1:3102";
const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const port = Number(new URL(baseUrl).port || 3102);
const root = path.resolve(import.meta.dirname, "..");
const studentId = "student-1";
const teacherId = "teacher-1";
const student = {
  user: { id: studentId, email: "Elev@Example.Test", displayName: "Test Elev", role: "STUDENT" },
  memberships: [],
  teacherOf: [],
  studentOf: [{ id: "relation-1", teacher: { id: teacherId, displayName: "Test Lærer", email: "laerer@example.test" }, status: "ACTIVE" }],
};
const admin = {
  user: { id: "admin-1", email: "admin@example.test", displayName: "Test Administrator", role: "PIL_ADMIN" },
  memberships: [],
  teacherOf: [],
  studentOf: [],
};
const sequence = ["tree", "car", "house", "cat", "flower", "star"];
const pictureNames = ["Træ", "Bil", "Hus", "Kat", "Blomst", "Stjerne"];
let role = "PIL_ADMIN";
let pictureStatus = { enabled: false, configured: false, updatedAt: null };
let configuredSequence = null;
let loginPayload = null;
let browser;
let context;
const server = spawn("pnpm", ["exec", "next", "start", "-p", String(port), "-H", "127.0.0.1"], {
  cwd: root,
  env: { ...process.env, PORT: String(port), HOSTNAME: "127.0.0.1" },
  stdio: ["ignore", "pipe", "pipe"],
});
server.stdout.on("data", () => {});
server.stderr.on("data", () => {});

async function waitForServer() {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {}
    await delay(500);
  }
  throw new Error("Child picture browser server did not start.");
}
function json(route, status, body) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

try {
  await waitForServer();
  browser = await chromium.launch({ headless: true });
  context = await browser.newContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await context.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const routePath = url.pathname;
    if (routePath === "/me" && method === "GET") {
      return json(route, 200, role === "PIL_ADMIN" ? admin : student);
    }
    if (routePath === "/admin/users" && method === "GET") {
      return json(route, 200, { users: [{ id: studentId, displayName: "Test Elev", email: "Elev@Example.Test" }] });
    }
    if (routePath === `/students/${studentId}/child-picture-login`) {
      if (method === "GET") return json(route, 200, pictureStatus);
      if (method === "PUT") {
        pictureStatus = { enabled: true, configured: false, updatedAt: new Date().toISOString() };
        return json(route, 200, pictureStatus);
      }
      if (method === "DELETE") {
        pictureStatus = { enabled: false, configured: false, updatedAt: null };
        return json(route, 200, pictureStatus);
      }
    }
    if (routePath === "/auth/child-picture-login/status" && method === "GET") {
      return json(route, 200, pictureStatus);
    }
    if (routePath === "/auth/child-picture-login" && method === "PUT") {
      configuredSequence = request.postDataJSON().sequence;
      pictureStatus = { enabled: true, configured: true, updatedAt: new Date().toISOString() };
      return json(route, 200, pictureStatus);
    }
    if (routePath === "/auth/child-picture-login" && method === "POST") {
      loginPayload = request.postDataJSON();
      return json(route, 200, {});
    }
    if (routePath === "/auth/magic-link" && method === "POST") {
      return json(route, 202, { status: "accepted", devLink: `${baseUrl}/login/magisk?token=child-journey` });
    }
    if (routePath === "/auth/magic-link/verify" && method === "POST") {
      return json(route, 200, {});
    }
    if (routePath === "/notifications" && method === "GET") {
      return json(route, 200, { notifications: [], unreadCount: 0 });
    }
    if (routePath === "/me/personal-goals" && method === "GET") {
      return json(route, 200, { goals: [] });
    }
    if (routePath === "/me/practice-preference" && method === "GET") {
      return json(route, 200, { preference: null });
    }
    const emptyLists = new Set([
      "/assignments", "/practice-sessions", "/relationships", "/access-grants", "/notes",
      "/feedback", "/audio-assets", "/student/analysis-jobs", "/messages/threads", "/lessons", "/levels",
    ]);
    if (emptyLists.has(routePath) && method === "GET") return json(route, 200, []);
    if (routePath === `/students/${studentId}/progression` && method === "GET") {
      return json(route, 404, { error: "No progression" });
    }
    return json(route, 404, { error: `Unmocked ${method} ${routePath}` });
  });

  await page.goto(`${baseUrl}/admin/child-picture-login`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Slå billedlogin til", exact: true }).click();
  await page.getByText("Billedlogin er slået til for Test Elev. Eleven vælger selv billederne.", { exact: true }).waitFor();
  await page.getByText("Venter på elev", { exact: true }).waitFor();
  console.log("PASS adult activates child picture login without choosing the sequence");

  role = "STUDENT";
  await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
  await page.locator('input[type="email"]').first().fill("Elev@Example.Test");
  await page.getByRole("button", { name: "Send login-link", exact: true }).click();
  await page.getByRole("link", { name: "Åbn login-linket her (kun i udvikling)" }).click();
  await page.waitForURL("**/student");
  console.log("PASS magic link signs the student in");

  await page.goto(`${baseUrl}/account`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Mit billedlogin" }).waitFor();
  await page.getByText("Venter på elev", { exact: true }).waitFor();
  for (const name of pictureNames) {
    await page.getByRole("button", { name, exact: true }).click();
  }
  await page.getByRole("button", { name: "Gem mine billeder", exact: true }).click();
  await page.getByText("Dine billeder er gemt. Du kan nu logge ind med billedlogin.", { exact: true }).waitFor();
  assert.deepEqual(configuredSequence, sequence);
  await page.getByText("Aktivt", { exact: true }).waitFor();
  console.log("PASS student chooses and saves an own six-picture sequence");

  await page.goto(`${baseUrl}/login/billeder`, { waitUntil: "networkidle" });
  await page.locator('input[type="email"]').fill("Elev@Example.Test");
  for (const name of pictureNames) {
    await page.getByRole("button", { name, exact: true }).click();
  }
  await page.getByRole("button", { name: "Log ind med billeder", exact: true }).click();
  await page.waitForURL("**/student");
  assert.deepEqual(loginPayload, { email: "elev@example.test", sequence });
  assert.deepEqual(pageErrors, []);
  console.log("PASS later picture login uses the student's own sequence");
} finally {
  if (context) await context.close();
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
