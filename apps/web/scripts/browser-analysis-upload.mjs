/* global process, console */
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import { openStudentExtras } from "./browser-student.mjs";

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) throw new Error("PLAYWRIGHT_MODULE_PATH must point to the installed Playwright package.");
const bridgeKey = process.env.MUSE_BRIDGE_API_KEY;
if (!bridgeKey) throw new Error("MUSE_BRIDGE_API_KEY must be set for the real analysis journey.");
const require = createRequire(import.meta.url);
const { chromium } = require(modulePath);
const baseUrl = process.env.PIL_BROWSER_BASE_URL ?? "http://localhost:3100";
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const relationshipId = "33333333-3333-4333-8333-333333333333";
const pieceVersionId = "45454545-4545-4545-8545-454545454545";
const assignmentTitle = `Reel analyse- og upload-test ${Date.now()}`;
const suggestion = "Øv overgangen langsomt og lyt efter den rolige puls.";
const audioBytes = Buffer.from("real-browser-audio-bytes");
const browser = await chromium.launch({ headless: true });
const contexts = [];
const pageErrors = [];

async function signIn(email, label) {
  const context = await browser.newContext();
  contexts.push({ context, label });
  const response = await context.request.post(`${apiUrl}/auth/dev-login`, { data: { email } });
  assert.equal(response.status(), 200, `Dev-login must succeed for ${label}.`);
  const page = await context.newPage();
  page.on("pageerror", (error) => pageErrors.push(`${label}: ${error.message}`));
  return { context, page };
}

async function apiJson(response, expectedStatus, label) {
  const body = await response.json().catch(() => null);
  assert.equal(response.status(), expectedStatus, `${label}: HTTP ${response.status()} ${JSON.stringify(body)}`);
  return body;
}

try {
  const teacher = await signIn("maria@example.test", "teacher");
  const createdAssignmentResponse = await teacher.context.request.post(`${apiUrl}/assignments`, {
    data: {
      relationshipId,
      pieceVersionId,
      title: assignmentTitle,
      instructions: "Brug den rolige puls i hele øveforløbet.",
      steps: [{ title: "Rolig skala", instruction: "Spil jævnt." }],
    },
  });
  const assignment = await apiJson(createdAssignmentResponse, 201, "create assignment");

  const student = await signIn("alma@example.test", "student");
  await student.page.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await student.page.getByRole("heading", { name: "Lektier fra din lærer" }).waitFor();
  await openStudentExtras(student.page);
  const recordingPanel = student.page.locator("#mine-optagelser");
  await recordingPanel.waitFor({ state: "visible" });
  await recordingPanel.locator("select").first().selectOption(assignment.id);
  await recordingPanel.locator("select").nth(1).selectOption("TEACHER");
  await recordingPanel.getByRole("button", { name: "Upload optagelse", exact: true }).click();
  await recordingPanel.getByText("Vælg en lydfil eller optag med mikrofonen, før du gemmer.", { exact: true }).waitFor();
  console.log("PASS real student GUI requires a file before creating an audio asset");

  await recordingPanel.locator("#optagelse-fil").setInputFiles({
    name: "real-e2e.webm",
    mimeType: "audio/webm",
    buffer: audioBytes,
  });
  const assetResponsePromise = student.page.waitForResponse((response) =>
    response.url().endsWith("/audio-assets") && response.request().method() === "POST",
  );
  const uploadResponsePromise = student.page.waitForResponse((response) =>
    response.url().endsWith("/file") && response.request().method() === "POST",
  );
  await recordingPanel.getByRole("button", { name: "Upload optagelse", exact: true }).click();
  const asset = await apiJson(await assetResponsePromise, 201, "GUI audio asset creation");
  const uploaded = await apiJson(await uploadResponsePromise, 200, "GUI audio upload");
  await student.page.getByText("Optagelsen er uploadet og gemt i databasen.", { exact: true }).first().waitFor();
  console.log("PASS real student GUI upload reaches API and persistent storage");

  const repeatedUpload = await student.context.request.post(`${apiUrl}/audio-assets/${asset.id}/file`, {
    headers: { "content-type": "application/octet-stream" },
    data: audioBytes,
  });
  const repeated = await apiJson(repeatedUpload, 200, "idempotent audio upload");
  assert.equal(repeated.checksum, uploaded.checksum);
  assert.equal(repeated.byteSize, audioBytes.byteLength);
  const changedUpload = await student.context.request.post(`${apiUrl}/audio-assets/${asset.id}/file`, {
    headers: { "content-type": "application/octet-stream" },
    data: Buffer.from("changed-real-browser-audio-bytes"),
  });
  assert.equal(changedUpload.status(), 409);
  const download = await student.context.request.get(`${apiUrl}/audio-assets/${asset.id}/file`);
  assert.equal(download.status(), 200);
  assert.equal(Buffer.from(await download.body()).toString(), audioBytes.toString());
  console.log("PASS real API accepts identical bytes and rejects a changed file without replacing it");

  const oversizedBytes = Buffer.alloc(25 * 1024 * 1024 + 1, 1);
  await recordingPanel.locator("#optagelse-fil").setInputFiles({
    name: "for-stor.webm",
    mimeType: "audio/webm",
    buffer: oversizedBytes,
  });
  const retryAssetResponsePromise = student.page.waitForResponse((response) =>
    response.url().endsWith("/audio-assets") && response.request().method() === "POST",
  );
  const oversizedUploadResponsePromise = student.page.waitForResponse((response) =>
    response.url().endsWith("/file") && response.request().method() === "POST",
  );
  await recordingPanel.getByRole("button", { name: "Upload optagelse", exact: true }).click();
  const retryAsset = await apiJson(await retryAssetResponsePromise, 201, "create asset for oversized upload");
  assert.equal((await oversizedUploadResponsePromise).status(), 413);
  await recordingPanel.getByText("Filen kunne ikke uploades. Prøv igen – samme optagelse genbruges.", { exact: true }).waitFor();

  const replacementBytes = Buffer.from("replacement-audio-after-413");
  await recordingPanel.locator("#optagelse-fil").setInputFiles({
    name: "replacement.webm",
    mimeType: "audio/webm",
    buffer: replacementBytes,
  });
  const replacementUploadResponsePromise = student.page.waitForResponse((response) =>
    response.url().endsWith("/file") && response.request().method() === "POST",
  );
  await recordingPanel.getByRole("button", { name: "Prøv upload igen", exact: true }).click();
  const replacementUpload = await apiJson(await replacementUploadResponsePromise, 200, "retry with replacement file");
  await student.page.getByText("Optagelsen er uploadet og gemt i databasen.", { exact: true }).first().waitFor();
  assert.notEqual(retryAsset.id, asset.id);
  const assetsResponse = await student.context.request.get(`${apiUrl}/audio-assets`);
  const assets = await apiJson(assetsResponse, 200, "list assets after retry");
  assert.equal(assets.filter((item) => item.assignmentId === assignment.id && item.kind === "STUDENT_RECORDING").length, 2);
  const replacementDownload = await student.context.request.get(`${apiUrl}/audio-assets/${retryAsset.id}/file`);
  assert.equal(replacementDownload.status(), 200);
  assert.equal(Buffer.from(await replacementDownload.body()).toString(), replacementBytes.toString());
  assert.equal(replacementUpload.checksum.length > 0, true);
  console.log("PASS real GUI rejects an oversized file and retries the same asset with a newly selected smaller file");

  const jobResponse = await student.context.request.post(`${apiUrl}/audio-assets/${asset.id}/analysis-jobs`, {
    data: { engineName: "muse", engineVersion: "0.1" },
  });
  const job = await apiJson(jobResponse, 202, "create analysis job");
  const claimResponse = await student.context.request.post(`${apiUrl}/bridge/analysis-jobs/${job.id}/claim`, {
    headers: { "x-api-key": bridgeKey },
  });
  await apiJson(claimResponse, 200, "claim analysis job");
  const interpretationResponse = await student.context.request.post(`${apiUrl}/bridge/analysis-jobs/${job.id}/interpretations`, {
    headers: { "x-api-key": bridgeKey },
    data: { suggestion, modelVersion: "test-model" },
  });
  const interpretation = await apiJson(interpretationResponse, 201, "create AI interpretation");
  const completedResponse = await student.context.request.patch(`${apiUrl}/bridge/analysis-jobs/${job.id}/status`, {
    headers: { "x-api-key": bridgeKey },
    data: { status: "COMPLETED" },
  });
  await apiJson(completedResponse, 200, "complete analysis job");

  const studentRaw = await student.context.request.get(`${apiUrl}/analysis-jobs/${job.id}`);
  assert.equal(studentRaw.status(), 403);
  const teacherRaw = await teacher.context.request.get(`${apiUrl}/analysis-jobs/${job.id}`);
  const raw = await apiJson(teacherRaw, 200, "teacher analysis detail");
  assert.equal(raw.interpretations[0].suggestion, suggestion);
  console.log("PASS real API hides raw analysis from the student and shows it to the active teacher");

  const outsider = await signIn("kaj@example.test", "outsider");
  const outsiderRaw = await outsider.context.request.get(`${apiUrl}/analysis-jobs/${job.id}`);
  assert.equal(outsiderRaw.status(), 403);
  const outsiderSafe = await outsider.context.request.get(`${apiUrl}/student/analysis-jobs`);
  assert.equal(outsiderSafe.status(), 403);
  const studentAccept = await student.context.request.post(
    `${apiUrl}/analysis-jobs/${job.id}/interpretations/${interpretation.id}/decision`,
    { data: { status: "ACCEPTED" } },
  );
  assert.equal(studentAccept.status(), 403);
  console.log("PASS real API rejects outsider access and student teacher-decisions");

  const decisionResponse = await teacher.context.request.post(
    `${apiUrl}/analysis-jobs/${job.id}/interpretations/${interpretation.id}/decision`,
    { data: { status: "ACCEPTED" } },
  );
  await apiJson(decisionResponse, 200, "teacher analysis decision");
  const safeResponse = await student.context.request.get(`${apiUrl}/student/analysis-jobs`);
  const safeJobs = await apiJson(safeResponse, 200, "student approved analysis projection");
  const safeJob = safeJobs.find((item) => item.id === job.id);
  assert.equal(safeJob.interpretations.length, 1);
  assert.equal(safeJob.interpretations[0].content, suggestion);
  assert.equal(Object.hasOwn(safeJob, "observations"), false);
  await student.page.reload({ waitUntil: "networkidle" });
  await openStudentExtras(student.page);
  await student.page.getByText(suggestion, { exact: true }).waitFor();
  await student.page.locator("#mine-optagelser").getByText("Analyse gennemført", { exact: true }).first().waitFor();
  console.log("PASS real browser reloads analysis job status from the safe student projection");
  console.log("PASS real browser shows only teacher-approved analysis feedback to the student");

  assert.deepEqual(pageErrors, [], "The real analysis journey must not produce uncaught browser errors.");
  console.log("PASS no uncaught browser JavaScript errors during real analysis journey");
} finally {
  await Promise.all(contexts.map(({ context }) => context.close().catch(() => undefined)));
  await browser.close();
}
