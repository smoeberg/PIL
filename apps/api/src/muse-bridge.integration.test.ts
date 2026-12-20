import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";
import { createLocalSourceStorage } from "./source-storage.js";

process.env.JWT_SECRET ??= "muse-bridge-integration-test-secret";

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

    const snapshot = await app.inject({
      method: "GET",
      url: `/bridge/analysis-jobs/${job.id}/score-snapshot`,
      headers: { "x-api-key": "integration-bridge-key" },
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
      headers: { "x-api-key": "integration-bridge-key" },
    });
    assert.equal(snapshotAfterStudentEdit.statusCode, 200);
    assert.equal(snapshotAfterStudentEdit.json().studentScoreLayerRevisionId, revision.id);
    assert.equal(snapshotAfterStudentEdit.json().studentLayerRevision, 1);
    assert.deepEqual(snapshotAfterStudentEdit.json().studentLayerContent.entries, []);

    const downloaded = await app.inject({
      method: "GET",
      url: `/bridge/analysis-jobs/${job.id}/audio`,
      headers: { "x-api-key": "integration-bridge-key" },
    });
    assert.equal(downloaded.statusCode, 200);
    assert.equal(downloaded.headers["content-type"], "audio/webm");
    assert.deepEqual(downloaded.rawPayload, audio);

    // An abstaining worker sends no observations or interpretations; it only completes the job.
    const completed = await app.inject({
      method: "PATCH",
      url: `/bridge/analysis-jobs/${job.id}/status`,
      headers: { "x-api-key": "integration-bridge-key" },
      payload: { status: "COMPLETED" },
    });
    assert.equal(completed.statusCode, 200);
    assert.equal(completed.json().status, "COMPLETED");
    assert.equal(await prisma.analysisObservation.count({ where: { jobId: job.id } }), 0);
    assert.equal(await prisma.aIInterpretation.count({ where: { jobId: job.id } }), 0);

    const persisted = await prisma.audioAnalysisJob.findUniqueOrThrow({ where: { id: job.id } });
    assert.equal(persisted.status, "COMPLETED");
    assert.equal(persisted.attempts, 1);
    assert.equal(persisted.leaseUntil, null);
    assert.ok(await prisma.auditEvent.findFirst({ where: { action: "analysis_job.completed", resourceId: job.id } }));

    const duplicateCompletion = await app.inject({
      method: "PATCH",
      url: `/bridge/analysis-jobs/${job.id}/status`,
      headers: { "x-api-key": "integration-bridge-key" },
      payload: { status: "COMPLETED" },
    });
    assert.equal(duplicateCompletion.statusCode, 409);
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
