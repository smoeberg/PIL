process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const adminId = "11111111-1111-4111-8111-111111111111";
const teacherId = "22222222-2222-4222-8222-222222222222";
const studentId = "33333333-3333-4333-8333-333333333333";
const disabledId = "44444444-4444-4444-8444-444444444444";
const relationshipId = "55555555-5555-4555-8555-555555555555";

function setup() {
  const { prisma, state } = createFakePrisma();
  state.users[adminId] = { id: adminId, displayName: "Admin", email: "role-admin@example.test", role: "PIL_ADMIN", status: "ACTIVE" };
  state.users[teacherId] = { id: teacherId, displayName: "Lærer", email: "role-teacher@example.test", role: "TEACHER", status: "ACTIVE" };
  state.users[studentId] = { id: studentId, displayName: "Elev", email: "role-student@example.test", role: "STUDENT", status: "ACTIVE" };
  state.users[disabledId] = { id: disabledId, displayName: "Deaktiveret", email: "role-disabled@example.test", role: "TEACHER", status: "DISABLED" };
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

test("PIL-admin kan ændre en global rolle med audit og uden at ændre medlemskaber", async () => {
  const { prisma, state } = setup();
  const app = await buildServer({ prisma });
  try {
    const token = await login(app, "role-admin@example.test");
    const response = await app.inject({
      method: "PATCH",
      url: `/admin/users/${teacherId}/role`,
      headers: auth(token),
      payload: { role: "ORGANIZATION_ADMIN" },
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(response.json().user.role, "ORGANIZATION_ADMIN");
    assert.equal(state.users[teacherId]?.role, "ORGANIZATION_ADMIN");
    const audit = state.auditEvents.find((event) => event.action === "admin.user.role_changed");
    assert.equal(audit?.resourceId, teacherId);
    assert.deepEqual(audit?.metadata, { previousRole: "TEACHER", newRole: "ORGANIZATION_ADMIN" });
    assert.equal(JSON.stringify(audit).includes("role-teacher@example.test"), false);
  } finally {
    await app.close();
  }
});

test("rolleændring afviser selvændring, ikke-admin og deaktiverede konti", async () => {
  const { prisma } = setup();
  const app = await buildServer({ prisma });
  try {
    const adminToken = await login(app, "role-admin@example.test");
    const teacherToken = await login(app, "role-teacher@example.test");
    const self = await app.inject({
      method: "PATCH",
      url: `/admin/users/${adminId}/role`,
      headers: auth(adminToken),
      payload: { role: "TEACHER" },
    });
    assert.equal(self.statusCode, 409);
    const forbidden = await app.inject({
      method: "PATCH",
      url: `/admin/users/${studentId}/role`,
      headers: auth(teacherToken),
      payload: { role: "TEACHER" },
    });
    assert.equal(forbidden.statusCode, 403);
    const disabled = await app.inject({
      method: "PATCH",
      url: `/admin/users/${disabledId}/role`,
      headers: auth(adminToken),
      payload: { role: "STUDENT" },
    });
    assert.equal(disabled.statusCode, 409);
  } finally {
    await app.close();
  }
});

test("aktive undervisningsrelationer blokerer global rolleændring", async () => {
  const { prisma, state } = setup();
  state.relationships[relationshipId] = {
    id: relationshipId,
    status: "ACTIVE",
    teacherId,
    studentId,
    organizationId: null,
    startsAt: null,
    endsAt: null,
    invitationEmailStatus: "NOT_SENT",
    invitationEmailAttempts: 0,
    invitationEmailLastError: null,
    invitationEmailSentAt: null,
  };
  const app = await buildServer({ prisma });
  try {
    const token = await login(app, "role-admin@example.test");
    const response = await app.inject({
      method: "PATCH",
      url: `/admin/users/${teacherId}/role`,
      headers: auth(token),
      payload: { role: "STUDENT" },
    });
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(state.users[teacherId]?.role, "TEACHER");
    assert.equal(state.auditEvents.some((event) => event.action === "admin.user.role_changed"), false);
  } finally {
    await app.close();
  }
});
