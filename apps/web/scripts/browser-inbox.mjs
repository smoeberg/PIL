/* global process, fetch, console, URL, window */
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

const baseUrl = process.env.PIL_INBOX_BROWSER_BASE_URL || "http://127.0.0.1:3103";
const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
const port = Number(new URL(baseUrl).port || 3103);
const root = path.resolve(import.meta.dirname, "..");
const studentId = "student-1";
const teacherId = "teacher-1";
const createdAt = "2027-01-02T10:00:00.000Z";
const student = {
  user: { id: studentId, email: "elev@example.test", displayName: "Test Elev", role: "STUDENT" },
  memberships: [],
  teacherOf: [],
  studentOf: [{ id: "relation-1", teacher: { id: teacherId, displayName: "Test Lærer", email: "laerer@example.test" }, status: "ACTIVE" }],
};
const message = { id: "message-1", senderId: teacherId, body: "Husk at øve langsomt.", readAt: null, createdAt };
const thread = {
  id: "thread-1",
  teacher: { id: teacherId, displayName: "Test Lærer" },
  student: { id: studentId, displayName: "Test Elev" },
  updatedAt: createdAt,
  lastMessage: message,
  unreadCount: 1,
};
const messages = [message];
const feedback = [{
  id: "feedback-1",
  assignmentId: "assignment-1",
  content: "Godt arbejde med takten.",
  status: "SHARED",
  source: "TEACHER",
  positionSec: null,
  anchor: null,
  createdAt,
  assignment: { id: "assignment-1", title: "Rytme" },
  audioAsset: null,
}];
const analysis = [{
  id: "job-1",
  status: "COMPLETED",
  phase: "COMPLETED",
  createdAt,
  audioAsset: {
    id: "audio-1",
    assignmentId: "assignment-1",
    format: "audio/webm",
    durationSec: 30,
    createdAt,
    assignment: { id: "assignment-1", title: "Rytme" },
  },
  interpretations: [{
    id: "interpretation-1",
    content: "Prøv at holde pulsen jævnt.",
    status: "ACCEPTED",
    createdAt,
    readAt: null,
  }],
}];
let sentBody = null;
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
  throw new Error("Inbox browser server did not start.");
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
  await page.addInitScript(() => {
    const spoken = [];
    Object.defineProperty(window, "__spoken", { value: spoken, configurable: true });
    const speech = {
      cancel() {},
      speak(utterance) { spoken.push(utterance.text); },
    };
    Object.defineProperty(window, "speechSynthesis", { value: speech, configurable: true });
    if (typeof window.SpeechSynthesisUtterance === "undefined") {
      Object.defineProperty(window, "SpeechSynthesisUtterance", {
        value: class { constructor(text) { this.text = text; } },
        configurable: true,
      });
    }
  });
  await context.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    const routePath = url.pathname;
    if (routePath === "/me" && method === "GET") return json(route, 200, student);
    if (routePath === "/notifications" && method === "GET") {
      return json(route, 200, { notifications: [], unreadCount: 0 });
    }
    if (routePath === "/messages/threads" && method === "GET") return json(route, 200, [thread]);
    if (routePath === "/messages/threads/thread-1" && method === "GET") {
      return json(route, 200, { ...thread, messages });
    }
    if (routePath === "/messages/threads/thread-1/read" && method === "POST") {
      thread.unreadCount = 0;
      for (const entry of messages) entry.readAt ??= new Date().toISOString();
      return json(route, 200, {});
    }
    if (routePath === "/messages/threads/thread-1/messages" && method === "POST") {
      sentBody = request.postDataJSON().body;
      const reply = { id: "message-2", senderId: studentId, body: sentBody, readAt: new Date().toISOString(), createdAt: new Date().toISOString() };
      messages.push(reply);
      thread.lastMessage = reply;
      return json(route, 200, reply);
    }
    if (routePath === "/feedback" && method === "GET") return json(route, 200, feedback);
    if (routePath === "/feedback/feedback-1/acknowledge" && method === "POST") {
      feedback[0].status = "ACKNOWLEDGED";
      return json(route, 200, {});
    }
    if (routePath === "/student/analysis-jobs" && method === "GET") return json(route, 200, analysis);
    if (routePath === "/analysis-jobs/job-1/interpretations/interpretation-1/read" && method === "POST") {
      analysis[0].interpretations[0].readAt = new Date().toISOString();
      return json(route, 200, {});
    }
    const emptyLists = new Set([
      "/assignments", "/practice-sessions", "/relationships", "/access-grants", "/notes",
      "/audio-assets", "/lessons", "/levels",
    ]);
    if (emptyLists.has(routePath) && method === "GET") return json(route, 200, []);
    if (routePath === `/students/${studentId}/progression` && method === "GET") {
      return json(route, 404, { error: "No progression" });
    }
    return json(route, 404, { error: `Unmocked ${method} ${routePath}` });
  });

  await page.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  const inbox = page.locator("#beskeder");
  await inbox.getByText("Husk at øve langsomt.", { exact: true }).first().waitFor();
  await inbox.getByText("Godt arbejde med takten.", { exact: true }).waitFor();
  await inbox.getByText("Prøv at holde pulsen jævnt.", { exact: true }).waitFor();
  assert.equal(await inbox.locator("article.inbox-item").count(), 3);
  assert.equal(await inbox.getByRole("button", { name: "Læs højt", exact: true }).count(), 3);
  console.log("PASS inbox shows message, feedback and approved analysis content");

  await inbox.getByRole("button", { name: "Læs højt", exact: true }).first().click();
  await inbox.getByRole("button", { name: "Stop oplæsning", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__spoken.length), 1);
  console.log("PASS inbox read-aloud control starts speech");

  const messageArticle = inbox.locator("article.inbox-item").filter({ hasText: "Husk at øve langsomt." });
  await messageArticle.getByRole("button", { name: "Åbn samtale", exact: true }).click();
  await inbox.locator(".inbox-detail h3").getByText("Test Lærer", { exact: true }).waitFor();
  await inbox.locator(".inbox-messages").getByText("Husk at øve langsomt.", { exact: true }).waitFor();
  assert.equal(thread.unreadCount, 0);
  assert.equal(await messageArticle.evaluate((element) => element.classList.contains("unread")), false);
  console.log("PASS opening a message marks it as read");

  await inbox.getByLabel("Besked").fill("Tak for hjælpen.");
  await inbox.getByRole("button", { name: "Send", exact: true }).click();
  await inbox.locator(".inbox-messages").getByText("Tak for hjælpen.", { exact: true }).waitFor();
  assert.equal(sentBody, "Tak for hjælpen.");
  console.log("PASS student can reply in the inbox");

  const feedbackArticle = inbox.locator("article.inbox-item").filter({ hasText: "Godt arbejde med takten." });
  await feedbackArticle.getByRole("button", { name: "Marker som læst", exact: true }).click();
  await feedbackArticle.getByRole("button", { name: "Marker som læst", exact: true }).waitFor({ state: "detached" });
  assert.equal(feedback[0].status, "ACKNOWLEDGED");
  console.log("PASS feedback can be marked as read");

  const analysisArticle = inbox.locator("article.inbox-item").filter({ hasText: "Prøv at holde pulsen jævnt." });
  await analysisArticle.getByRole("button", { name: "Marker som læst", exact: true }).click();
  await analysisArticle.getByRole("button", { name: "Marker som læst", exact: true }).waitFor({ state: "detached" });
  assert.ok(analysis[0].interpretations[0].readAt);
  assert.deepEqual(pageErrors, []);
  console.log("PASS approved analysis can be marked as read");
} finally {
  if (context) await context.close();
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
