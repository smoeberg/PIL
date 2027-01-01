import Fastify from "fastify";
import test from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "@pil/database";
import "./app.js";
import { registerSessionRoutes } from "./routes/session-routes.js";

const studentId = "22222222-2222-4222-8222-222222222222";
const teacherId = "11111111-1111-4111-8111-111111111111";
const otherTeacherId = "33333333-3333-4333-8333-333333333333";
const currentRelationshipId = "44444444-4444-4444-8444-444444444444";
const previousRelationshipId = "55555555-5555-4555-8555-555555555555";
const sessionUuid = "66666666-6666-4666-8666-666666666666";

function session(id: string, reflectionSharedWithRelationshipId: string | null, assignmentRelationshipId = currentRelationshipId) {
  return {
    id,
    assignmentId: `assignment-${id}`,
    studentId,
    startedAt: new Date("2026-12-10T10:00:00.000Z"),
    endedAt: new Date("2026-12-10T10:20:00.000Z"),
    reflection: `Private reflection ${id}`,
    reflectionSharedWithRelationshipId,
    progress: [{ stepId: `step-${id}`, completed: true }],
    assignment: {
      steps: [{ id: `step-${id}`, position: 1, title: "Øv", instruction: null }],
      relationship: {
        id: assignmentRelationshipId,
        studentId,
        teacherId: assignmentRelationshipId === currentRelationshipId ? teacherId : otherTeacherId,
        status: assignmentRelationshipId === currentRelationshipId ? "ACTIVE" : "ENDED",
      },
    },
  };
}

function setup(actorId: string, options: {
  sessions?: ReturnType<typeof session>[];
  activeRelationships?: { id: string; teacherId: string; studentId: string }[];
  existing?: ReturnType<typeof session> | null;
  grantedStudentIds?: string[];
} = {}) {
  const sessions = options.sessions ?? [session("one", null)];
  const activeRelationships = options.activeRelationships ?? [
    { id: currentRelationshipId, teacherId, studentId },
  ];
  let updated: Record<string, unknown> | null = null;
  let updateCalls = 0;
  const prisma = {
    $transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback({
      $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const originalRelationshipId = (options.existing ?? session("one", null)).assignment.relationship.id;
        const relationshipId = strings.join("?").includes('SELECT "relationshipId"')
          ? originalRelationshipId
          : String(values[0] ?? originalRelationshipId);
        return [{
          id: relationshipId,
          studentId,
          status: activeRelationships.some((item) => item.id === relationshipId) ? "ACTIVE" : "ENDED",
        }];
      },
      practiceSession: {
        update: async ({ data }: { data: Record<string, unknown> }) => {
          updateCalls += 1;
          updated = { ...(options.existing ?? session("one", null)), ...data };
          return updated;
        },
      },
    }),
    accessGrant: { findMany: async () => (options.grantedStudentIds ?? []).map((studentId) => ({ studentId })) },
    teachingRelationship: {
      findMany: async () => activeRelationships,
      findFirst: async () => activeRelationships.find((item) => item.studentId === studentId) ?? null,
    },
    assignment: {
      findUnique: async () => {
        const current = options.existing ?? session("one", null);
        return {
          id: current.assignmentId,
          relationshipId: current.assignment.relationship.id,
          relationship: current.assignment.relationship,
        };
      },
    },
    practiceSession: {
      findMany: async () => sessions,
      findUnique: async () => options.existing ?? session("one", null),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        updateCalls += 1;
        updated = { ...(options.existing ?? session("one", null)), ...data };
        return updated;
      },
    },
  } as unknown as PrismaClient;
  const app = Fastify();
  app.decorate("authenticate", async (request) => {
    (request as typeof request & { user: { sub: string } }).user = { sub: actorId };
  });
  registerSessionRoutes(app, { prisma });
  return {
    app,
    getUpdated: () => updated,
    getUpdateCalls: () => updateCalls,
  };
}

test("a student can always read their own private reflection and sees sharing status only for the current relationship", async () => {
  const { app } = setup(studentId, {
    sessions: [session("private", null), session("old-share", previousRelationshipId), session("current-share", currentRelationshipId)],
  });
  const response = await app.inject({ method: "GET", url: "/practice-sessions" });
  assert.equal(response.statusCode, 200);
  const rows = response.json() as { id: string; reflection: string | null; reflectionShared: boolean }[];
  assert.deepEqual(rows.map((row) => row.reflection), [
    "Private reflection private",
    "Private reflection old-share",
    "Private reflection current-share",
  ]);
  assert.deepEqual(rows.map((row) => row.reflectionShared), [false, false, true]);
  await app.close();
});

test("a teacher sees a reflection only when it is explicitly shared with their active relationship", async () => {
  const { app } = setup(teacherId, {
    sessions: [
      session("private", null),
      session("previous-teacher", previousRelationshipId),
      session("shared", currentRelationshipId, previousRelationshipId),
    ],
    activeRelationships: [{ id: currentRelationshipId, teacherId, studentId }],
  });
  const response = await app.inject({ method: "GET", url: "/practice-sessions" });
  assert.equal(response.statusCode, 200);
  const rows = response.json() as { id: string; reflection: string | null; progress: unknown[]; assignment: { steps: unknown[] } }[];
  assert.deepEqual(rows.map((row) => row.reflection), [null, null, "Private reflection shared"]);
  assert.deepEqual(rows[2].progress, []);
  assert.deepEqual(rows[2].assignment.steps, []);
  assert.ok(rows.every((row) => !("reflectionSharedWithRelationshipId" in row)));
  await app.close();
});

test("a history grant does not expose a reflection that was not shared with the current relationship", async () => {
  const { app } = setup(otherTeacherId, {
    sessions: [session("old-share", previousRelationshipId)],
    activeRelationships: [],
    grantedStudentIds: [studentId],
  });
  const response = await app.inject({ method: "GET", url: "/practice-sessions" });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json()[0].reflection, null);
  await app.close();
});

test("sharing targets the student's current active relationship", async () => {
  const { app, getUpdated, getUpdateCalls } = setup(studentId, {
    existing: session("one", null),
    activeRelationships: [{ id: currentRelationshipId, teacherId, studentId }],
  });
  const response = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionUuid}`,
    payload: { reflectionShared: true },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(getUpdateCalls(), 1);
  assert.equal(getUpdated()?.reflectionSharedWithRelationshipId, currentRelationshipId);
  await app.close();
});

test("historical sharing uses the only active relationship and rejects ambiguous targets", async () => {
  const historical = session("historical", null, previousRelationshipId);
  const single = setup(studentId, {
    existing: historical,
    activeRelationships: [{ id: currentRelationshipId, teacherId, studentId }],
  });
  const shared = await single.app.inject({
    method: "PATCH", url: `/practice-sessions/${sessionUuid}`, payload: { reflectionShared: true },
  });
  assert.equal(shared.statusCode, 200);
  assert.equal(single.getUpdated()?.reflectionSharedWithRelationshipId, currentRelationshipId);
  await single.app.close();

  const ambiguous = setup(studentId, {
    existing: historical,
    activeRelationships: [
      { id: currentRelationshipId, teacherId, studentId },
      { id: "77777777-7777-4777-8777-777777777777", teacherId: otherTeacherId, studentId },
    ],
  });
  const rejected = await ambiguous.app.inject({
    method: "PATCH", url: `/practice-sessions/${sessionUuid}`, payload: { reflectionShared: true },
  });
  assert.equal(rejected.statusCode, 409);
  assert.equal(ambiguous.getUpdateCalls(), 0);
  await ambiguous.app.close();
});

test("a student can revoke sharing without an active teacher relationship", async () => {
  const { app, getUpdated } = setup(studentId, {
    existing: session("one", previousRelationshipId),
    activeRelationships: [],
  });
  const response = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionUuid}`,
    payload: { reflectionShared: false },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(getUpdated()?.reflectionSharedWithRelationshipId, null);
  await app.close();
});

test("an empty reflection or missing active relationship cannot be shared", async () => {
  const empty = setup(studentId, { existing: { ...session("one", null), reflection: "  " } });
  const emptyResponse = await empty.app.inject({
    method: "PATCH", url: `/practice-sessions/${sessionUuid}`, payload: { reflectionShared: true },
  });
  assert.equal(emptyResponse.statusCode, 409);
  assert.equal(empty.getUpdateCalls(), 0);
  await empty.app.close();

  const noTeacher = setup(studentId, {
    // The session belongs to an ended relationship; there is no current teacher.
    existing: session("one", null, previousRelationshipId),
    activeRelationships: [],
  });
  const noTeacherResponse = await noTeacher.app.inject({
    method: "PATCH", url: `/practice-sessions/${sessionUuid}`, payload: { reflectionShared: true },
  });
  assert.equal(noTeacherResponse.statusCode, 409);
  assert.equal(noTeacher.getUpdateCalls(), 0);
  await noTeacher.app.close();
});


test("session reflection writes are rejected when the relationship ended before the transaction lock", async () => {
  const { app, getUpdateCalls } = setup(studentId, {
    existing: session("one", null),
    activeRelationships: [],
  });
  const response = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionUuid}`,
    payload: { reflection: "Must not be persisted after relationship end." },
  });
  assert.equal(response.statusCode, 409);
  assert.equal(getUpdateCalls(), 0);
  await app.close();
});
