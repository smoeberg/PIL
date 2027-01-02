/* global process, console */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createRequire } from "node:module";
import { openStudentExtras } from "./browser-student.mjs";

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) throw new Error("PLAYWRIGHT_MODULE_PATH must point to the installed Playwright package.");
const require = createRequire(import.meta.url);
const { chromium } = require(modulePath);
const baseUrl = process.env.PIL_BROWSER_BASE_URL ?? "http://localhost:3100";
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const artifactDir = process.env.PIL_BROWSER_ARTIFACT_DIR ?? "playwright-demo-artifacts";
const teacherEmail = "demo.laerer@example.test";
const studentEmail = "demo.elev@example.test";
const assignmentTitle = "G-dur skala og Menuet i G";
const reflection = "Jeg kan spille skalaen mere jævnt efter at have øvet langsomt.";
const sharedFeedback = "Godt arbejde. Fortsæt med en rolig og jævn puls.";
const browser = await chromium.launch({ headless: true });
const contexts = [];
const pages = [];
const pageErrors = [];

await mkdir(artifactDir, { recursive: true });

async function signIn(email, label) {
  const context = await browser.newContext();
  contexts.push({ context, label });
  await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
  const response = await context.request.post(`${apiUrl}/auth/dev-login`, { data: { email } });
  assert.equal(response.status(), 200, `Dev-login must succeed for ${email}.`);
  const cookies = await context.cookies(apiUrl);
  const cookie = cookies.find((item) => item.name === "pil.token");
  assert.ok(cookie?.httpOnly, "Authentication must use the HttpOnly session cookie.");
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(`${label}: ${error.message}`));
  pages.push({ page, label });
  return { context, page };
}

async function openTeacherStudentProfile(page) {
  await page.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: /Hej,/ }).waitFor();
  const studentRow = page.locator("#elever");
  await studentRow.getByRole("button", { name: "Vis profil", exact: true }).click();
  const profile = page.getByRole("region", { name: "Elevprofil: Demo Elev" });
  await profile.waitFor({ state: "visible" });
  return profile;
}

try {
  const student = await signIn(studentEmail, "demo-elev");
  await student.page.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await student.page.getByRole("heading", { name: "Lektier fra din lærer" }).waitFor();

  const task = student.page.locator("#mine-lektier");
  await task.getByText(assignmentTitle, { exact: false }).first().waitFor();
  await task.getByRole("button", { name: "Start øvesession", exact: true }).first().click();
  await task.getByText(/Session i gang/).waitFor();

  const firstStep = task.locator("input.task-check").first();
  const progressResponsePromise = student.page.waitForResponse((response) =>
    response.url().includes("/practice-sessions/") &&
    response.url().endsWith("/progress") &&
    response.request().method() === "PUT",
  );
  await firstStep.check();
  const progressResponse = await progressResponsePromise;
  assert.equal(progressResponse.status(), 200, "The student's step completion must persist.");

  await student.page.getByPlaceholder("Hvordan gik det? Skriv en refleksion til din øvesession...").fill(reflection);
  await task.getByRole("button", { name: "Gem din tekst", exact: true }).click();
  await task.getByText("Din refleksion er gemt.", { exact: true }).waitFor();
  console.log("PASS demo student starts a real practice session, persists step progress and saves a reflection.");

  await openStudentExtras(student.page);
  const sharingPanel = student.page.locator("#refleksionsdeling");
  await sharingPanel.waitFor({ state: "visible" });
  await sharingPanel.getByText(reflection, { exact: true }).waitFor();
  await sharingPanel.getByText("Privat – kun synlig for dig", { exact: true }).waitFor();
  assert.equal(await sharingPanel.getByRole("button", { name: "Del med min lærer", exact: true }).count(), 1);
  await sharingPanel.getByRole("button", { name: "Del med min lærer", exact: true }).click();
  await sharingPanel.getByText("Delt med din nuværende lærer", { exact: true }).waitFor();
  console.log("PASS the student's reflection is private by default and becomes visible only after explicit sharing.");

  const teacher = await signIn(teacherEmail, "demo-laerer");
  const profile = await openTeacherStudentProfile(teacher.page);
  await profile.getByText(assignmentTitle, { exact: false }).first().waitFor();
  await profile.getByText(reflection, { exact: false }).waitFor();
  const stats = profile.locator(".goal-item");
  assert.equal(await stats.filter({ hasText: "Lektier" }).locator("strong").textContent(), "1");
  assert.equal(await stats.filter({ hasText: "Øvesessioner" }).locator("strong").textContent(), "1");
  console.log("PASS the teacher sees the same seeded assignment, completed practice session and explicitly shared reflection.");

  const feedbackPanel = teacher.page.locator("#progression");
  await feedbackPanel.getByLabel("Lektie").selectOption({ label: assignmentTitle });
  await feedbackPanel.getByLabel("Feedback til eleven").fill(sharedFeedback);
  const feedbackResponsePromise = teacher.page.waitForResponse((response) =>
    response.request().method() === "POST" &&
    /\/assignments\/[^/]+\/feedback$/.test(response.url().split("?")[0]),
  );
  await feedbackPanel.getByRole("button", { name: "Del feedback", exact: true }).click();
  const feedbackResponse = await feedbackResponsePromise;
  const feedbackBody = await feedbackResponse.json().catch(() => null);
  assert.equal(feedbackResponse.status(), 201, `Teacher feedback must persist: ${JSON.stringify(feedbackBody)}`);
  await feedbackPanel.getByText("Feedbacken er delt med eleven.", { exact: true }).waitFor();

  await student.page.reload({ waitUntil: "networkidle" });
  await openStudentExtras(student.page);
  await student.page.locator("#historik").getByText(sharedFeedback, { exact: false }).waitFor();
  console.log("PASS teacher feedback is persisted and visible to the student after a fresh page load.");
  assert.deepEqual(pageErrors, [], "The real demo journey must not produce uncaught browser errors.");
  console.log("PASS no uncaught browser JavaScript errors during the real demo journey.");
} catch (error) {
  await Promise.all(pages.map(async ({ page, label }) => {
    await page.screenshot({ path: join(artifactDir, `failure-${label}.png`), fullPage: true }).catch(() => undefined);
  }));
  throw error;
} finally {
  await Promise.all(contexts.map(async ({ context, label }) => {
    await context.tracing.stop({ path: join(artifactDir, `trace-${label}.zip`) }).catch(() => undefined);
    await context.close().catch(() => undefined);
  }));
  await browser.close();
}
