import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";
import { processStorageDeletionJobs } from "./retention.js";
import { createLocalSourceStorage, type SourceStorage } from "./source-storage.js";

process.env.JWT_SECRET ??= "audio-access-race-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const ids = {
  teacher: "ab111111-1111-4111-8111-111111111111",
  student: "ab222222-2222-4222-8222-222222222222",
  relationship: "ab333333-3333-4333-8333-333333333333",
  piece: "ab444444-4444-4444-8444-444444444444",
  version: "ab555555-5555-4555-8555-555555555555",
  assignment: "ab666666-6666-4666-8666-666666666666",
  audio: "ab777777-7777-4777-8777-777777777777",
};
const teacherEmail = "audio-race-teacher@integration.test";

async function cleanup(prisma: PrismaClient) {
  await prisma.audioAsset.deleteMany({ where: { id: ids.audio } });
  await prisma.assignment.deleteMany({ where: { id: ids.assignment } });
  await prisma.pieceVersion.deleteMany({ where: { id: ids.version } });
  await prisma.piece.deleteMany({ where: { id: ids.piece } });
  await prisma.teachingRelationship.deleteMany({ where: { id: ids.relationship } });
  await prisma.auditEvent.deleteMany({ where: { actorId: { in: [ids.teacher, ids.student] } } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.teacher, ids.student] } } });
}

async function login(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const response = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().token as string;
}

async function deleteAccount(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const token = await login(app, email);
  const response = await app.inject({ method: "DELETE", url: "/me", headers: { authorization: `Bearer ${token}` } });
  assert.equal(response.statusCode, 200, response.body);
}

test("PostgreSQL audio file download rechecks access after a concurrent account deletion", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const storageDir = await mkdtemp(join(tmpdir(), "pil-audio-race-"));
  const storage = createLocalSourceStorage(storageDir);
  const prisma = new PrismaClient();
  const deletionPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let deletionApp: Awaited<ReturnType<typeof buildServer>> | undefined;
  let reachedResolve!: () => void;
  let releaseResolve!: () => void;
  const reached = new Promise<void>((resolve) => { reachedResolve = resolve; });
  const released = new Promise<void>((resolve) => { releaseResolve = resolve; });
  let triggered = false;

  try {
    await cleanup(prisma);
    await prisma.user.createMany({
      data: [
        { id: ids.teacher, email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
        { id: ids.student, email: "audio-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
    });
    await prisma.piece.create({ data: { id: ids.piece, title: "Audio race piece", createdById: ids.teacher } });
    await prisma.pieceVersion.create({ data: { id: ids.version, pieceId: ids.piece, version: 1, sourceKind: "MANUAL" } });
    await prisma.assignment.create({
      data: { id: ids.assignment, relationshipId: ids.relationship, pieceVersionId: ids.version, createdById: ids.teacher, title: "Audio race assignment" },
    });
    const file = await storage.put(Buffer.from("private-audio-race"));
    await prisma.audioAsset.create({
      data: {
        id: ids.audio,
        kind: "STUDENT_RECORDING",
        uploaderId: ids.student,
        assignmentId: ids.assignment,
        pieceVersionId: ids.version,
        format: "audio/wav",
        sharingScope: "TEACHER",
        storageKey: file.key,
        checksum: file.checksum,
      },
    });

    const gatedStorage: SourceStorage = {
      put: (bytes) => storage.put(bytes),
      remove: (key) => storage.remove(key),
      get: async (key) => {
        const bytes = await storage.get(key);
        if (!triggered) {
          triggered = true;
          reachedResolve();
          await released;
        }
        return bytes;
      },
    };
    app = await buildServer({ prisma, audioStorage: gatedStorage });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const token = await login(app, teacherEmail);
    const pendingDownload = app.inject({
      method: "GET",
      url: `/audio-assets/${ids.audio}/file`,
      headers: { authorization: `Bearer ${token}` },
    });

    await reached;
    await deleteAccount(deletionApp, teacherEmail);
    releaseResolve();

    const response = await pendingDownload;
    assert.equal(response.statusCode, 403, response.body);
    assert.equal(await prisma.auditEvent.count({ where: { actorId: ids.teacher, action: "audio_asset.downloaded", resourceId: ids.audio } }), 0);
    assert.equal((await prisma.user.findUnique({ where: { id: ids.teacher } }))?.status, "DELETED");
  } finally {
    releaseResolve();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup(prisma);
    await prisma.$disconnect();
    await deletionPrisma.$disconnect();
    await rm(storageDir, { recursive: true, force: true });
  }
});


test("PostgreSQL account deletion queues an audio upload that finishes after deletion", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const storageDir = await mkdtemp(join(tmpdir(), "pil-audio-upload-delete-race-"));
  const storage = createLocalSourceStorage(storageDir);
  const prisma = new PrismaClient();
  const deletionPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let deletionApp: Awaited<ReturnType<typeof buildServer>> | undefined;
  let reachedResolve!: () => void;
  let releaseResolve!: () => void;
  const reached = new Promise<void>((resolve) => { reachedResolve = resolve; });
  const released = new Promise<void>((resolve) => { releaseResolve = resolve; });
  let reservedKey: string | undefined;

  try {
    await cleanup(prisma);
    await prisma.user.createMany({
      data: [
        { id: ids.teacher, email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
        { id: ids.student, email: "audio-upload-delete-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
    });
    await prisma.piece.create({ data: { id: ids.piece, title: "Audio upload deletion race", createdById: ids.teacher } });
    await prisma.pieceVersion.create({ data: { id: ids.version, pieceId: ids.piece, version: 1, sourceKind: "MANUAL" } });
    await prisma.assignment.create({
      data: { id: ids.assignment, relationshipId: ids.relationship, pieceVersionId: ids.version, createdById: ids.teacher, title: "Audio upload deletion race" },
    });
    await prisma.audioAsset.create({
      data: {
        id: ids.audio,
        kind: "STUDENT_RECORDING",
        uploaderId: ids.student,
        assignmentId: ids.assignment,
        pieceVersionId: ids.version,
        format: "audio/wav",
        sharingScope: "PRIVATE",
      },
    });

    const gatedStorage: SourceStorage = {
      put: async (bytes, key) => {
        reservedKey = key;
        reachedResolve();
        await released;
        return storage.put(bytes, key);
      },
      remove: (key) => storage.remove(key),
      get: (key) => storage.get(key),
    };
    app = await buildServer({ prisma, audioStorage: gatedStorage });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const studentEmail = "audio-upload-delete-race-student@integration.test";
    const token = await login(app, studentEmail);
    const pendingUpload = app.inject({
      method: "POST",
      url: `/audio-assets/${ids.audio}/file`,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/octet-stream" },
      payload: Buffer.from("audio upload racing account deletion"),
    });

    await reached;
    await deleteAccount(deletionApp, studentEmail);
    releaseResolve();

    const response = await pendingUpload;
    assert.equal(response.statusCode, 409, response.body);
    assert.ok(reservedKey, "The upload key must be reserved before writing object storage.");
    const deletionJob = await prisma.storageDeletionJob.findUnique({ where: { storageKey: reservedKey } });
    assert.equal(deletionJob?.status, "PENDING");
    assert.equal(await prisma.audioAsset.count({ where: { id: ids.audio } }), 0);

    const result = await processStorageDeletionJobs(prisma as never, storage, { workerId: "audio-upload-delete-race" });
    assert.deepEqual(result, { completed: 1, retried: 0 });
    await assert.rejects(() => storage.get(reservedKey!), { code: "ENOENT" });
  } finally {
    releaseResolve();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    if (reservedKey) {
      await storage.remove(reservedKey).catch(() => undefined);
      await prisma.storageDeletionJob.deleteMany({ where: { storageKey: reservedKey } });
    }
    await cleanup(prisma);
    await prisma.$disconnect();
    await deletionPrisma.$disconnect();
    await rm(storageDir, { recursive: true, force: true });
  }
});
