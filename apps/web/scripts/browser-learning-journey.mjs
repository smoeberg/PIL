/* global process, fetch, AbortSignal, URL, console */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createRequire } from "node:module";

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) throw new Error("PLAYWRIGHT_MODULE_PATH must point to the installed Playwright package.");
const require = createRequire(import.meta.url);
const { chromium } = require(modulePath);
const baseUrl = process.env.PIL_BROWSER_BASE_URL ?? "http://127.0.0.1:3100";
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const server = spawn("pnpm", ["exec", "next", "start", "--hostname", "127.0.0.1", "--port", "3100"], {
  cwd: process.cwd(), stdio: "inherit", env: process.env,
});

const ids = {
  teacher: "10000000-0000-4000-8000-000000000001",
  student: "10000000-0000-4000-8000-000000000002",
  relationship: "10000000-0000-4000-8000-000000000003",
  piece: "10000000-0000-4000-8000-000000000004",
  version: "10000000-0000-4000-8000-000000000005",
  assignment: "10000000-0000-4000-8000-000000000006",
  step: "10000000-0000-4000-8000-000000000007",
  step2: "10000000-0000-4000-8000-000000000010",
  session: "10000000-0000-4000-8000-000000000008",
  feedback: "10000000-0000-4000-8000-000000000009",
};
const relationship = {
  id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE",
  student: { id: ids.student, displayName: "Test Elev", email: "elev@example.test" },
  teacher: { id: ids.teacher, displayName: "Test Lærer", email: "laerer@example.test" },
};
const pieceVersion = { id: ids.version, version: 1, piece: { id: ids.piece, title: "Test-etude", composer: "Testkomponist" } };
let assignment = null;
let session = null;
let feedback = [];
let role = "TEACHER";
let browser;

function json(route, status, body) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Next.js server exited early with code ${server.exitCode}.`);
    try {
      const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok && (await response.json()).status === "ok") { ready = true; break; }
    } catch { /* Wait for the production server. */ }
    await delay(1_000);
  }
  assert.equal(ready, true, "Next.js production server did not become ready.");

  browser = await chromium.launch({ headless: true });
  const errors = [];
  const context = await browser.newContext();
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));

  await context.route(`${apiUrl}/**`, async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      const me = role === "TEACHER" ? {
        user: { id: ids.teacher, displayName: "Test Lærer", email: "laerer@example.test", role: "TEACHER" },
        memberships: [], teacherOf: [{ relationshipId: ids.relationship, student: { id: ids.student, displayName: "Test Elev" } }], studentOf: [],
      } : {
        user: { id: ids.student, displayName: "Test Elev", email: "elev@example.test", role: "STUDENT" },
        memberships: [], teacherOf: [], studentOf: [{ relationshipId: ids.relationship, teacher: { id: ids.teacher, displayName: "Test Lærer" } }],
      };
      return json(route, 200, me);
    }
    if (path === "/assignments" && method === "GET") return json(route, 200, assignment ? [assignment] : []);
    if (path === "/assignments" && method === "POST") {
      const body = request.postDataJSON();
      assert.equal(body.relationshipId, ids.relationship);
      assert.equal(body.pieceVersionId, ids.version);
      assignment = {
        id: ids.assignment, title: body.title, instructions: "Arbejd roligt og lyt efter klangen.",
        relationship: { id: ids.relationship }, pieceVersion, levelGoal: null, passages: [],
        steps: (body.steps ?? []).map((step, index) => ({ id: index === 0 ? ids.step : ids.step2, position: index + 1, title: step.title, instruction: null, anchor: null })),
      };
      return json(route, 201, assignment);
    }
    if (path === "/pieces" && method === "GET") return json(route, 200, [{ id: ids.piece, title: "Test-etude", composer: "Testkomponist", versions: [{ id: ids.version, version: 1 }] }]);
    if (path === "/relationships" && method === "GET") return json(route, 200, [relationship]);
    if (path === "/practice-sessions" && method === "GET") return json(route, 200, session ? [session] : []);
    if (path === "/practice-sessions" && method === "POST") {
      assert.equal(request.postDataJSON().assignmentId, ids.assignment);
      session = { id: ids.session, assignmentId: ids.assignment, studentId: ids.student, startedAt: new Date().toISOString(), endedAt: null, reflection: null, reflectionShared: false, progress: [], assignment: { steps: assignment.steps } };
      return json(route, 201, session);
    }
    if (path === `/practice-sessions/${ids.session}/progress` && method === "PUT") {
      const body = request.postDataJSON();
      session.progress = [{ stepId: body.stepId, completed: body.completed ?? true }];
      return json(route, 200, { progress: session.progress });
    }
    if (path === `/practice-sessions/${ids.session}` && method === "PATCH") {
      session = { ...session, ...request.postDataJSON() };
      return json(route, 200, session);
    }
    if (path === "/feedback" && method === "GET") return json(route, 200, role === "STUDENT" ? feedback.filter(item => item.status === "SHARED") : feedback);
    if (path === `/assignments/${ids.assignment}/feedback` && method === "POST") {
      const body = request.postDataJSON();
      assert.ok(assignment, "Feedback must reference an assignment created in this journey.");
      assert.equal(typeof body.content, "string");
      const item = { id: ids.feedback, content: body.content, status: body.status ?? "SHARED", source: "TEACHER", positionSec: null, anchor: null, createdAt: new Date().toISOString(), assignment: { id: ids.assignment, title: assignment.title }, createdBy: { id: ids.teacher, displayName: "Test Lærer" }, audioAsset: null };
      feedback = [item, ...feedback];
      return json(route, 201, item);
    }
    if (path === "/audio-assets" && method === "GET") return json(route, 200, []);
    if (path === "/notes" && method === "GET") return json(route, 200, []);
    if (path === "/access-grants" && method === "GET") return json(route, 200, []);
    if (/^\/(teacher\/students|students)\/[^/]+\/progression$/.test(path)) return json(route, 404, { error: "No progression fixture." });
    if (path === "/teacher/analysis-jobs" && method === "GET") return json(route, 200, []);
    return json(route, 404, { error: `Unmocked browser-learning-journey API request: ${method} ${path}` });
  });

  // Teacher creates the assignment through the real teacher GUI.
  const teacherMeResponse = page.waitForResponse(response => response.url() === `${apiUrl}/me` && response.request().method() === "GET");
  await page.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  const meResponse = await teacherMeResponse;
  assert.equal(meResponse.status(), 200, "Teacher session lookup must succeed.");
  assert.equal((await meResponse.json()).user.role, "TEACHER", "The test must establish the teacher role.");
  await page.getByRole("heading", { name: /Hej, Test/ }).waitFor();
  const progressionSection = page.locator("#progression");
  await progressionSection.waitFor({ state: "visible" });
  const feedbackAssignment = progressionSection.getByLabel("Lektie", { exact: true });
  await feedbackAssignment.waitFor({ state: "visible" });

  const assignmentForm = page.locator("#lektier-api form.composer-form").first();
  await assignmentForm.locator("select").nth(0).selectOption(ids.relationship);
  await assignmentForm.locator("select").nth(1).selectOption(ids.version);
  await assignmentForm.locator('input[placeholder="Fx G-dur skala og lille etude"]').fill("Øv G-dur skala");
  await assignmentForm.locator("textarea").fill("Spil skalaen opad\nSpil skalaen nedad");
  await page.getByRole("button", { name: "Opret lektie i databasen" }).click();
  await page.locator("#lektier-api").getByText("Lektien er gemt i databasen.", { exact: true }).waitFor();
  assert.equal(assignment.title, "Øv G-dur skala");
  assert.equal(assignment.steps.length, 2);
  await feedbackAssignment.locator(`option[value="${ids.assignment}"]`).waitFor();
  console.log("PASS teacher creates a lesson and the feedback form receives the saved lesson");

  // Student completes a step, saves a reflection and ends the session.
  role = "STUDENT";
  await page.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Lektier fra din lærer" }).waitFor();
  await page.locator("#mine-lektier").getByText("Øv G-dur skala", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Start øvesession" }).click();
  await page.locator("span.status-text").filter({ hasText: /Øvesessionen er startet/ }).waitFor();
  const stepCheckbox = page.locator('#mine-lektier input.task-check').first();
  const progressResponsePromise = page.waitForResponse(response => response.url().includes(`/practice-sessions/${ids.session}/progress`) && response.request().method() === "PUT");
  await stepCheckbox.click();
  const progressResponse = await progressResponsePromise;
  assert.equal(progressResponse.status(), 200);
  assert.equal(await stepCheckbox.evaluate(element => element.checked), true);
  assert.equal(session.progress.some(item => item.stepId === ids.step && item.completed), true);
  await page.getByPlaceholder("Hvordan gik det? Skriv en refleksion til din øvesession...").fill("Jeg kan spille skalaen mere jævnt nu.");
  await page.getByRole("button", { name: "Gem refleksion" }).click();
  await page.locator("span.status-text").filter({ hasText: "Din refleksion er gemt i databasen." }).waitFor();
  assert.equal(session.reflection, "Jeg kan spille skalaen mere jævnt nu.");
  const endSessionResponsePromise = page.waitForResponse(response => response.url().includes(`/practice-sessions/${ids.session}`) && response.request().method() === "PATCH");
  await page.getByRole("button", { name: "Afslut øvesession" }).click();
  assert.equal((await endSessionResponsePromise).status(), 200);
  assert.ok(session.endedAt);
  await page.locator("#historik").getByText("Du afsluttede: Øv G-dur skala", { exact: true }).waitFor({ timeout: 10_000 });
  await page.locator("#historik").getByText(/1 af 2 trin gennemført/).waitFor();
  console.log("PASS student completes practice, saves reflection and ends the session");

  // Teacher can only share feedback after the role gate and the form are ready.
  role = "TEACHER";
  const secondTeacherMeResponse = page.waitForResponse(response => response.url() === `${apiUrl}/me` && response.request().method() === "GET");
  await page.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  const secondMe = await secondTeacherMeResponse;
  assert.equal(secondMe.status(), 200);
  assert.equal((await secondMe.json()).user.role, "TEACHER");
  await page.getByRole("heading", { name: /Hej, Test/ }).waitFor();
  await progressionSection.waitFor({ state: "visible" });
  await feedbackAssignment.waitFor({ state: "visible" });
  await feedbackAssignment.locator(`option[value="${ids.assignment}"]`).waitFor();
  await feedbackAssignment.selectOption(ids.assignment);
  await page.getByLabel("Feedback til eleven").fill("Flot arbejde – fortsæt med et roligt tempo.");
  const feedbackResponsePromise = page.waitForResponse(response => response.url().endsWith(`/assignments/${ids.assignment}/feedback`) && response.request().method() === "POST");
  await page.getByRole("button", { name: "Del feedback", exact: true }).click();
  const feedbackResponse = await feedbackResponsePromise;
  assert.equal(feedbackResponse.status(), 201, "The feedback API must accept the teacher's feedback.");
  await page.getByText("Feedbacken er delt med eleven.", { exact: true }).waitFor();
  assert.equal(feedback[0].status, "SHARED");
  console.log("PASS teacher shares feedback through the feedback API");

  // Student reloads and must see the shared feedback, not merely a successful POST.
  role = "STUDENT";
  await page.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: "Din samlede historik" }).waitFor();
  await page.getByText("Flot arbejde – fortsæt med et roligt tempo.").waitFor();
  console.log("PASS student sees the teacher's shared feedback");

  assert.deepEqual(errors, [], "Learning-journey pages must not throw uncaught browser errors.");
  console.log("PASS no uncaught browser JavaScript errors during the learning journey");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
