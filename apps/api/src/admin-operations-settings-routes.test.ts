process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const adminId = "11111111-1111-4111-8111-111111111111";
const teacherId = "22222222-2222-4222-8222-222222222222";

const emptyPayload = {
  hostingProvider: null,
  hostingRegion: null,
  databaseProvider: null,
  databaseRegion: null,
  storageProvider: null,
  storageRegion: null,
  backupProvider: null,
  backupRegion: null,
  emailProvider: null,
  emailRegion: null,
  rpoHours: null,
  rtoHours: null,
  retentionDays: null,
};

const configuredPayload = {
  ...emptyPayload,
  hostingProvider: "  Example Hosting  ",
  hostingRegion: "  EU-Eksempel  ",
  rpoHours: 24,
  rtoHours: 4,
  retentionDays: 30,
};

function setup() {
  const { prisma, state } = createFakePrisma();
  state.users[adminId] = { id: adminId, displayName: "Admin", email: "operations-admin@example.test", role: "PIL_ADMIN", status: "ACTIVE" };
  state.users[teacherId] = { id: teacherId, displayName: "Lærer", email: "operations-teacher@example.test", role: "TEACHER", status: "ACTIVE" };
  return { prisma, state };
}

async function login(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const response = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().token as string;
}

function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

test("PIL-admin kan udfylde og rydde driftsindstillinger uden forudfyldte værdier", async () => {
  const { prisma, state } = setup();
  const app = await buildServer({ prisma });
  try {
    const adminToken = await login(app, "operations-admin@example.test");
    const teacherToken = await login(app, "operations-teacher@example.test");

    const initial = await app.inject({ method: "GET", url: "/admin/operations-settings", headers: auth(adminToken) });
    assert.equal(initial.statusCode, 200, initial.body);
    assert.equal(initial.json().config, null);
    assert.equal(state.platformOperationsConfigs.length, 0);

    const forbidden = await app.inject({ method: "GET", url: "/admin/operations-settings", headers: auth(teacherToken) });
    assert.equal(forbidden.statusCode, 403);

    const saved = await app.inject({ method: "PUT", url: "/admin/operations-settings", headers: auth(adminToken), payload: configuredPayload });
    assert.equal(saved.statusCode, 200, saved.body);
    assert.equal(saved.json().config.hostingProvider, "Example Hosting");
    assert.equal(saved.json().config.hostingRegion, "EU-Eksempel");
    assert.equal(saved.json().config.rpoHours, 24);
    assert.equal(saved.json().config.databaseProvider, null);
    assert.equal(state.platformOperationsConfigs.length, 1);
    const audit = state.auditEvents.find((event) => event.action === "admin.operations_settings.updated");
    assert.equal(audit?.resource, "PlatformOperationsConfig");
    assert.deepEqual(audit?.metadata, { changedFields: Object.keys(emptyPayload) });
    assert.equal(JSON.stringify(audit).includes("Example Hosting"), false);

    const readBack = await app.inject({ method: "GET", url: "/admin/operations-settings", headers: auth(adminToken) });
    assert.equal(readBack.statusCode, 200, readBack.body);
    assert.equal(readBack.json().config.hostingProvider, "Example Hosting");

    const cleared = await app.inject({ method: "PUT", url: "/admin/operations-settings", headers: auth(adminToken), payload: emptyPayload });
    assert.equal(cleared.statusCode, 200, cleared.body);
    for (const key of Object.keys(emptyPayload)) assert.equal(cleared.json().config[key], null, key);
  } finally {
    await app.close();
  }
});

test("driftsindstillinger afviser ugyldige tal og ikke-admin ændringer", async () => {
  const { prisma, state } = setup();
  const app = await buildServer({ prisma });
  try {
    const adminToken = await login(app, "operations-admin@example.test");
    const teacherToken = await login(app, "operations-teacher@example.test");

    const invalidRpo = await app.inject({ method: "PUT", url: "/admin/operations-settings", headers: auth(adminToken), payload: { ...configuredPayload, rpoHours: -1 } });
    assert.equal(invalidRpo.statusCode, 400);
    const invalidRetention = await app.inject({ method: "PUT", url: "/admin/operations-settings", headers: auth(adminToken), payload: { ...configuredPayload, retentionDays: 0 } });
    assert.equal(invalidRetention.statusCode, 400);
    const teacherUpdate = await app.inject({ method: "PUT", url: "/admin/operations-settings", headers: auth(teacherToken), payload: configuredPayload });
    assert.equal(teacherUpdate.statusCode, 403);
    assert.equal(state.platformOperationsConfigs.length, 0);
    assert.equal(state.auditEvents.some((event) => event.action === "admin.operations_settings.updated"), false);
  } finally {
    await app.close();
  }
});
