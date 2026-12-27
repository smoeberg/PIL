import assert from "node:assert/strict";
import { PrismaClient } from "@pil/database";
import { createConfiguredSourceStorage } from "./storage-factory.js";

const ids = {
  teacher: "b1818181-1818-4181-8181-181818181818",
  student: "b2828282-2828-4282-8282-282828282828",
  outsider: "b2929292-2929-4292-9292-292929292929",
  relationship: "b3838383-3838-4383-8383-383838383838",
  piece: "b4848484-4848-4484-8484-484848484848",
  pieceVersion: "b5858585-8585-4585-8585-585858585858",
};
const prisma = new PrismaClient();
const storage = createConfiguredSourceStorage("AUDIO_STORAGE_DIR", ".pil-audio");
const api = "http://127.0.0.1:4000";
let assignmentId: string | undefined;
let assetId: string | undefined;
let jobId: string | undefined;
let feedbackId: string | undefined;
let storedKey: string | undefined;
let teacherToken = "";
let studentToken = "";
let outsiderToken = "";

function wavFixture(): Buffer {
  const sampleRate = 16000;
  const samples = sampleRate;
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i += 1) {
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 5000), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

async function request(path: string, init: RequestInit = {}) {
  const response = await fetch(`${api}${path}`, init);
  const body = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  return { response, body };
}

function auth(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

async function login(email: string): Promise<string> {
  const { response, body } = await request("/auth/dev-login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  assert.equal(response.status, 200, JSON.stringify(body));
  return body.token as string;
}

async function cleanup() {
  const assignments = await prisma.assignment.findMany({ where: { relationshipId: ids.relationship }, select: { id: true } });
  const assignmentIds = assignments.map((item) => item.id);
  const assets = await prisma.audioAsset.findMany({ where: { assignmentId: { in: assignmentIds } }, select: { id: true, storageKey: true } });
  const assetIds = assets.map((item) => item.id);
  if (assetIds.length) {
    await prisma.feedback.deleteMany({ where: { audioAssetId: { in: assetIds } } });
    await prisma.audioAnalysisJob.deleteMany({ where: { audioAssetId: { in: assetIds } } });
    for (const asset of assets) if (asset.storageKey) await storage.remove(asset.storageKey).catch(() => undefined);
    await prisma.audioAsset.deleteMany({ where: { id: { in: assetIds } } });
  }
  if (assignmentIds.length) {
    await prisma.feedback.deleteMany({ where: { assignmentId: { in: assignmentIds } } });
    await prisma.assignment.deleteMany({ where: { id: { in: assignmentIds } } });
  }
  await prisma.teachingRelationship.deleteMany({ where: { id: ids.relationship } });
  await prisma.piece.deleteMany({ where: { id: ids.piece } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.teacher, ids.student, ids.outsider] } } });
}

async function seedApiFixture() {
  await cleanup();
  await prisma.user.createMany({ data: [
    { id: ids.teacher, displayName: "Compose Golden Path teacher", email: "compose-golden-teacher@pil.invalid", role: "TEACHER" },
    { id: ids.student, displayName: "Compose Golden Path student", email: "compose-golden-student@pil.invalid", role: "STUDENT" },
    { id: ids.outsider, displayName: "Compose Golden Path outsider", email: "compose-golden-outsider@pil.invalid", role: "TEACHER" },
  ] });
  await prisma.teachingRelationship.create({
    data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
  });
  await prisma.piece.create({
    data: {
      id: ids.piece,
      title: "Compose Golden Path synthetic piece",
      createdById: ids.teacher,
      versions: { create: { id: ids.pieceVersion, version: 1, sourceKind: "MUSICXML" } },
    },
  });
  await prisma.musicStructure.create({
    data: {
      pieceVersionId: ids.pieceVersion,
      measures: [{ id: "compose-e2e-measure-1", partId: "P1", index: 0, sourceNumber: "1", duration: { numerator: 1, denominator: 1 }, staffIds: ["staff-1"], voiceIds: ["voice-1"], noteCount: 1 }],
      events: [{ id: "compose-e2e-event-1", partId: "P1", measureId: "compose-e2e-measure-1", staffId: "staff-1", voiceId: "voice-1", onset: { numerator: 0, denominator: 1 }, duration: { numerator: 1, denominator: 4 }, pitch: { step: "C", alter: 0, octave: 4 }, isRest: false, isGrace: false, isChordTone: false, tieStart: false, tieStop: false }],
    },
  });

  teacherToken = await login("compose-golden-teacher@pil.invalid");
  studentToken = await login("compose-golden-student@pil.invalid");
  outsiderToken = await login("compose-golden-outsider@pil.invalid");

  const assignment = await request("/assignments", {
    method: "POST",
    headers: { ...auth(teacherToken), "content-type": "application/json" },
    body: JSON.stringify({
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "Compose Golden Path assignment",
      instructions: "Play the first measure slowly.",
      passages: [{
        anchor: { schema: "pil.musical-anchor", version: 1, pieceVersionId: ids.pieceVersion, selection: { type: "point", start: { measureId: "compose-e2e-measure-1" } } },
        instruction: "Repeat the first measure.",
      }],
    }),
  });
  assert.equal(assignment.response.status, 201, JSON.stringify(assignment.body));
  assignmentId = assignment.body.id as string;

  const visibleAssignment = await request("/assignments", { headers: auth(studentToken) });
  assert.equal(visibleAssignment.response.status, 200);
  assert.ok(visibleAssignment.body.some((item: { id: string }) => item.id === assignmentId));

  const asset = await request("/audio-assets", {
    method: "POST",
    headers: { ...auth(studentToken), "content-type": "application/json" },
    body: JSON.stringify({ kind: "STUDENT_RECORDING", assignmentId, pieceVersionId: ids.pieceVersion, format: "audio/wav", durationSec: 1, sharingScope: "ASSIGNMENT" }),
  });
  assert.equal(asset.response.status, 201, JSON.stringify(asset.body));
  assetId = asset.body.id as string;
  assert.equal(asset.body.storageKey, undefined);

  const upload = await request(`/audio-assets/${assetId}/file`, {
    method: "POST",
    headers: { ...auth(studentToken), "content-type": "application/octet-stream" },
    body: wavFixture(),
  });
  assert.equal(upload.response.status, 200, JSON.stringify(upload.body));
  const stored = await prisma.audioAsset.findUniqueOrThrow({ where: { id: assetId }, select: { storageKey: true } });
  storedKey = stored.storageKey;

  const start = await request(`/audio-assets/${assetId}/analysis-jobs`, {
    method: "POST",
    headers: { ...auth(studentToken), "content-type": "application/json" },
    body: JSON.stringify({ engineName: "Muse", engineVersion: "compose-golden-path-fixture" }),
  });
  assert.equal(start.response.status, 202, JSON.stringify(start.body));
  jobId = start.body.id as string;
  assert.equal(start.body.status, "PENDING");
  assert.ok(start.body.studentScoreLayerRevisionId);

  const queue = await request("/teacher/analysis-jobs", { headers: auth(teacherToken) });
  assert.equal(queue.response.status, 200);
  assert.ok(queue.body.some((job: { id: string }) => job.id === jobId));
  const forbidden = await request(`/analysis-jobs/${jobId}`, { headers: auth(outsiderToken) });
  assert.equal(forbidden.response.status, 403);
  console.log(`Created assignment, uploaded recording and queued job through API: ${jobId}`);
}

async function waitForWorkerAndVerify() {
  const assignment = await prisma.assignment.findFirstOrThrow({ where: { relationshipId: ids.relationship } });
  assignmentId = assignment.id;
  const asset = await prisma.audioAsset.findFirstOrThrow({ where: { assignmentId } });
  assetId = asset.id;
  const job = await prisma.audioAnalysisJob.findFirstOrThrow({ where: { audioAssetId: assetId } });
  jobId = job.id;
  teacherToken = await login("compose-golden-teacher@pil.invalid");
  studentToken = await login("compose-golden-student@pil.invalid");
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    const job = await prisma.audioAnalysisJob.findUnique({ where: { id: jobId } });
    if (job?.status === "COMPLETED") {
      const [observations, interpretations, audit, transkun, pm2s] = await Promise.all([
        prisma.analysisObservation.count({ where: { jobId } }),
        prisma.aIInterpretation.count({ where: { jobId } }),
        prisma.auditEvent.findFirst({ where: { action: "analysis_job.completed", resourceId: jobId } }),
        fetch("http://muse-e2e-transkun:8000/metrics").then((r) => r.json() as Promise<{ requests: number }>),
        fetch("http://muse-e2e-pm2s:8000/metrics").then((r) => r.json() as Promise<{ requests: number }>),
      ]);
      assert.ok(audit, "Missing analysis_job.completed audit event.");
      assert.equal(observations, 0, "Unvalidated Muse output must not become musical observations.");
      assert.equal(interpretations, 0, "No Mistral interpretation is allowed without approved observations.");
      assert.ok(transkun.requests > 0 && pm2s.requests > 0, `Worker must call both runtimes: Transkun=${transkun.requests}, PM2S=${pm2s.requests}`);
      assert.equal(job.attempts, 1);
      assert.equal(job.leaseUntil, null);

      const teacherReview = await request(`/analysis-jobs/${jobId}`, { headers: auth(teacherToken) });
      assert.equal(teacherReview.response.status, 200);
      assert.equal(teacherReview.body.status, "COMPLETED");
      assert.deepEqual(teacherReview.body.observations, []);
      assert.deepEqual(teacherReview.body.interpretations, []);

      const studentProjection = await request("/student/analysis-jobs", { headers: auth(studentToken) });
      assert.equal(studentProjection.response.status, 200);
      const studentJob = studentProjection.body.find((item: { id: string }) => item.id === jobId);
      assert.ok(studentJob);
      assert.deepEqual(studentJob.interpretations, [], "Student projection must not expose unreviewed AI suggestions.");

      const draft = await request(`/assignments/${assignmentId}/feedback`, {
        method: "POST",
        headers: { ...auth(teacherToken), "content-type": "application/json" },
        body: JSON.stringify({
          content: "Good work. Repeat the first measure slowly and keep a steady pulse.",
          status: "DRAFT",
          audioAssetId: assetId,
          anchor: { schema: "pil.musical-anchor", version: 1, pieceVersionId: ids.pieceVersion, selection: { type: "point", start: { measureId: "compose-e2e-measure-1" } } },
        }),
      });
      assert.equal(draft.response.status, 201, JSON.stringify(draft.body));
      feedbackId = draft.body.id as string;
      assert.equal(draft.body.source, "TEACHER");

      const share = await request(`/feedback/${feedbackId}`, {
        method: "PATCH",
        headers: { ...auth(teacherToken), "content-type": "application/json" },
        body: JSON.stringify({ status: "SHARED" }),
      });
      assert.equal(share.response.status, 200, JSON.stringify(share.body));
      assert.equal(share.body.status, "SHARED");

      const studentFeedback = await request("/feedback", { headers: auth(studentToken) });
      assert.equal(studentFeedback.response.status, 200);
      const visible = studentFeedback.body.find((item: { id: string }) => item.id === feedbackId);
      assert.ok(visible);
      assert.equal(visible.content, "Good work. Repeat the first measure slowly and keep a steady pulse.");
      assert.equal(visible.source, "TEACHER");

      const studentCannotAuthor = await request(`/assignments/${assignmentId}/feedback`, {
        method: "POST",
        headers: { ...auth(studentToken), "content-type": "application/json" },
        body: JSON.stringify({ content: "Forged teacher feedback." }),
      });
      assert.equal(studentCannotAuthor.response.status, 403);

      console.log("COMPOSE_GOLDEN_PATH_PASS", JSON.stringify({
        assignmentId, assetId, jobId, feedbackId,
        workerStatus: job.status,
        transkunRequests: transkun.requests,
        pm2sRequests: pm2s.requests,
        observations, interpretations,
        studentFeedbackSource: visible.source,
        audit: audit.action,
      }));
      return;
    }
    if (job?.status === "FAILED") throw new Error(`Muse worker failed job: ${job.error}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("Timed out waiting for the real Compose worker to complete the API-created job.");
}

const mode = process.argv[2];
try {
  if (mode === "seed") await seedApiFixture();
  else if (mode === "wait") await waitForWorkerAndVerify();
  else if (mode === "cleanup") await cleanup();
  else throw new Error("Usage: compose-muse-e2e.ts seed|wait|cleanup");
} finally {
  await prisma.$disconnect();
}
