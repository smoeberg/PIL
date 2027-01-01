import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";
import { createLocalSourceStorage } from "./source-storage.js";

process.env.JWT_SECRET ??= "muse-bridge-integration-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const ids = {
  teacher: "a1818181-1818-4181-8181-181818181818",
  student: "a2828282-2828-4282-8282-282828282828",
  relationship: "a3838383-3838-4383-8383-383838383838",
  piece: "a4848484-4848-4484-8484-484848484848",
  pieceVersion: "a5858585-5858-4585-8585-585858585858",
  assignment: "a6868686-6868-4686-8686-686868686868",
};

test("Muse bridge runs a pending analysis job through real API routes and PostgreSQL", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set.");
    return;
  }

  const prisma = new PrismaClient();
  const storageDir = await mkdtemp(join(tmpdir(), "pil-muse-bridge-"));
  const storage = createLocalSourceStorage(storageDir);
  const audio = Buffer.from("synthetic-pil-audio-fixture");
  let storedKey: string | undefined;
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;

  const cleanup = async () => {
    await prisma.audioAsset.deleteMany({ where: { uploaderId: ids.student } });
    await prisma.assignment.deleteMany({ where: { id: ids.assignment } });
    await prisma.teachingRelationship.deleteMany({ where: { id: ids.relationship } });
    await prisma.piece.deleteMany({ where: { id: ids.piece } });
    await prisma.user.deleteMany({ where: { id: { in: [ids.teacher, ids.student] } } });
  };

  try {
    await cleanup();
    await prisma.user.create({ data: { id: ids.teacher, displayName: "Bridge test teacher", email: "bridge-teacher@integration.test", role: "TEACHER" } });
    await prisma.user.create({ data: { id: ids.student, displayName: "Bridge test student", email: "bridge-student@integration.test", role: "STUDENT" } });
    await prisma.teachingRelationship.create({
      data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
    });
    await prisma.piece.create({
      data: {
        id: ids.piece,
        title: "Synthetic analysis fixture",
        createdById: ids.teacher,
        versions: { create: { id: ids.pieceVersion, version: 1, sourceKind: "MUSICXML" } },
      },
    });
    await prisma.musicStructure.create({
      data: {
        pieceVersionId: ids.pieceVersion,
        measures: [{ id: "measure-1", partId: "P1", index: 0 }],
        events: [{ id: "event-1", measureId: "measure-1", pitch: { step: "C", octave: 4 } }],
      },
    });
    await prisma.assignment.create({
      data: {
        id: ids.assignment,
        relationshipId: ids.relationship,
        pieceVersionId: ids.pieceVersion,
        createdById: ids.teacher,
        title: "Synthetic analysis assignment",
        scoreLayers: {
          create: {
            kind: "STUDENT",
            basePieceVersionId: ids.pieceVersion,
            createdById: ids.student,
            revisions: {
              create: {
                revision: 1,
                content: { schema: "pil.score-layer-content", version: 1, entries: [] },
                createdById: ids.student,
              },
            },
          },
        },
      },
    });
    const revision = await prisma.scoreLayerRevision.findFirstOrThrow({
      where: { layer: { assignmentId: ids.assignment, kind: "STUDENT" }, revision: 1 },
    });
    const stored = await storage.put(audio);
    storedKey = stored.key;
    const asset = await prisma.audioAsset.create({
      data: {
        kind: "STUDENT_RECORDING",
        uploaderId: ids.student,
        assignmentId: ids.assignment,
        pieceVersionId: ids.pieceVersion,
        format: "audio/webm",
        storageKey: stored.key,
        checksum: stored.checksum,
        sharingScope: "ASSIGNMENT",
      },
    });
    const job = await prisma.audioAnalysisJob.create({
      data: {
        audioAssetId: asset.id,
        basePieceVersionId: ids.pieceVersion,
        studentScoreLayerRevisionId: revision.id,
        engineName: "Muse",
        engineVersion: "integration-fixture",
      },
    });

    app = await buildServer({
      prisma,
      museBridgeApiKey: "integration-bridge-key",
      audioStorage: storage,
    });

    const rejected = await app.inject({ method: "GET", url: "/bridge/analysis-jobs", headers: { "x-api-key": "wrong-key" } });
    assert.equal(rejected.statusCode, 401);

    const listed = await app.inject({
      method: "GET",
      url: "/bridge/analysis-jobs?status=PENDING",
      headers: { "x-api-key": "integration-bridge-key" },
    });
    assert.equal(listed.statusCode, 200);
    assert.ok(listed.json().some((item: { id: string }) => item.id === job.id));

    const claimed = await app.inject({
      method: "POST",
      url: `/bridge/analysis-jobs/${job.id}/claim`,
      headers: { "x-api-key": "integration-bridge-key" },
    });
    assert.equal(claimed.statusCode, 200);
    assert.equal(claimed.json().status, "RUNNING");
    const claimedJob = await prisma.audioAnalysisJob.findUniqueOrThrow({ where: { id: job.id } });
    assert.ok(claimedJob.lastStartedAt instanceof Date);
    assert.ok(claimedJob.lastQueuedAt instanceof Date);
    assert.equal(claimedJob.finishedAt, null);
    const leaseToken = claimed.json().leaseToken as string;
    assert.equal(typeof leaseToken, "string");
    const renewed = await app.inject({ method: "PATCH", url: `/bridge/analysis-jobs/${job.id}/lease`, headers: { "x-api-key": "integration-bridge-key", "x-worker-lease-token": leaseToken } });
    assert.equal(renewed.statusCode, 200);
    await prisma.audioAnalysisJob.update({ where: { id: job.id }, data: { leaseToken: "f1818181-1818-4181-8181-181818181818" } });
    const staleWorker = await app.inject({ method: "GET", url: `/bridge/analysis-jobs/${job.id}/score-snapshot`, headers: { "x-api-key": "integration-bridge-key", "x-worker-lease-token": leaseToken } });
    assert.equal(staleWorker.statusCode, 409);
    await prisma.audioAnalysisJob.update({ where: { id: job.id }, data: { leaseToken } });


    const snapshot = await app.inject({
      method: "GET",
      url: `/bridge/analysis-jobs/${job.id}/score-snapshot`,
      headers: { "x-api-key": "integration-bridge-key", "x-worker-lease-token": leaseToken },
    });
    assert.equal(snapshot.statusCode, 200);
    assert.equal(snapshot.json().jobId, job.id);
    assert.equal(snapshot.json().studentScoreLayerRevisionId, revision.id);
    assert.equal(snapshot.json().baseScoreEvents.length, 1);

    // A later student edit must not change the score revision pinned to this job.
    const studentLayer = await prisma.scoreLayer.findFirstOrThrow({
      where: { assignmentId: ids.assignment, kind: "STUDENT" },
    });
    await prisma.scoreLayer.update({
      where: { id: studentLayer.id },
      data: { currentRevision: 2 },
    });
    await prisma.scoreLayerRevision.create({
      data: {
        layerId: studentLayer.id,
        revision: 2,
        content: { schema: "pil.score-layer-content", version: 1, entries: [{ id: "later-student-edit" }] },
        createdById: ids.student,
        parentRevisionId: revision.id,
      },
    });
    const snapshotAfterStudentEdit = await app.inject({
      method: "GET",
      url: `/bridge/analysis-jobs/${job.id}/score-snapshot`,
      headers: { "x-api-key": "integration-bridge-key", "x-worker-lease-token": leaseToken },
    });
    assert.equal(snapshotAfterStudentEdit.statusCode, 200);
    assert.equal(snapshotAfterStudentEdit.json().studentScoreLayerRevisionId, revision.id);
    assert.equal(snapshotAfterStudentEdit.json().studentLayerRevision, 1);
    assert.deepEqual(snapshotAfterStudentEdit.json().studentLayerContent.entries, []);

    const downloaded = await app.inject({
      method: "GET",
      url: `/bridge/analysis-jobs/${job.id}/audio`,
      headers: { "x-api-key": "integration-bridge-key", "x-worker-lease-token": leaseToken },
    });
    assert.equal(downloaded.statusCode, 200);
    assert.equal(downloaded.headers["content-type"], "audio/webm");
    assert.deepEqual(downloaded.rawPayload, audio);

    // An abstaining worker sends no observations or interpretations; it only completes the job.
    for (const phase of ["TRANSCRIBING", "ALIGNING", "ANALYZING", "ABSTAINED"] as const) {
      const phaseResponse: { statusCode: number; body: string } = await app.inject({
        method: "PATCH",
        url: `/bridge/analysis-jobs/${job.id}/phase`,
        headers: { "x-api-key": "integration-bridge-key", "x-worker-lease-token": leaseToken },
        payload: { phase },
      });
      assert.equal(phaseResponse.statusCode, 200, phaseResponse.body);
    }
    const completed = await app.inject({
      method: "PATCH",
      url: `/bridge/analysis-jobs/${job.id}/status`,
      headers: { "x-api-key": "integration-bridge-key", "x-worker-lease-token": leaseToken },
      payload: { status: "COMPLETED" },
    });
    assert.equal(completed.statusCode, 200);
    assert.equal(completed.json().status, "COMPLETED");
    assert.equal(await prisma.analysisObservation.count({ where: { jobId: job.id } }), 0);
    assert.equal(await prisma.aIInterpretation.count({ where: { jobId: job.id } }), 0);

    const persisted = await prisma.audioAnalysisJob.findUniqueOrThrow({ where: { id: job.id } });
    assert.equal(persisted.status, "COMPLETED");
    assert.equal(persisted.phase, "ABSTAINED");
    assert.equal(persisted.attempts, 1);
    assert.ok(persisted.lastStartedAt instanceof Date);
    assert.ok(persisted.finishedAt instanceof Date);
    assert.ok(persisted.finishedAt.getTime() >= persisted.lastStartedAt.getTime());
    assert.equal(persisted.leaseUntil, null);
    assert.ok(await prisma.auditEvent.findFirst({ where: { action: "analysis_job.completed", resourceId: job.id } }));

    const duplicateCompletion = await app.inject({
      method: "PATCH",
      url: `/bridge/analysis-jobs/${job.id}/status`,
      headers: { "x-api-key": "integration-bridge-key", "x-worker-lease-token": leaseToken },
      payload: { status: "COMPLETED" },
    });
    assert.equal(duplicateCompletion.statusCode, 409);

    // A second job exercises durable idempotency against real PostgreSQL, including
    // concurrent retries, key/payload binding, batch isolation and worker retry reset.
    const idempotencyJob = await prisma.audioAnalysisJob.create({
      data: {
        audioAssetId: asset.id,
        basePieceVersionId: ids.pieceVersion,
        studentScoreLayerRevisionId: revision.id,
        engineName: "Muse",
        engineVersion: "idempotency-fixture",
      },
    });
    const idempotencyClaim = await app.inject({
      method: "POST",
      url: `/bridge/analysis-jobs/${idempotencyJob.id}/claim`,
      headers: { "x-api-key": "integration-bridge-key" },
    });
    assert.equal(idempotencyClaim.statusCode, 200);
    const idempotencyLease = idempotencyClaim.json().leaseToken as string;
    const idempotencyHeaders = {
      "x-api-key": "integration-bridge-key",
      "x-worker-lease-token": idempotencyLease,
      "idempotency-key": "postgres-observation-batch-1",
    };
    const batchOne = {
      observations: [
        { kind: "tempo", confidence: 0.81, payload: { bpm: 92 } },
        { kind: "rhythm", confidence: 0.76, payload: { measure: 2 } },
      ],
    };
    const postBatchOne = () => app!.inject({
      method: "POST",
      url: `/bridge/analysis-jobs/${idempotencyJob.id}/observations`,
      headers: idempotencyHeaders,
      payload: batchOne,
    });
    const concurrentWrites = await Promise.all([postBatchOne(), postBatchOne()]);
    assert.deepEqual(concurrentWrites.map((response) => response.statusCode).sort(), [200, 201]);
    const firstIds = concurrentWrites[0]!.json().map((item: { id: string }) => item.id);
    assert.deepEqual(concurrentWrites[1]!.json().map((item: { id: string }) => item.id), firstIds);
    assert.equal(await prisma.analysisObservation.count({ where: { jobId: idempotencyJob.id } }), 2);

    const secondBatch = await app.inject({
      method: "POST",
      url: `/bridge/analysis-jobs/${idempotencyJob.id}/observations`,
      headers: { ...idempotencyHeaders, "idempotency-key": "postgres-observation-batch-2" },
      payload: { observations: [{ kind: "note_accuracy", confidence: 0.88, payload: { pitch: 67 } }] },
    });
    assert.equal(secondBatch.statusCode, 201);
    assert.equal(secondBatch.json().length, 1);
    const replayFirst = await postBatchOne();
    assert.equal(replayFirst.statusCode, 200);
    assert.deepEqual(replayFirst.json().map((item: { id: string }) => item.id), firstIds);
    assert.equal(await prisma.analysisObservation.count({ where: { jobId: idempotencyJob.id } }), 3);

    const reusedKey = await app.inject({
      method: "POST",
      url: `/bridge/analysis-jobs/${idempotencyJob.id}/observations`,
      headers: idempotencyHeaders,
      payload: { observations: [{ kind: "tempo", confidence: 0.99 }] },
    });
    assert.equal(reusedKey.statusCode, 409);
    assert.equal(await prisma.analysisObservation.count({ where: { jobId: idempotencyJob.id } }), 3);
    assert.equal(await prisma.analysisObservationRequest.count({ where: { jobId: idempotencyJob.id } }), 2);

    const retry = await app.inject({
      method: "POST",
      url: `/bridge/analysis-jobs/${idempotencyJob.id}/retry`,
      headers: { "x-api-key": "integration-bridge-key", "x-worker-lease-token": idempotencyLease },
      payload: { error: "Synthetic retry after observation write" },
    });
    assert.equal(retry.statusCode, 200);
    await prisma.audioAnalysisJob.update({
      where: { id: idempotencyJob.id },
      data: { nextAttemptAt: null },
    });
    const reclaimed = await app.inject({
      method: "POST",
      url: `/bridge/analysis-jobs/${idempotencyJob.id}/claim`,
      headers: { "x-api-key": "integration-bridge-key" },
    });
    assert.equal(reclaimed.statusCode, 200);
    assert.equal(await prisma.analysisObservation.count({ where: { jobId: idempotencyJob.id } }), 0);
    assert.equal(await prisma.analysisObservationRequest.count({ where: { jobId: idempotencyJob.id } }), 0);

    const retriedWrite = await app.inject({
      method: "POST",
      url: `/bridge/analysis-jobs/${idempotencyJob.id}/observations`,
      headers: {
        "x-api-key": "integration-bridge-key",
        "x-worker-lease-token": reclaimed.json().leaseToken as string,
        "idempotency-key": "postgres-observation-batch-1",
      },
      payload: batchOne,
    });
    assert.equal(retriedWrite.statusCode, 201);
    assert.equal(retriedWrite.json().length, 2);
    assert.notDeepEqual(retriedWrite.json().map((item: { id: string }) => item.id), firstIds);
    assert.equal(await prisma.analysisObservation.count({ where: { jobId: idempotencyJob.id } }), 2);
    assert.equal(await prisma.analysisObservationRequest.count({ where: { jobId: idempotencyJob.id } }), 1);
    assert.equal(await prisma.auditEvent.count({
      where: { action: "analysis_observations.created", resourceId: idempotencyJob.id },
    }), 3);
  } finally {
    try {
      await cleanup();
    } finally {
      if (app) await app.close();
      else await prisma.$disconnect();
      if (storedKey) await storage.remove(storedKey).catch(() => undefined);
      await rm(storageDir, { recursive: true, force: true });
    }
  }
});


const goldenPathIds = {
  teacher: "b1818181-1818-4181-8181-181818181818",
  student: "b2828282-2828-4282-8282-282828282828",
  outsider: "b2929292-2929-4292-8292-292929292929",
  relationship: "b3838383-3838-4383-8383-383838383838",
  piece: "b4848484-4848-4484-8484-484848484848",
  pieceVersion: "b5858585-5858-4585-8585-585858585858",
};

test("Golden Path uses teacher/student API routes through recording, abstention, review and shared feedback", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set.");
    return;
  }

  const prisma = new PrismaClient();
  const storageDir = await mkdtemp(join(tmpdir(), "pil-golden-path-"));
  const storage = createLocalSourceStorage(storageDir);
  const audio = Buffer.from("synthetic-golden-path-audio-fixture");
  let storedKey: string | undefined;
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let assignmentId: string | undefined;
  let audioAssetId: string | undefined;
  let feedbackId: string | undefined;

  const cleanup = async () => {
    if (feedbackId) await prisma.feedback.deleteMany({ where: { id: feedbackId } });
    if (audioAssetId) await prisma.audioAsset.deleteMany({ where: { id: audioAssetId } });
    if (assignmentId) await prisma.assignment.deleteMany({ where: { id: assignmentId } });
    await prisma.teachingRelationship.deleteMany({ where: { id: goldenPathIds.relationship } });
    await prisma.piece.deleteMany({ where: { id: goldenPathIds.piece } });
    await prisma.user.deleteMany({ where: { id: { in: [goldenPathIds.teacher, goldenPathIds.student, goldenPathIds.outsider] } } });
  };

  try {
    await cleanup();
    await prisma.user.create({ data: { id: goldenPathIds.teacher, displayName: "Golden Path teacher", email: "golden-teacher@integration.test", role: "TEACHER" } });
    await prisma.user.create({ data: { id: goldenPathIds.student, displayName: "Golden Path student", email: "golden-student@integration.test", role: "STUDENT" } });
    await prisma.user.create({ data: { id: goldenPathIds.outsider, displayName: "Unrelated teacher", email: "golden-outsider@integration.test", role: "TEACHER" } });
    await prisma.teachingRelationship.create({
      data: { id: goldenPathIds.relationship, teacherId: goldenPathIds.teacher, studentId: goldenPathIds.student, status: "ACTIVE" },
    });
    await prisma.piece.create({
      data: {
        id: goldenPathIds.piece,
        title: "Golden Path synthetic piece",
        createdById: goldenPathIds.teacher,
        versions: { create: { id: goldenPathIds.pieceVersion, version: 1, sourceKind: "MUSICXML" } },
      },
    });
    await prisma.musicStructure.create({
      data: {
        pieceVersionId: goldenPathIds.pieceVersion,
        measures: [{
          id: "golden-measure-1",
          partId: "P1",
          index: 0,
          sourceNumber: "1",
          duration: { numerator: 1, denominator: 1 },
          staffIds: ["staff-1"],
          voiceIds: ["voice-1"],
          noteCount: 1,
        }],
        events: [{
          id: "golden-event-1",
          partId: "P1",
          measureId: "golden-measure-1",
          staffId: "staff-1",
          voiceId: "voice-1",
          onset: { numerator: 0, denominator: 1 },
          duration: { numerator: 1, denominator: 4 },
          pitch: { step: "C", alter: 0, octave: 4 },
          isRest: false,
          isGrace: false,
          isChordTone: false,
          tieStart: false,
          tieStop: false,
        }],
      },
    });

    app = await buildServer({
      prisma,
      museBridgeApiKey: "golden-path-bridge-key",
      audioStorage: storage,
    });

    const login = async (email: string) => {
      const response = await app!.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
      assert.equal(response.statusCode, 200);
      return response.json().token as string;
    };
    const teacherToken = await login("golden-teacher@integration.test");
    const studentToken = await login("golden-student@integration.test");
    const outsiderToken = await login("golden-outsider@integration.test");
    const auth = (token: string) => ({ authorization: `Bearer ${token}` });

    // Teacher creates the assignment through the public API, including its versioned passage anchor.
    const assignmentResponse = await app.inject({
      method: "POST",
      url: "/assignments",
      headers: auth(teacherToken),
      payload: {
        relationshipId: goldenPathIds.relationship,
        pieceVersionId: goldenPathIds.pieceVersion,
        title: "Øv første takt",
        instructions: "Spil roligt og lyt til anslaget.",
        passages: [{
          anchor: {
            schema: "pil.musical-anchor",
            version: 1,
            pieceVersionId: goldenPathIds.pieceVersion,
            selection: { type: "point", start: { measureId: "golden-measure-1" } },
          },
          instruction: "Gentag første takt.",
        }],
      },
    });
    assert.equal(assignmentResponse.statusCode, 201, assignmentResponse.body);
    assignmentId = assignmentResponse.json().id as string;
    assert.equal(assignmentResponse.json().passages.length, 1);

    const studentAssignments = await app.inject({ method: "GET", url: "/assignments", headers: auth(studentToken) });
    assert.equal(studentAssignments.statusCode, 200);
    assert.ok(studentAssignments.json().some((assignment: { id: string }) => assignment.id === assignmentId));

    // Student creates a recording asset through the API. The storage adapter stores the synthetic bytes.
    const assetResponse = await app.inject({
      method: "POST",
      url: "/audio-assets",
      headers: auth(studentToken),
      payload: {
        kind: "STUDENT_RECORDING",
        assignmentId,
        pieceVersionId: goldenPathIds.pieceVersion,
        format: "audio/webm",
        durationSec: 8,
        sharingScope: "ASSIGNMENT",
      },
    });
    assert.equal(assetResponse.statusCode, 201, assetResponse.body);
    audioAssetId = assetResponse.json().id as string;
    assert.equal(assetResponse.json().storageKey, undefined, "Storage keys must never be exposed to the browser.");
    const uploadResponse = await app.inject({
      method: "POST",
      url: `/audio-assets/${audioAssetId}/file`,
      headers: { ...auth(studentToken), "content-type": "application/octet-stream" },
      payload: audio,
    });
    assert.equal(uploadResponse.statusCode, 200, uploadResponse.body);
    const storedAsset = await prisma.audioAsset.findUnique({ where: { id: audioAssetId }, select: { storageKey: true } });
    storedKey = storedAsset?.storageKey ?? undefined;

    const startAnalysis = await app.inject({
      method: "POST",
      url: `/audio-assets/${audioAssetId}/analysis-jobs`,
      headers: auth(studentToken),
      payload: { engineName: "Muse", engineVersion: "golden-path-abstention-fixture" },
    });
    assert.equal(startAnalysis.statusCode, 202, startAnalysis.body);
    const jobId = startAnalysis.json().id as string;
    assert.equal(startAnalysis.json().status, "PENDING");
    assert.ok(startAnalysis.json().studentScoreLayerRevisionId);

    // Teacher can review the shared recording/job; an unrelated teacher cannot.
    const teacherQueue = await app.inject({ method: "GET", url: "/teacher/analysis-jobs", headers: auth(teacherToken) });
    assert.equal(teacherQueue.statusCode, 200);
    assert.ok(teacherQueue.json().some((job: { id: string }) => job.id === jobId));
    const outsiderRead = await app.inject({ method: "GET", url: `/analysis-jobs/${jobId}`, headers: auth(outsiderToken) });
    assert.equal(outsiderRead.statusCode, 403);

    // Worker claims and reads the real API job, score snapshot and audio bytes.
    const bridgeHeaders = { "x-api-key": "golden-path-bridge-key" };
    const claim = await app.inject({ method: "POST", url: `/bridge/analysis-jobs/${jobId}/claim`, headers: bridgeHeaders });
    assert.equal(claim.statusCode, 200);
    const leaseToken = claim.json().leaseToken as string;
    const workerHeaders = { ...bridgeHeaders, "x-worker-lease-token": leaseToken };
    const snapshot = await app.inject({ method: "GET", url: `/bridge/analysis-jobs/${jobId}/score-snapshot`, headers: workerHeaders });
    assert.equal(snapshot.statusCode, 200);
    assert.equal(snapshot.json().basePieceVersionId, goldenPathIds.pieceVersion);
    const download = await app.inject({ method: "GET", url: `/bridge/analysis-jobs/${jobId}/audio`, headers: workerHeaders });
    assert.equal(download.statusCode, 200);
    assert.deepEqual(download.rawPayload, audio);

    // Current Muse safety gate: abstain. A technically completed job has no musical observations or AI suggestions.
    const complete = await app.inject({
      method: "PATCH",
      url: `/bridge/analysis-jobs/${jobId}/status`,
      headers: workerHeaders,
      payload: { status: "COMPLETED" },
    });
    assert.equal(complete.statusCode, 200);
    assert.equal(await prisma.analysisObservation.count({ where: { jobId } }), 0);
    assert.equal(await prisma.aIInterpretation.count({ where: { jobId } }), 0);

    const teacherReview = await app.inject({ method: "GET", url: `/analysis-jobs/${jobId}`, headers: auth(teacherToken) });
    assert.equal(teacherReview.statusCode, 200);
    assert.equal(teacherReview.json().status, "COMPLETED");
    assert.equal(teacherReview.json().observations.length, 0);
    assert.equal(teacherReview.json().interpretations.length, 0);

    const studentAnalysis = await app.inject({ method: "GET", url: "/student/analysis-jobs", headers: auth(studentToken) });
    assert.equal(studentAnalysis.statusCode, 200);
    const studentJob = studentAnalysis.json().find((job: { id: string }) => job.id === jobId);
    assert.ok(studentJob);
    assert.deepEqual(studentJob.interpretations, [], "Student projection must hide all unreviewed/absent AI suggestions.");

    // Teacher supplies and explicitly shares human-authored feedback after reviewing abstention.
    const draft = await app.inject({
      method: "POST",
      url: `/assignments/${assignmentId}/feedback`,
      headers: auth(teacherToken),
      payload: {
        content: "Fint arbejde. Gentag første takt langsomt og hold en jævn puls.",
        status: "DRAFT",
        audioAssetId,
        anchor: {
          schema: "pil.musical-anchor",
          version: 1,
          pieceVersionId: goldenPathIds.pieceVersion,
          selection: { type: "point", start: { measureId: "golden-measure-1" } },
        },
      },
    });
    assert.equal(draft.statusCode, 201, draft.body);
    feedbackId = draft.json().id as string;
    assert.equal(draft.json().source, "TEACHER");

    const share = await app.inject({
      method: "PATCH",
      url: `/feedback/${feedbackId}`,
      headers: auth(teacherToken),
      payload: { status: "SHARED" },
    });
    assert.equal(share.statusCode, 200);
    assert.equal(share.json().status, "SHARED");

    const studentFeedback = await app.inject({ method: "GET", url: "/feedback", headers: auth(studentToken) });
    assert.equal(studentFeedback.statusCode, 200);
    const visibleFeedback = studentFeedback.json().find((feedback: { id: string }) => feedback.id === feedbackId);
    assert.ok(visibleFeedback);
    assert.equal(visibleFeedback.content, "Fint arbejde. Gentag første takt langsomt og hold en jævn puls.");
    assert.equal(visibleFeedback.source, "TEACHER");

    const privateDraftAttempt = await app.inject({
      method: "POST",
      url: `/assignments/${assignmentId}/feedback`,
      headers: auth(studentToken),
      payload: { content: "Student cannot author teacher feedback." },
    });
    assert.equal(privateDraftAttempt.statusCode, 403);

    const auditActions = await prisma.auditEvent.findMany({
      where: { resourceId: { in: [assignmentId, audioAssetId, jobId, feedbackId] } },
      select: { action: true },
    });
    const actions = new Set(auditActions.map((event) => event.action));
    assert.ok(actions.has("assignment.created"));
    assert.ok(actions.has("audio_asset.created"));
    assert.ok(actions.has("audio_analysis_job.created"));
    assert.ok(actions.has("analysis_job.completed"));
    assert.ok(actions.has("teacher_feedback.created"));
    assert.ok(actions.has("teacher_feedback.published"));
  } finally {
    try {
      await cleanup();
    } finally {
      if (app) await app.close();
      else await prisma.$disconnect();
      if (storedKey) await storage.remove(storedKey).catch(() => undefined);
      await rm(storageDir, { recursive: true, force: true });
    }
  }
});
