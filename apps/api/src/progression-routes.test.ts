import test from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import {
  registerProgressionRoutes,
  type ProgressionActor,
  type ProgressionRepository,
} from "./progression-routes.js";

function setup(actor: ProgressionActor | null, overrides: Partial<ProgressionRepository> = {}) {
  const calls: unknown[] = [];
  const repository: ProgressionRepository = {
    getStudentView: async () => ({ approvedGoals: ["goal-approved"] }),
    getTeacherView: async () => ({ aiAssessments: ["internal-ai-suggestion"], approvedGoals: [] }),
    createTeacherDecision: async (input) => {
      calls.push(input);
      return { id: "decision-1", ...input };
    },
    ...overrides,
  };
  const app = Fastify();
  registerProgressionRoutes(app, {
    authenticate: async () => actor,
    repository,
  });
  return { app, calls };
}

test("unauthenticated requests cannot read student progression", async () => {
  const { app } = setup(null);
  const response = await app.inject({ method: "GET", url: "/students/22222222-2222-4222-8222-222222222222/progression" });
  assert.equal(response.statusCode, 401);
  await app.close();
});

test("a student can read only their own approved progression view", async () => {
  const { app } = setup({ userId: "22222222-2222-4222-8222-222222222222", role: "STUDENT" });
  const response = await app.inject({ method: "GET", url: "/students/22222222-2222-4222-8222-222222222222/progression" });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { progression: { approvedGoals: ["goal-approved"] } });
  await app.close();
});

test("a student cannot read another student's progression", async () => {
  const { app } = setup({ userId: "22222222-2222-4222-8222-222222222222", role: "STUDENT" });
  const response = await app.inject({ method: "GET", url: "/students/33333333-3333-4333-8333-333333333333/progression" });
  assert.equal(response.statusCode, 403);
  await app.close();
});

test("students cannot access the teacher AI assessment view", async () => {
  const { app } = setup({ userId: "22222222-2222-4222-8222-222222222222", role: "STUDENT" });
  const response = await app.inject({ method: "GET", url: "/teacher/students/22222222-2222-4222-8222-222222222222/progression" });
  assert.equal(response.statusCode, 403);
  await app.close();
});

test("only a teacher with an active teaching relationship can submit a decision", async () => {
  const { app, calls } = setup(
    { userId: "teacher-1", role: "TEACHER" },
    { getTeacherView: async (_studentId, teacherId) => teacherId === "teacher-1" ? { id: "profile-1" } : null },
  );
  const response = await app.inject({
    method: "POST",
    url: "/teacher/students/22222222-2222-4222-8222-222222222222/progression-decisions",
    payload: { goalId: "44444444-4444-4444-8444-444444444444", decision: "APPROVE_GOAL", approvedStatus: "ACHIEVED" },
  });
  assert.equal(response.statusCode, 201);
  assert.equal(calls.length, 1);
  await app.close();
});

test("an AI actor cannot submit a teacher decision", async () => {
  const { app, calls } = setup({ userId: "muse-agent", role: "AI" });
  const response = await app.inject({
    method: "POST",
    url: "/teacher/students/22222222-2222-4222-8222-222222222222/progression-decisions",
    payload: { goalId: "44444444-4444-4444-8444-444444444444", decision: "APPROVE_GOAL", approvedStatus: "ACHIEVED" },
  });
  assert.equal(response.statusCode, 403);
  assert.equal(calls.length, 0);
  await app.close();
});

test("a goal cannot be approved without an explicit approved status", async () => {
  const { app, calls } = setup({ userId: "teacher-1", role: "TEACHER" });
  const response = await app.inject({
    method: "POST",
    url: "/teacher/students/22222222-2222-4222-8222-222222222222/progression-decisions",
    payload: { goalId: "44444444-4444-4444-8444-444444444444", decision: "APPROVE_GOAL" },
  });
  assert.equal(response.statusCode, 400);
  assert.equal(calls.length, 0);
  await app.close();
});

test("a teacher can explicitly approve a level advance", async () => {
  const { app, calls } = setup({ userId: "teacher-1", role: "TEACHER" });
  const response = await app.inject({
    method: "POST",
    url: "/teacher/students/22222222-2222-4222-8222-222222222222/progression-decisions",
    payload: { decision: "ADVANCE_LEVEL", targetLevelId: "55555555-5555-4555-8555-555555555555", reason: "Alle mål er gennemgået." },
  });
  assert.equal(response.statusCode, 201);
  assert.equal(calls.length, 1);
  await app.close();
});

test("an invalid level advance is rejected as a conflict", async () => {
  const { app } = setup(
    { userId: "teacher-1", role: "TEACHER" },
    { createTeacherDecision: async () => { throw new Error("INVALID_LEVEL_ADVANCE"); } },
  );
  const response = await app.inject({
    method: "POST",
    url: "/teacher/students/22222222-2222-4222-8222-222222222222/progression-decisions",
    payload: { decision: "ADVANCE_LEVEL", targetLevelId: "55555555-5555-4555-8555-555555555555" },
  });
  assert.equal(response.statusCode, 409);
  await app.close();
});

test("a teacher without an active teaching relationship cannot submit a decision", async () => {
  const { app, calls } = setup(
    { userId: "teacher-2", role: "TEACHER" },
    { getTeacherView: async () => null },
  );
  const response = await app.inject({
    method: "POST",
    url: "/teacher/students/22222222-2222-4222-8222-222222222222/progression-decisions",
    payload: { goalId: "44444444-4444-4444-8444-444444444444", decision: "APPROVE_GOAL", approvedStatus: "ACHIEVED" },
  });
  assert.equal(response.statusCode, 404);
  assert.equal(calls.length, 0);
  await app.close();
});
