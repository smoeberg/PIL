process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const adminId = "adadadad-adad-4ada-8ada-adadadadadad";
const teacherId = "11111111-1111-4111-8111-111111111111";

async function login(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const response = await app.inject({
    method: "POST",
    url: "/auth/dev-login",
    payload: { email },
  });
  assert.equal(response.statusCode, 200);
  return response.json().token as string;
}

test("admin retention lists safe storage deletion job metadata", async () => {
  const { prisma, state } = createFakePrisma();
  state.users[adminId] = {
    id: adminId,
    displayName: "PIL Admin",
    email: "retention-admin@example.test",
    role: "PIL_ADMIN",
    status: "ACTIVE",
  };
  state.users[teacherId] = {
    id: teacherId,
    displayName: "Test Lærer",
    email: "retention-teacher@example.test",
    role: "TEACHER",
    status: "ACTIVE",
  };
  const jobs = [{
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    storageKey: "private-storage-key",
    status: "PENDING",
    attempts: 2,
    nextAttemptAt: new Date("2026-12-30T10:00:00.000Z"),
    leaseUntil: null,
    completedAt: null,
    createdAt: new Date("2026-12-29T09:00:00.000Z"),
    updatedAt: new Date("2026-12-29T09:30:00.000Z"),
    lastError: "private error",
  }, {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
    storageKey: "another-private-key",
    status: "COMPLETED",
    attempts: 1,
    nextAttemptAt: new Date("2026-12-29T09:00:00.000Z"),
    leaseUntil: null,
    completedAt: new Date("2026-12-29T09:45:00.000Z"),
    createdAt: new Date("2026-12-29T09:00:00.000Z"),
    updatedAt: new Date("2026-12-29T09:45:00.000Z"),
    lastError: null,
  }];
  let selectedFields: Record<string, unknown> | undefined;
  Object.assign(prisma.storageDeletionJob, {
    findMany: async (args: { select: Record<string, unknown> }) => {
      selectedFields = args.select;
      return jobs;
    },
  });
  const app = await buildServer({ prisma });
  try {
    const adminToken = await login(app, "retention-admin@example.test");
    const response = await app.inject({
      method: "GET",
      url: "/admin/retention",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(response.statusCode, 200);
    const payload = response.json();
    assert.equal(payload.jobs.length, 2);
    assert.equal(payload.jobs[0].status, "PENDING");
    assert.equal(payload.jobs[1].status, "COMPLETED");
    assert.equal(payload.jobs[0].storageKey, undefined);
    assert.equal(payload.jobs[0].lastError, undefined);
    assert.equal(JSON.stringify(payload).includes("private-storage-key"), false);
    assert.equal(JSON.stringify(payload).includes("private error"), false);
    assert.equal("storageKey" in (selectedFields ?? {}), false);
    assert.equal("lastError" in (selectedFields ?? {}), false);

    const teacherToken = await login(app, "retention-teacher@example.test");
    const forbidden = await app.inject({
      method: "GET",
      url: "/admin/retention",
      headers: { authorization: `Bearer ${teacherToken}` },
    });
    assert.equal(forbidden.statusCode, 403);

    jobs.length = 0;
    const empty = await app.inject({
      method: "GET",
      url: "/admin/retention",
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(empty.statusCode, 200);
    assert.deepEqual(empty.json().jobs, []);
  } finally {
    await app.close();
  }
});
