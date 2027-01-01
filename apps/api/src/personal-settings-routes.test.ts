process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const studentId = "11111111-1111-4111-8111-111111111111";
const otherStudentId = "22222222-2222-4222-8222-222222222222";
const teacherId = "33333333-3333-4333-8333-333333333333";

function setup() {
  const { prisma, state } = createFakePrisma();
  state.users[studentId] = { id: studentId, displayName: "Elev", email: "personal-student@example.test", role: "STUDENT", status: "ACTIVE" };
  state.users[otherStudentId] = { id: otherStudentId, displayName: "Anden elev", email: "other-personal-student@example.test", role: "STUDENT", status: "ACTIVE" };
  state.users[teacherId] = { id: teacherId, displayName: "Lærer", email: "personal-teacher@example.test", role: "TEACHER", status: "ACTIVE" };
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

test("eleven kan administrere egne mål og øvepræferencer med audit", async () => {
  const { prisma, state } = setup();
  const app = await buildServer({ prisma });
  try {
    const token = await login(app, "personal-student@example.test");
    const created = await app.inject({
      method: "POST",
      url: "/me/personal-goals",
      headers: auth(token),
      payload: { title: "Spil to takter roligt", description: "Brug metronom", targetDate: "2027-02-01" },
    });
    assert.equal(created.statusCode, 201, created.body);
    const goalId = created.json().goal.id as string;
    assert.equal(created.json().goal.status, "ACTIVE");

    const listed = await app.inject({ method: "GET", url: "/me/personal-goals", headers: auth(token) });
    assert.equal(listed.statusCode, 200);
    assert.equal(listed.json().goals.length, 1);
    assert.equal(listed.json().goals[0].title, "Spil to takter roligt");

    const updated = await app.inject({
      method: "PATCH",
      url: `/me/personal-goals/${goalId}`,
      headers: auth(token),
      payload: { status: "COMPLETED" },
    });
    assert.equal(updated.statusCode, 200, updated.body);
    assert.equal(updated.json().goal.status, "COMPLETED");

    const preference = await app.inject({
      method: "PUT",
      url: "/me/practice-preference",
      headers: auth(token),
      payload: { minutesPerWeek: 45, preferredDays: ["MONDAY", "FRIDAY"] },
    });
    assert.equal(preference.statusCode, 200, preference.body);
    assert.deepEqual(preference.json().preference, { minutesPerWeek: 45, preferredDays: ["MONDAY", "FRIDAY"] });
    const preferenceRead = await app.inject({ method: "GET", url: "/me/practice-preference", headers: auth(token) });
    assert.deepEqual(preferenceRead.json().preference, { minutesPerWeek: 45, preferredDays: ["MONDAY", "FRIDAY"] });

    assert.ok(state.auditEvents.some((event) => event.action === "student.personal_goal.created"));
    assert.ok(state.auditEvents.some((event) => event.action === "student.personal_goal.updated"));
    assert.ok(state.auditEvents.some((event) => event.action === "student.practice_preference.updated"));
    assert.equal(JSON.stringify(state.auditEvents).includes("Spil to takter roligt"), false);

    const deletedGoal = await app.inject({ method: "DELETE", url: `/me/personal-goals/${goalId}`, headers: auth(token) });
    assert.equal(deletedGoal.statusCode, 204);
    const deletedPreference = await app.inject({ method: "DELETE", url: "/me/practice-preference", headers: auth(token) });
    assert.equal(deletedPreference.statusCode, 204);
    assert.equal(state.personalGoals.length, 0);
    assert.equal(state.practicePreferences.length, 0);
  } finally {
    await app.close();
  }
});

test("personlige indstillinger er låst til den aktive elev og egne mål", async () => {
  const { prisma } = setup();
  const app = await buildServer({ prisma });
  try {
    const studentToken = await login(app, "personal-student@example.test");
    const otherToken = await login(app, "other-personal-student@example.test");
    const teacherToken = await login(app, "personal-teacher@example.test");
    const created = await app.inject({
      method: "POST",
      url: "/me/personal-goals",
      headers: auth(studentToken),
      payload: { title: "Privat mål" },
    });
    assert.equal(created.statusCode, 201);
    const goalId = created.json().goal.id as string;

    const teacherRead = await app.inject({ method: "GET", url: "/me/personal-goals", headers: auth(teacherToken) });
    assert.equal(teacherRead.statusCode, 403);
    const otherUpdate = await app.inject({
      method: "PATCH",
      url: `/me/personal-goals/${goalId}`,
      headers: auth(otherToken),
      payload: { title: "Overtaget mål" },
    });
    assert.equal(otherUpdate.statusCode, 404);
    const otherDelete = await app.inject({ method: "DELETE", url: `/me/personal-goals/${goalId}`, headers: auth(otherToken) });
    assert.equal(otherDelete.statusCode, 404);
    const invalidPreference = await app.inject({
      method: "PUT",
      url: "/me/practice-preference",
      headers: auth(studentToken),
      payload: { minutesPerWeek: 0, preferredDays: ["MONDAY"] },
    });
    assert.equal(invalidPreference.statusCode, 400);
  } finally {
    await app.close();
  }
});

test("konto-sletning fjerner personlige mål og præferencer", async () => {
  const { prisma, state } = setup();
  const app = await buildServer({ prisma });
  try {
    const token = await login(app, "personal-student@example.test");
    await app.inject({ method: "POST", url: "/me/personal-goals", headers: auth(token), payload: { title: "Slettes med kontoen" } });
    await app.inject({
      method: "PUT",
      url: "/me/practice-preference",
      headers: auth(token),
      payload: { minutesPerWeek: 30, preferredDays: ["TUESDAY"] },
    });
    assert.equal(state.personalGoals.length, 1);
    assert.equal(state.practicePreferences.length, 1);
    const deleted = await app.inject({ method: "DELETE", url: "/me", headers: auth(token) });
    assert.equal(deleted.statusCode, 200, deleted.body);
    assert.equal(state.personalGoals.length, 0);
    assert.equal(state.practicePreferences.length, 0);
  } finally {
    await app.close();
  }
});
