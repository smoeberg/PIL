process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const organizationId = "11111111-1111-4111-8111-111111111111";
const otherOrganizationId = "22222222-2222-4222-8222-222222222222";
const adminId = "33333333-3333-4333-8333-333333333333";
const studentId = "44444444-4444-4444-8444-444444444444";
const relationshipId = "55555555-5555-4555-8555-555555555555";
const assignmentId = "66666666-6666-4666-8666-666666666666";

function setup() {
  const { prisma, state } = createFakePrisma();
  state.organizations.push(
    { id: organizationId, name: "Musikskolen Test", kind: "MUSIC_SCHOOL", createdAt: new Date("2026-01-01T00:00:00Z") },
    { id: otherOrganizationId, name: "Anden skole", kind: "MUSIC_SCHOOL", createdAt: new Date("2026-01-01T00:00:00Z") },
  );
  state.users[adminId] = { id: adminId, displayName: "Org admin", email: "org-report-admin@example.test", role: "TEACHER", status: "ACTIVE" };
  state.users[studentId] = { id: studentId, displayName: "Elev", email: "org-report-student@example.test", role: "STUDENT", status: "ACTIVE" };
  state.memberships.push(
    { id: "77777777-7777-4777-8777-777777777771", userId: adminId, organizationId, role: "ORGANIZATION_ADMIN", active: true, createdAt: new Date() },
    { id: "77777777-7777-4777-8777-777777777772", userId: studentId, organizationId, role: "STUDENT", active: true, createdAt: new Date() },
  );
  state.relationships[relationshipId] = {
    id: relationshipId,
    status: "ACTIVE",
    teacherId: adminId,
    studentId,
    organizationId,
    startsAt: null,
    endsAt: null,
    invitationEmailStatus: "NOT_SENT",
    invitationEmailAttempts: 0,
    invitationEmailLastError: null,
    invitationEmailSentAt: null,
  };
  state.assignments.push({
    id: assignmentId,
    relationshipId,
    pieceVersionId: "88888888-8888-4888-8888-888888888888",
    levelGoalId: null,
    createdById: adminId,
    title: "Rapportlektie",
    instructions: null,
    dueAt: null,
    createdAt: new Date("2026-02-01T00:00:00Z"),
    passages: [],
    steps: [],
  });
  state.sessions.push({
    id: "99999999-9999-4999-8999-999999999991",
    assignmentId,
    studentId,
    startedAt: new Date("2026-02-02T10:00:00Z"),
    endedAt: new Date("2026-02-02T10:20:00Z"),
    reflection: null,
    reflectionSharedWithRelationshipId: null,
  });
  state.feedback.push({
    id: "99999999-9999-4999-8999-999999999992",
    studentId,
    assignmentId,
    createdById: adminId,
    source: "TEACHER",
    content: "Privat feedbacktekst",
    status: "SHARED",
    audioAssetId: null,
    positionSec: null,
    anchor: null,
    createdAt: new Date("2026-02-03T10:00:00Z"),
  });
  return { prisma, state };
}

async function login(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const response = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().token as string;
}

test("organisationsrapporten returnerer kun aggregerede tal for egen organisation", async () => {
  const { prisma } = setup();
  const app = await buildServer({ prisma });
  try {
    const adminToken = await login(app, "org-report-admin@example.test");
    const studentToken = await login(app, "org-report-student@example.test");
    const response = await app.inject({
      method: "GET",
      url: `/organization-admin/reports?organizationId=${organizationId}&from=2026-02-01T00%3A00%3A00.000Z&to=2026-02-28T23%3A59%3A59.000Z`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(response.statusCode, 200, response.body);
    assert.deepEqual(response.json().metrics, {
      members: 2,
      teachers: 0,
      students: 1,
      activeRelationships: 1,
      pendingInvitations: 0,
      completedPracticeSessions: 1,
      sharedFeedback: 1,
    });
    assert.equal(JSON.stringify(response.json()).includes("Privat feedbacktekst"), false);
    assert.equal(JSON.stringify(response.json()).includes("org-report-student@example.test"), false);

    const forbidden = await app.inject({
      method: "GET",
      url: `/organization-admin/reports?organizationId=${organizationId}`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(forbidden.statusCode, 403);
    const otherOrganization = await app.inject({
      method: "GET",
      url: `/organization-admin/reports?organizationId=${otherOrganizationId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(otherOrganization.statusCode, 404);
    const invalidPeriod = await app.inject({
      method: "GET",
      url: `/organization-admin/reports?organizationId=${organizationId}&from=2026-03-01T00%3A00%3A00.000Z&to=2026-02-01T00%3A00%3A00.000Z`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(invalidPeriod.statusCode, 400);
  } finally {
    await app.close();
  }
});
