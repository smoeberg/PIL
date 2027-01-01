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
const artifactDir = process.env.PIL_BROWSER_ARTIFACT_DIR ?? "playwright-artifacts";
const reflection = "Jeg holder bedre styr på dynamikken nu.";
// Keep in sync with the stable demo student ID in packages/database/prisma/seed.ts.
const studentId = "22222222-2222-4222-8222-222222222222";
const browser = await chromium.launch({ headless: true });
const contexts = [];
const pages = [];
const pageErrors = [];

await mkdir(artifactDir, { recursive: true });

async function signIn(email, label) {
  const context = await browser.newContext();
  contexts.push({ context, label });
  await context.tracing.start({ screenshots: true, snapshots: true, sources: true });
  const response = await context.request.post(`${apiUrl}/auth/dev-login`, {
    data: { email },
  });
  assert.equal(response.status(), 200, `Dev-login must succeed for ${email}.`);
  const cookies = await context.cookies(apiUrl);
  const sessionCookie = cookies.find((cookie) => cookie.name === "pil.token");
  assert.ok(sessionCookie?.httpOnly, "The browser must authenticate through the HttpOnly session cookie.");
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(`${label}: ${error.message}`));
  pages.push({ page, label });
  return { context, page };
}

async function openStudentProfile(page) {
  await page.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: /Hej,/ }).waitFor();
  await page.locator("#elever").getByRole("button", { name: "Vis profil", exact: true }).click();
  const profile = page.getByRole("region", { name: "Elevprofil: Alma Jensen" });
  await profile.waitFor({ state: "visible" });
  return profile;
}

try {
  const alma = await signIn("alma@example.test", "Alma");
  await alma.page.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await alma.page.getByRole("heading", { name: "Lektier fra din lærer" }).waitFor();
  await openStudentExtras(alma.page);
  const sharingPanel = alma.page.locator("#refleksionsdeling");
  await sharingPanel.waitFor({ state: "visible" });
  assert.equal(await sharingPanel.getByRole("button", { name: "Del med min lærer" }).count(), 0);
  assert.equal(await sharingPanel.getByText(reflection, { exact: true }).count(), 0);
  console.log("PASS student reflections are private by default and no old reflection is shared");

  await alma.page.locator("#mine-lektier").getByRole("button", { name: "Start øvesession" }).first().click();
  await alma.page.locator("#mine-lektier").getByText(/Session i gang/).waitFor();
  const firstStep = alma.page.locator("#mine-lektier input.task-check").first();
  const progressResponsePromise = alma.page.waitForResponse((response) =>
    response.url().includes("/practice-sessions/") &&
    response.url().endsWith("/progress") &&
    response.request().method() === "PUT",
  );
  await firstStep.click();
  assert.equal((await progressResponsePromise).status(), 200);
  await alma.page.getByPlaceholder("Hvordan gik det? Skriv en refleksion til din øvesession...").fill(reflection);
  await alma.page.locator("#mine-lektier").getByRole("button", { name: "Gem refleksion", exact: true }).click();
  await alma.page.locator("#mine-lektier").getByText("Din refleksion er gemt i databasen.", { exact: true }).waitFor();
  await sharingPanel.getByText(reflection, { exact: true }).waitFor();
  await sharingPanel.getByText("Privat – kun synlig for dig", { exact: true }).waitFor();
  assert.equal(await sharingPanel.getByRole("button", { name: "Del med min lærer" }).count(), 1);
  const endSession = alma.page.locator("#mine-lektier").getByRole("button", { name: "Afslut øvesession", exact: true });
  if (await endSession.count()) await endSession.click();
  console.log("PASS student creates a reflection through the GUI and it remains private");

  const maria = await signIn("maria@example.test", "Maria");
  const progressionResponse = await maria.context.request.put(
    `${apiUrl}/teacher/students/${studentId}/progression-profile`,
    { data: { targetLevelNumber: 2 } },
  );
  assert.equal(progressionResponse.status(), 200, "The active teacher must be able to set the student's target level.");
  await sharingPanel.getByRole("button", { name: "Del med min lærer", exact: true }).click();
  await sharingPanel.getByText("Delt med din nuværende lærer", { exact: true }).waitFor();
  const mariaProfile = await openStudentProfile(maria.page);
  await mariaProfile.getByText(reflection, { exact: false }).waitFor();
  const seededAssignment = mariaProfile.getByText("G-dur skala og Menuet i G", { exact: false });
  assert.ok(await seededAssignment.count() >= 1, "The seeded assignment must be visible in the student profile.");
  await seededAssignment.first().waitFor({ state: "visible" });
  const profileStats = mariaProfile.locator(".goal-item");
  assert.equal(await profileStats.filter({ hasText: "Lektier" }).locator("strong").textContent(), "1");
  assert.equal(await profileStats.filter({ hasText: "Øvesessioner" }).locator("strong").textContent(), "1");
  const targetLevelLocator = profileStats.filter({ hasText: "Målniveau" }).locator("strong");
  await mariaProfile.getByText(/^2\s·/).waitFor();
  const targetLevel = await targetLevelLocator.textContent();
  assert.match(targetLevel ?? "", /^2\s·/);

  const sharedFeedback = "Flot dynamik i anden frase – hold tempoet roligt.";
  const notificationBeforeResponse = await alma.context.request.get(`${apiUrl}/notifications`);
  assert.equal(notificationBeforeResponse.status(), 200);
  const notificationsBefore = JSON.stringify(await notificationBeforeResponse.json());
  const feedbackPanel = maria.page.locator("#progression");
  await feedbackPanel.getByLabel("Lektie").selectOption({ label: "G-dur skala og Menuet i G" });
  await feedbackPanel.getByLabel("Feedback til eleven").fill(sharedFeedback);
  const feedbackResponsePromise = maria.page.waitForResponse((response) =>
    response.request().method() === "POST" && /\/assignments\/[^/]+\/feedback$/.test(response.url().split("?")[0]),
  );
  await feedbackPanel.getByRole("button", { name: "Del feedback", exact: true }).click();
  const feedbackResponse = await feedbackResponsePromise;
  assert.equal(
    feedbackResponse.status(),
    201,
    `Teacher feedback API request failed: ${feedbackResponse.status()} ${await feedbackResponse.text()}`,
  );
  const feedbackUiResult = feedbackPanel.getByText(/Feedbacken er delt med eleven\.|Kunne ikke dele feedbacken\./);
  await feedbackUiResult.waitFor();
  const feedbackUiMessage = await feedbackUiResult.textContent();
  assert.equal(
    feedbackUiMessage,
    "Feedbacken er delt med eleven.",
    `Feedback API returned HTTP ${feedbackResponse.status()}, but the teacher UI reported: ${feedbackUiMessage}`,
  );
  await mariaProfile.getByText(sharedFeedback, { exact: false }).waitFor();
  const notificationAfterResponse = await alma.context.request.get(`${apiUrl}/notifications`);
  assert.equal(notificationAfterResponse.status(), 200);
  const notificationsAfter = JSON.stringify(await notificationAfterResponse.json());
  assert.ok(
    notificationsAfter.includes("TEACHER_FEEDBACK_SHARED") && notificationsAfter !== notificationsBefore,
    "Sharing feedback must persist a student notification.",
  );
  assert.equal(
    notificationsAfter.includes(sharedFeedback),
    false,
    "The notification payload must not contain the feedback text.",
  );
  await alma.page.reload({ waitUntil: "networkidle" });
  await openStudentExtras(alma.page);
  const studentHistory = alma.page.locator("#historik");
  await studentHistory.getByText(sharedFeedback, { exact: false }).waitFor();
  console.log("PASS teacher shares feedback through the GUI and the student receives it in history and notifications");

  const privateNote = "Privat note til Maria – må ikke følge med til næste lærer.";
  await mariaProfile.getByLabel("Ny note eller redigering").fill(privateNote);
  await mariaProfile.getByRole("button", { name: "Gem privat note", exact: true }).click();
  await mariaProfile.getByText(privateNote, { exact: true }).waitFor();
  console.log("PASS real student profile loads assignment, practice history, progression and relationship-scoped private notes");
  console.log("PASS explicit sharing lets the current teacher see the reflection");

  await sharingPanel.getByRole("button", { name: "Tilbagekald deling", exact: true }).click();
  await sharingPanel.getByText("Privat – kun synlig for dig", { exact: true }).waitFor();
  await maria.page.reload({ waitUntil: "networkidle" });
  const mariaProfileAfterRevoke = await openStudentProfile(maria.page);
  assert.equal(await mariaProfileAfterRevoke.getByText(reflection, { exact: false }).count(), 0);
  console.log("PASS revoking sharing removes the reflection from the current teacher's view");

  const almaRelationshipRow = maria.page
    .locator("#relationer .activity-item")
    .filter({ hasText: "Alma Jensen" });
  assert.equal(await almaRelationshipRow.count(), 1, "Maria must have exactly one active relationship row for Alma.");
  await almaRelationshipRow.getByRole("button", { name: "Afslut", exact: true }).click();
  const endRelationshipResponsePromise = maria.page.waitForResponse((response) =>
    response.url().includes("/relationships/") &&
    response.url().endsWith("/end") &&
    response.request().method() === "POST",
  );
  await almaRelationshipRow.getByRole("button", { name: "Ja, afslut", exact: true }).click();
  const endRelationshipResponse = await endRelationshipResponsePromise;
  const endRelationshipBody = await endRelationshipResponse.json().catch(() => null);
  assert.equal(
    endRelationshipResponse.status(),
    200,
    `Ending Alma's teaching relationship must succeed; received HTTP ${endRelationshipResponse.status()}: ${JSON.stringify(endRelationshipBody)}`,
  );
  assert.equal(endRelationshipBody?.status, "ENDED", "The API must persist the relationship as ENDED.");
  await almaRelationshipRow.waitFor({ state: "detached" });
  await maria.page.reload({ waitUntil: "networkidle" });
  assert.equal(await maria.page.locator("#elever").getByText("Alma Jensen", { exact: true }).count(), 0);
  const mariaSessions = await maria.context.request.get(`${apiUrl}/practice-sessions`);
  assert.equal(mariaSessions.status(), 200);
  assert.equal(JSON.stringify(await mariaSessions.json()).includes(reflection), false);
  console.log("PASS former teacher loses access after the teaching relationship ends");

  const kaj = await signIn("kaj@example.test", "Kaj");
  await kaj.page.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  await kaj.page.getByLabel("Elevens e-mail").fill("alma@example.test");
  await kaj.page.getByLabel("Navn (valgfri)").fill("Alma Jensen");
  await kaj.page.getByRole("button", { name: "Send invitation", exact: true }).click();
  await kaj.page.getByText("Invitationen er oprettet, og e-mailen ligger i afsendelseskøen.", { exact: true }).waitFor();

  await alma.page.reload({ waitUntil: "networkidle" });
  await openStudentExtras(alma.page);
  await alma.page.getByText(/Kaj Møller har inviteret dig som elev/).waitFor();
  await alma.page.getByRole("button", { name: "Accepter invitation", exact: true }).click();
  await alma.page.locator("#mine-lektier").getByText("Velkommen – din lærer kan nu følge din progression.", { exact: true }).waitFor();

  await kaj.page.reload({ waitUntil: "networkidle" });
  const kajProfileBeforeShare = await openStudentProfile(kaj.page);
  assert.equal(await kajProfileBeforeShare.getByText(reflection, { exact: false }).count(), 0);
  assert.equal(await kajProfileBeforeShare.getByText(privateNote, { exact: true }).count(), 0,
    "A new teacher must never receive the previous teacher's private teaching notes.");
  const kajSessionsBeforeShare = await kaj.context.request.get(`${apiUrl}/practice-sessions`);
  assert.equal(kajSessionsBeforeShare.status(), 200);
  assert.equal(JSON.stringify(await kajSessionsBeforeShare.json()).includes(reflection), false);
  console.log("PASS new teacher cannot see a historical reflection before the student shares it");

  await sharingPanel.getByRole("button", { name: "Del med min lærer", exact: true }).click();
  await sharingPanel.getByText("Delt med din nuværende lærer", { exact: true }).waitFor();
  await kaj.page.reload({ waitUntil: "networkidle" });
  const kajProfileAfterShare = await openStudentProfile(kaj.page);
  await kajProfileAfterShare.getByText(reflection, { exact: false }).waitFor();

  const kajSessionsAfterShare = await kaj.context.request.get(`${apiUrl}/practice-sessions`);
  assert.equal(kajSessionsAfterShare.status(), 200);
  const visibleSessions = await kajSessionsAfterShare.json();
  const sharedHistoricalSession = visibleSessions.find((session) => session.reflection === reflection);
  assert.ok(sharedHistoricalSession, "The new teacher must receive the explicitly shared historical reflection.");
  assert.equal(sharedHistoricalSession.reflectionShared, true);
  assert.deepEqual(sharedHistoricalSession.progress, [], "Historical reflection sharing must not reveal old session progress.");
  assert.deepEqual(sharedHistoricalSession.assignment.steps, [], "Historical reflection sharing must not reveal old assignment steps.");
  assert.equal(await kajProfileAfterShare.getByText("G-dur skala", { exact: false }).count(), 0);
  console.log("PASS new teacher sees only the explicitly shared historical reflection, not old progress or assignment steps");

  assert.deepEqual(pageErrors, [], "The reflection-sharing journey must not produce uncaught browser errors.");
  console.log("PASS no uncaught browser JavaScript errors during reflection sharing");
} catch (error) {
  await Promise.all(pages.map(async ({ page, label }) => {
    await page.screenshot({ path: join(artifactDir, `failure-${label.toLowerCase()}.png`), fullPage: true }).catch(() => undefined);
  }));
  throw error;
} finally {
  await Promise.all(contexts.map(async ({ context, label }) => {
    await context.tracing.stop({ path: join(artifactDir, `trace-${label.toLowerCase()}.zip`) }).catch(() => undefined);
    await context.close().catch(() => undefined);
  }));
  await browser.close();
}
