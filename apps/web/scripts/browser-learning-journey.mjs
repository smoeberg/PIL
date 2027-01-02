/* global process, fetch, AbortSignal, URL, console, window, document, Blob, navigator */
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createRequire } from "node:module";
import { openStudentExtras } from "./browser-student.mjs";
import { assertAutomatedAccessibility } from "./accessibility.mjs";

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
let lessonStatus = "SCHEDULED";
let session = null;
let feedback = [];
let notes = [];
let audioAsset = null;
let analysisStatus = "PENDING";
let audioAssetCreations = 0;
let audioUploadAttempts = 0;
let sharingUpdates = 0;
let audioDeletions = 0;
let role = "TEACHER";
let browser;

function json(route, status, body) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

async function assertResponsiveAndKeyboard(page, label) {
  for (const width of [360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }));
    assert.ok(
      dimensions.document <= dimensions.viewport + 2 && dimensions.body <= dimensions.viewport + 2,
      `${label} has horizontal overflow at ${width}px: ${JSON.stringify(dimensions)}`,
    );
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.keyboard.press("Tab");
  const focus = await page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return null;
    const style = window.getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return {
      tag: element.tagName,
      visible: style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0,
    };
  });
  assert.ok(focus?.visible, `${label} must expose a visible first keyboard focus target.`);
  await assertAutomatedAccessibility(page, label);
  console.log(`PASS ${label} is responsive at mobile/tablet/desktop widths and keyboard-focusable`);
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
  await page.addInitScript(() => {
    window.__micTrackStops = 0;
    window.__denyMicrophone = false;
    class MockMediaRecorder {
      constructor() {
        this.state = "inactive";
        this.mimeType = "audio/webm;codecs=opus";
        this.ondataavailable = null;
        this.onstop = null;
      }
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["audio"], { type: "audio/webm" }) });
        this.onstop?.();
      }
    }
    Object.defineProperty(window, "MediaRecorder", { configurable: true, value: MockMediaRecorder });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          if (window.__denyMicrophone) throw new Error("Permission denied");
          return { getTracks: () => [{ stop: () => { window.__micTrackStops += 1; } }] };
        },
      },
    });
  });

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
    if (path === "/lessons" && method === "GET") {
      if (role !== "STUDENT" || !assignment) return json(route, 200, []);
      return json(route, 200, [{
        id: "lesson-1",
        startsAt: "2030-06-12T09:00:00.000Z",
        endsAt: "2030-06-12T10:00:00.000Z",
        timeZone: "Europe/Copenhagen",
        status: lessonStatus,
        title: "Klaverlektion",
        relationship: { teacher: { displayName: "Test Lærer" } },
        assignments: [{ id: assignment.id, title: assignment.title, instructions: assignment.instructions, dueAt: "2030-06-12T08:00:00.000Z" }],
      }]);
    }
    if (path === "/lessons/lesson-1" && method === "PATCH") {
      const body = request.postDataJSON();
      lessonStatus = body.status;
      return json(route, 200, { id: "lesson-1", status: lessonStatus });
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
    if (path === "/practice-sessions" && method === "GET") {
      if (!session) return json(route, 200, []);
      const canReadReflection = role === "STUDENT" || session.reflectionShared;
      return json(route, 200, [{ ...session, reflection: canReadReflection ? session.reflection : null }]);
    }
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
      const body = request.postDataJSON();
      session = { ...session, ...body };
      return json(route, 200, session);
    }
    if (path === "/feedback" && method === "GET") return json(route, 200, role === "STUDENT" ? feedback.filter(item => item.status === "SHARED") : feedback);
    if (path === `/assignments/${ids.assignment}/feedback` && method === "POST") {
      const body = request.postDataJSON();
      const item = { id: ids.feedback, content: body.content, status: body.status ?? "SHARED", source: "TEACHER", positionSec: null, anchor: null, createdAt: new Date().toISOString(), assignment: { id: ids.assignment, title: assignment.title }, createdBy: { id: ids.teacher, displayName: "Test Lærer" }, audioAsset: null };
      feedback = [item, ...feedback];
      return json(route, 201, item);
    }
    if (path === "/audio-assets" && method === "GET") return json(route, 200, audioAsset ? [audioAsset] : []);
    if (path === "/audio-assets" && method === "POST") {
      audioAssetCreations += 1;
      audioAsset = {
        id: "audio-asset-1",
        kind: "STUDENT_RECORDING",
        uploaderId: ids.student,
        assignmentId: ids.assignment,
        pieceVersionId: ids.version,
        anchor: null,
        format: "audio/webm",
        durationSec: 5,
        checksum: null,
        provenance: null,
        rightsStatus: "UNKNOWN",
        sharingScope: "PRIVATE",
        retentionUntil: null,
        createdAt: new Date().toISOString(),
        assignment: { id: ids.assignment, title: assignment?.title ?? "Øv G-dur skala" },
        pieceVersion: null,
      };
      return json(route, 201, audioAsset);
    }
    if (/^\/audio-assets\/[^/]+$/.test(path) && method === "PATCH") {
      const body = request.postDataJSON();
      sharingUpdates += 1;
      audioAsset = { ...audioAsset, sharingScope: body.sharingScope };
      return json(route, 200, audioAsset);
    }
    if (/^\/audio-assets\/[^/]+$/.test(path) && method === "DELETE") {
      audioDeletions += 1;
      audioAsset = null;
      return json(route, 200, {});
    }
    if (/^\/audio-assets\/[^/]+\/file$/.test(path) && method === "POST") {
      audioUploadAttempts += 1;
      if (audioUploadAttempts === 1) return json(route, 500, { error: "Simuleret uploadfejl" });
      return json(route, 200, { id: audioAsset.id, checksum: "sha256-test", byteSize: 5 });
    }
    if (path === "/practice-sessions" && method === "GET") {
      if (!session) return json(route, 200, []);
      const canReadReflection = role === "STUDENT" || session.reflectionShared;
      return json(route, 200, [{ ...session, reflection: canReadReflection ? session.reflection : null }]);
    }
    if (path === "/notes" && method === "GET") return json(route, 200, notes);
    if (path === "/notes" && method === "POST") {
      const body = request.postDataJSON();
      const note = { id: "note-1", content: body.content, assignment: null, createdAt: new Date().toISOString() };
      notes = [note, ...notes];
      return json(route, 201, note);
    }
    if (path === "/access-grants" && method === "GET") return json(route, 200, []);
    if (/^\/teacher\/students\/[^/]+\/progression$/.test(path) || /^\/students\/[^/]+\/progression$/.test(path)) return json(route, 404, { error: "No progression fixture." });
    if (path === "/student/analysis-jobs" && method === "GET") {
      if (role !== "STUDENT") return json(route, 200, []);
      const approvedJob = {
        id: "approved-analysis-1",
        status: "COMPLETED",
        createdAt: "2026-12-17T10:00:00.000Z",
        audioAsset: { id: "recording-1", assignmentId: ids.assignment, format: "audio/webm", durationSec: 42, createdAt: "2026-12-17T09:00:00.000Z", assignment: { id: ids.assignment, title: assignment?.title ?? "Øv G-dur skala" } },
        interpretations: [{ id: "interpretation-1", content: "Prøv at holde pulsen jævnt gennem hele takten.", status: "ADJUSTED", createdAt: "2026-12-17T10:00:00.000Z", readAt: null }],
      };
      const liveJob = audioAsset ? {
        id: "live-analysis-1",
        status: analysisStatus,
        createdAt: "2026-12-17T10:00:00.000Z",
        audioAsset: { id: audioAsset.id, assignmentId: ids.assignment, format: audioAsset.format, durationSec: audioAsset.durationSec, createdAt: audioAsset.createdAt, assignment: audioAsset.assignment },
        interpretations: [],
      } : null;
      return json(route, 200, liveJob ? [approvedJob, liveJob] : [approvedJob]);
    }
    if (path === "/teacher/analysis-jobs" && method === "GET") return json(route, 200, []);
    return json(route, 404, { error: `Unmocked browser-acceptance API request: ${method} ${path}` });
  });

  // Teacher creates the assignment through the actual teacher GUI.
  await page.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: /Hej, Test/ }).waitFor();
  await assertResponsiveAndKeyboard(page, "Teacher portal in learning journey");
  const assignmentWizard = page.locator(".assignment-wizard");
  await page.locator("#elever").getByRole("button", { name: "Opret lektie for Test Elev", exact: true }).click();
  await assignmentWizard.getByRole("button", { name: "Tilbage", exact: true }).click();
  assert.equal(await assignmentWizard.getByLabel("Elev").inputValue(), ids.relationship);
  await assignmentWizard.getByLabel("Elev").selectOption(ids.relationship);
  await assignmentWizard.getByLabel("Stykke").selectOption(ids.version);
  await assignmentWizard.getByRole("button", { name: "Næste", exact: true }).click();
  await assignmentWizard.locator("#assignment-title").fill("Øv G-dur skala");
  await assignmentWizard.getByRole("button", { name: "Næste", exact: true }).click();
  await assignmentWizard.getByLabel("Øvetrin (valgfrit)").fill("Spil skalaen opad\nSpil skalaen nedad");
  await assignmentWizard.getByRole("button", { name: "Opret lektie", exact: true }).click();
  await page.locator("#lektier-api").getByText("Lektien er gemt.", { exact: true }).waitFor();
  assert.equal(assignment.title, "Øv G-dur skala");
  assert.equal(assignment.steps.length, 2);
  console.log("PASS teacher creates a lesson with two practice steps");

  // Student receives the same assignment, starts a session, completes a step and saves a reflection.
  role = "STUDENT";
  await page.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  const studentNavigation = page.getByRole("navigation", { name: "MIT KLAVER" });
  assert.equal(await studentNavigation.getByRole("link").count(), 4);
  for (const label of ["I dag", "Min lærer", "Øv nu", "Mere"]) {
    assert.equal(await studentNavigation.getByRole("link", { name: label, exact: true }).count(), 1);
  }
  assert.equal(await studentNavigation.getByRole("link", { name: "Konto og profil" }).count(), 0);
  assert.equal(await page.locator("a[href='/account']").count(), 0);
  assert.equal(await page.locator("#student-extra-panels").count(), 0);
  const nextAction = page.locator(".student-next-action").getByRole("link", { name: "Øv nu", exact: true });
  await nextAction.waitFor();
  await nextAction.click();
  const practiceCoach = page.locator("#ovecoach");
  await practiceCoach.waitFor();
  await practiceCoach.getByRole("button", { name: "Start øvepas", exact: true }).click();
  await page.locator("#mine-lektier").getByText(/Øvepasset er startet/).waitFor();
  assert.ok(session, "The two-click flow must create a practice session.");
  console.log("PASS student starts a guided practice in two clicks from the next action");
  await openStudentExtras(page);
  await page.getByRole("link", { name: "Åbn kontoindstillinger" }).waitFor();
  await page.getByRole("heading", { name: "Lektier fra din lærer" }).waitFor();
  await page.locator("#undervisning").getByText("Klaverlektion · Test Lærer", { exact: true }).waitFor();
  await page.locator("#undervisning").getByText("Lektier til denne gang", { exact: true }).waitFor();
  await page.locator("#undervisning").getByText("Øv G-dur skala", { exact: true }).waitFor();
  await page.locator("#undervisning").getByText("Arbejd roligt og lyt efter klangen.", { exact: true }).waitFor();
  console.log("PASS student sees scheduled lesson and linked homework details");
  assert.equal(await page.locator("#progression").count(), 1, "Student progression navigation must always have a target.");
  console.log("PASS student progression navigation always has a target");
  await assertResponsiveAndKeyboard(page, "Student portal");
  await page.getByRole("heading", { name: "Min lærer", exact: true }).waitFor();
  await page.getByText("Prøv at holde pulsen jævnt gennem hele takten.", { exact: true }).waitFor();
  await page.locator("#mine-lektier").getByText("Øv G-dur skala", { exact: true }).waitFor();
  assert.ok(session, "The guided practice session must remain active.");
  await page.locator("#mine-lektier").getByText(/Øvepasset er startet/).waitFor();
  const stepCheckbox = page.locator('#mine-lektier input.task-check').first();
  const progressResponsePromise = page.waitForResponse(response =>
    response.url().includes(`/practice-sessions/${ids.session}/progress`) &&
    response.request().method() === "PUT",
  );
  await stepCheckbox.click();
  const progressResponse = await progressResponsePromise;
  assert.equal(progressResponse.status(), 200, "Saving practice-step progress must return HTTP 200.");
  await page.waitForFunction(() => document.querySelector("#mine-lektier input.task-check")?.checked === true, undefined, { timeout: 10000 });
  assert.equal(session.progress.some(item => item.stepId === ids.step && item.completed), true);
  await page.getByPlaceholder("Hvordan gik det? Skriv en refleksion til din øvesession...").fill("Jeg kan spille skalaen mere jævnt nu.");
  await page.locator("#mine-lektier").getByRole("button", { name: "Gem din tekst", exact: true }).click();
  await page.locator("#mine-lektier").getByText("Din refleksion er gemt.", { exact: true }).waitFor();
  assert.equal(session.reflection, "Jeg kan spille skalaen mere jævnt nu.");
  assert.equal(session.progress[0].completed, true);
  const endSessionResponsePromise = page.waitForResponse(response =>
    response.url().includes(`/practice-sessions/${ids.session}`) &&
    response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Afslut øvesession" }).click();
  const endSessionResponse = await endSessionResponsePromise;
  assert.equal(endSessionResponse.status(), 200, "Ending a practice session must return HTTP 200.");
  assert.ok(session.endedAt, "The API fixture must persist endedAt when the session is ended.");
  await page.locator("#historik").getByText("Du afsluttede: Øv G-dur skala", { exact: true }).waitFor({ timeout: 10_000 });
  await page.locator("#historik").getByText(/1 af 2 trin gennemført/).waitFor();
  console.log("PASS student completes a practice step, saves a reflection and ends the session");

  const reflectionSharingPanel = page.locator("#refleksionsdeling");
  await reflectionSharingPanel.getByRole("button", { name: "Del med min lærer", exact: true }).click();
  await page.getByText("Refleksionen er delt med din nuværende lærer.", { exact: true }).waitFor();
  assert.equal(session.reflectionShared, true);
  await reflectionSharingPanel.getByText("Delt med din nuværende lærer", { exact: true }).waitFor();
  console.log("PASS student shares a reflection with the active teacher");

  role = "TEACHER";
  await page.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Vis profil" }).click();
  await page.getByRole("heading", { name: "Undervisningsjournal" }).waitFor();
  await page.getByText(/Elevens delte refleksion:/).first().waitFor();
  console.log("PASS teacher sees the explicitly shared reflection in the student profile");
  await page.getByLabel("Elevprofil: Test Elev").getByRole("button", { name: "Luk profil" }).click();

  role = "STUDENT";
  await page.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await openStudentExtras(page);
  await reflectionSharingPanel.getByRole("button", { name: "Tilbagekald deling", exact: true }).click();
  await page.getByText("Delingen af refleksionen er tilbagekaldt.", { exact: true }).waitFor();
  assert.equal(session.reflectionShared, false);
  await reflectionSharingPanel.getByText("Privat – kun synlig for dig", { exact: true }).waitFor();
  console.log("PASS student revokes reflection sharing");

  role = "TEACHER";
  await page.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Vis profil" }).click();
  await page.getByRole("heading", { name: "Undervisningsjournal" }).waitFor();
  assert.equal(await page.getByText(/Elevens delte refleksion:/).count(), 0);
  console.log("PASS teacher cannot see the reflection after sharing is revoked");
  await page.getByLabel("Elevprofil: Test Elev").getByRole("button", { name: "Luk profil" }).click();

  // Teacher shares feedback; the student can see only the shared feedback after reloading.
  role = "TEACHER";
  await page.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: /Hej, Test/ }).waitFor();
  const feedbackForm = page.locator("#progression .composer-form").last();
  const feedbackAssignmentSelect = feedbackForm.locator("select").first();
  await feedbackAssignmentSelect.waitFor({ state: "visible" });
  await feedbackAssignmentSelect.locator(`option[value="${ids.assignment}"]`).waitFor({ state: "attached" });
  await feedbackAssignmentSelect.selectOption(ids.assignment);
  await page.getByLabel("Feedback til eleven").fill("Flot arbejde – fortsæt med et roligt tempo.");
  await page.getByRole("button", { name: "Del feedback", exact: true }).click();
  await page.locator("#progression").getByText("Feedbacken er delt med eleven.", { exact: true }).waitFor();
  assert.equal(feedback[0].status, "SHARED");
  console.log("PASS teacher shares feedback for the lesson");

  role = "STUDENT";
  await page.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await openStudentExtras(page);
  await page.getByRole("heading", { name: "Din samlede historik" }).waitFor();
  await page.locator("#historik").getByText("Flot arbejde – fortsæt med et roligt tempo.").waitFor();
  console.log("PASS student sees the teacher's shared feedback in learning history");

  const recordingPanel = page.locator("#mine-optagelser");
  await recordingPanel.locator("select").first().selectOption(ids.assignment);
  const startRecording = recordingPanel.locator("button").filter({ hasText: "Start optagelse" });
  await startRecording.click();
  const stopRecording = recordingPanel.locator("button").filter({ hasText: "Stop optagelse" });
  await stopRecording.waitFor();
  await stopRecording.click();
  await recordingPanel.getByText(/Optagelse klar/).waitFor();
  assert.equal(await page.evaluate(() => window.__micTrackStops), 1);
  assert.equal(await recordingPanel.locator('input[placeholder="Udfyldes automatisk"]').inputValue(), "0");
  await recordingPanel.locator("button").filter({ hasText: "Kassér" }).click();
  await startRecording.waitFor();
  assert.equal(await recordingPanel.getByText(/Optagelse klar/).count(), 0);
  await page.evaluate(() => { window.__denyMicrophone = true; });
  await startRecording.click();
  await recordingPanel.getByText("Mikrofonen kunne ikke startes. Tjek browserens tilladelser.", { exact: true }).waitFor();
  assert.equal(await recordingPanel.locator("button").filter({ hasText: "Stop optagelse" }).count(), 0);
  assert.equal(audioAssetCreations, 0);
  console.log("PASS student records, discards and handles microphone permission denial in the browser");
  await recordingPanel.getByRole("button", { name: "Upload optagelse", exact: true }).click();
  await recordingPanel.getByText("Vælg en lydfil eller optag med mikrofonen, før du gemmer.", { exact: true }).waitFor();
  assert.equal(audioAssetCreations, 0);
  await recordingPanel.locator("#optagelse-fil").setInputFiles({ name: "øve.webm", mimeType: "audio/webm", buffer: Buffer.from("audio") });
  await recordingPanel.getByRole("button", { name: "Upload optagelse", exact: true }).click();
  await recordingPanel.getByText("Filen kunne ikke uploades. Prøv igen – samme optagelse genbruges.", { exact: true }).waitFor();
  assert.equal(audioAssetCreations, 1);
  assert.equal(audioUploadAttempts, 1);
  await recordingPanel.getByRole("button", { name: "Prøv upload igen", exact: true }).click();
  await page.getByText("Optagelsen er gemt sikkert.", { exact: true }).first().waitFor();
  assert.equal(audioAssetCreations, 1);
  assert.equal(audioUploadAttempts, 2);
  console.log("PASS student upload requires a file and retries the same asset after failure");

  analysisStatus = "RUNNING";
  await page.reload({ waitUntil: "networkidle" });
  await openStudentExtras(page);
  await recordingPanel.getByText("Gennemgang i gang", { exact: true }).first().waitFor();
  analysisStatus = "COMPLETED";
  await recordingPanel.getByText("Gennemgang færdig", { exact: true }).first().waitFor({ timeout: 10_000 });
  console.log("PASS student analysis status updates live from the safe projection without reload");

  const audioItem = recordingPanel.locator(`[data-asset-id="${audioAsset.id}"]`);
  const sharingSelect = audioItem.getByLabel("Deling for Øv G-dur skala");
  await sharingSelect.selectOption("TEACHER");
  await audioItem.getByRole("button", { name: "Bekræft delingsændring" }).click();
  await page.getByText("Delingsindstillingen er gemt.", { exact: true }).first().waitFor();
  assert.equal(await page.getByText("Delingsindstillingen er gemt.", { exact: true }).count(), 1, "A student action notice must be rendered only once.");
  assert.equal(audioAsset.sharingScope, "TEACHER");
  assert.equal(sharingUpdates, 1);
  console.log("PASS student shares an own recording with the active teacher after confirmation");

  await sharingSelect.selectOption("PRIVATE");
  await audioItem.getByRole("button", { name: "Ja, tilbagekald deling" }).click();
  await page.getByText("Delingen er tilbagekaldt – lærerens adgang er fjernet.", { exact: true }).first().waitFor();
  assert.equal(audioAsset.sharingScope, "PRIVATE");
  assert.equal(sharingUpdates, 2);
  console.log("PASS student revokes recording sharing after confirmation");

  await audioItem.getByRole("button", { name: "Slet optagelse" }).click();
  await audioItem.getByRole("button", { name: "Ja, slet optagelse" }).click();
  await page.getByText("Optagelsen er slettet.", { exact: true }).first().waitFor();
  assert.equal(audioAsset, null);
  assert.equal(audioDeletions, 1);
  await recordingPanel.getByText("Ingen optagelser endnu – registrér din første øveoptagelse her.", { exact: true }).waitFor();
  console.log("PASS student deletes an own recording only after confirmation");

  await page.getByPlaceholder("Skriv en lille note til dig selv...").fill("Husk at øve langsomt.");
  await page.getByRole("button", { name: "Gem note", exact: true }).click();
  await page.getByText("Noten er gemt.", { exact: true }).first().waitFor();
  assert.equal(await page.getByText("Noten er gemt.", { exact: true }).count(), 1);
  assert.equal(await page.locator("#mine-lektier").getByText("Noten er gemt.", { exact: true }).count(), 0);
  await page.getByText("Husk at øve langsomt.", { exact: true }).first().waitFor();
  console.log("PASS student note status stays in the notes area");

  const accountPanel = page.locator("#konto");
  await accountPanel.waitFor({ state: "visible" });
  await accountPanel.getByRole("button", { name: "Slet min konto", exact: true }).click();
  await accountPanel.getByText(/Vil du virkelig slette din konto/).waitFor();
  await accountPanel.getByRole("button", { name: "Annullér", exact: true }).click();
  console.log("PASS student account deletion requires confirmation and can be cancelled");

  const setLessonStatus = async (status) => {
    const responseStatus = await page.evaluate(async ({ url, status }) => {
      const response = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      return response.status;
    }, { url: `${apiUrl}/lessons/lesson-1`, status });
    assert.equal(responseStatus, 200);
    await page.reload({ waitUntil: "networkidle" });
    await openStudentExtras(page);
  };
  role = "STUDENT";
  await page.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await openStudentExtras(page);
  const studentCalendarPanel = page.locator("#undervisning");
  await studentCalendarPanel.getByText("Klaverlektion · Test Lærer", { exact: true }).waitFor();
  await setLessonStatus("CANCELLED");
  await studentCalendarPanel.getByText("Du har ingen kommende undervisningstider endnu. Når din lærer planlægger en tid, vises den her.", { exact: true }).waitFor();
  assert.equal(await studentCalendarPanel.getByText("Klaverlektion · Test Lærer", { exact: true }).count(), 0);
  await setLessonStatus("SCHEDULED");
  await studentCalendarPanel.getByText("Klaverlektion · Test Lærer", { exact: true }).waitFor();
  await setLessonStatus("COMPLETED");
  await studentCalendarPanel.getByText("Du har ingen kommende undervisningstider endnu. Når din lærer planlægger en tid, vises den her.", { exact: true }).waitFor();
  console.log("PASS student calendar reflects cancelled and completed lessons after refresh");

  assert.deepEqual(errors, [], "Learning-journey pages must not throw uncaught browser errors.");
  console.log("PASS no uncaught browser JavaScript errors during the learning journey");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
