process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const adminId = "11111111-1111-4111-8111-111111111111";
const teacherId = "22222222-2222-4222-8222-222222222222";

function setup() {
  const { prisma, state } = createFakePrisma();
  state.users[adminId] = { id: adminId, displayName: "Admin", email: "storage-admin@example.test", role: "PIL_ADMIN", status: "ACTIVE" };
  state.users[teacherId] = { id: teacherId, displayName: "Lærer", email: "storage-teacher@example.test", role: "TEACHER", status: "ACTIVE" };
  const now = new Date();
  state.audioAssets.push(
    {
      id: "33333333-3333-4333-8333-333333333331", kind: "STUDENT_RECORDING", uploaderId: teacherId,
      assignmentId: null, pieceVersionId: null, anchor: null, format: "audio/webm", durationSec: 20,
      checksum: "private-checksum", storageKey: "private-storage-key", provenance: null, rightsStatus: "UNKNOWN",
      sharingScope: "PRIVATE", status: "UPLOADED", retentionUntil: new Date(now.getTime() - 1000), createdAt: now,
    },
    {
      id: "33333333-3333-4333-8333-333333333332", kind: "REFERENCE", uploaderId: teacherId,
      assignmentId: null, pieceVersionId: null, anchor: null, format: "audio/mpeg", durationSec: 30,
      checksum: "reference-checksum", storageKey: "reference-storage-key", provenance: null, rightsStatus: "OWN_WORK",
      sharingScope: "TEACHER", status: "UPLOADED", retentionUntil: null, createdAt: now,
    },
    {
      id: "33333333-3333-4333-8333-333333333333", kind: "STUDENT_RECORDING", uploaderId: teacherId,
      assignmentId: null, pieceVersionId: null, anchor: null, format: "audio/webm", durationSec: null,
      checksum: null, storageKey: null, provenance: null, rightsStatus: "UNKNOWN",
      sharingScope: "PRIVATE", status: "DRAFT", retentionUntil: null, createdAt: now,
    },
  );
  state.storageDeletionJobs.push(
    { id: "44444444-4444-4444-8444-444444444441", storageKey: "private-storage-key", status: "PENDING", attempts: 0, nextAttemptAt: now, leaseUntil: null, lockedBy: null, lastError: null, completedAt: null, createdAt: now, updatedAt: now },
    { id: "44444444-4444-4444-8444-444444444442", storageKey: "failed-storage-key", status: "FAILED", attempts: 2, nextAttemptAt: now, leaseUntil: null, lockedBy: null, lastError: "private error", completedAt: null, createdAt: now, updatedAt: now },
  );
  return { prisma, state };
}

async function login(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const response = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().token as string;
}

test("PIL-admin får aggregeret lagerstatus uden følsomme lagringsdetaljer", async () => {
  const { prisma } = setup();
  const app = await buildServer({ prisma });
  try {
    const adminToken = await login(app, "storage-admin@example.test");
    const teacherToken = await login(app, "storage-teacher@example.test");
    const response = await app.inject({ method: "GET", url: "/admin/storage", headers: { authorization: `Bearer ${adminToken}` } });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().storage, {
      assets: 3,
      uploadedAssets: 2,
      studentRecordings: 2,
      referenceAssets: 1,
      privateAssets: 2,
      sharedAssets: 1,
      missingStorageKeys: 1,
      retentionExpiringSoon: 1,
      pendingDeletions: 1,
      processingDeletions: 0,
      failedDeletions: 1,
    });
    const serialized = JSON.stringify(response.json());
    for (const privateValue of ["private-storage-key", "reference-storage-key", "private-checksum", "reference-checksum", "private error", teacherId]) {
      assert.equal(serialized.includes(privateValue), false, privateValue);
    }
    const forbidden = await app.inject({ method: "GET", url: "/admin/storage", headers: { authorization: `Bearer ${teacherToken}` } });
    assert.equal(forbidden.statusCode, 403);
  } finally {
    await app.close();
  }
});

test("ufuldstændig S3-konfiguration markeres uden at vise værdier", async () => {
  const { prisma } = setup();
  const previous = { bucket: process.env.S3_BUCKET, access: process.env.S3_ACCESS_KEY_ID, secret: process.env.S3_SECRET_ACCESS_KEY };
  process.env.S3_BUCKET = "test-only-bucket";
  delete process.env.S3_ACCESS_KEY_ID;
  delete process.env.S3_SECRET_ACCESS_KEY;
  const app = await buildServer({ prisma, audioStorage: {} as never, sourceStorage: {} as never });
  try {
    const token = await login(app, "storage-admin@example.test");
    const response = await app.inject({ method: "GET", url: "/admin/storage", headers: { authorization: `Bearer ${token}` } });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json().backup.storageMode, "local");
    assert.equal(response.json().backup.configurationStatus, "incomplete");
    assert.equal(JSON.stringify(response.json()).includes("test-only-bucket"), false);
  } finally {
    await app.close();
    if (previous.bucket === undefined) delete process.env.S3_BUCKET; else process.env.S3_BUCKET = previous.bucket;
    if (previous.access === undefined) delete process.env.S3_ACCESS_KEY_ID; else process.env.S3_ACCESS_KEY_ID = previous.access;
    if (previous.secret === undefined) delete process.env.S3_SECRET_ACCESS_KEY; else process.env.S3_SECRET_ACCESS_KEY = previous.secret;
  }
});
