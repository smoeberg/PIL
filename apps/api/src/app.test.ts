import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const ids = {
  teacher: "11111111-1111-4111-8111-111111111111",
  student: "22222222-2222-4222-8222-222222222222",
  relationship: "33333333-3333-4333-8333-333333333333",
  pieceVersion: "45454545-4545-4545-8545-454545454545",
};

function setupFake() {
  const { prisma, state } = createFakePrisma();
  state.users[ids.teacher] = { id: ids.teacher };
  state.users[ids.student] = { id: ids.student };
  state.relationships[ids.relationship] = {
    id: ids.relationship,
    status: "ACTIVE",
    studentId: ids.student,
  };
  state.pieceVersions[ids.pieceVersion] = { id: ids.pieceVersion, pieceId: "p1", version: 1 };
  return { prisma, state };
}

test("health endpoint responds", async () => {
  const app = buildServer({ prisma: setupFake().prisma });
  const response = await app.inject({ method: "GET", url: "/health" });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "ok", service: "pil-api" });
  await app.close();
});

test("levels endpoint returns eight internal levels", async () => {
  const app = buildServer({ prisma: setupFake().prisma });
  const response = await app.inject({ method: "GET", url: "/levels" });
  assert.equal(response.statusCode, 200);
  const payload = response.json();
  assert.equal(payload.framework, "pil-eight-levels");
  assert.equal(payload.levels.length, 8);
  assert.equal(payload.levels[0].number, 1);
  assert.equal(payload.levels[7].number, 8);
  await app.close();
});

test("a single level can be retrieved", async () => {
  const app = buildServer({ prisma: setupFake().prisma });
  const response = await app.inject({ method: "GET", url: "/levels/4" });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().title, "Udvidelse");
  await app.close();
});

test("invalid level numbers are rejected", async () => {
  const app = buildServer({ prisma: setupFake().prisma });
  const response = await app.inject({ method: "GET", url: "/levels/9" });
  assert.equal(response.statusCode, 400);
  await app.close();
});

test("a teacher can create an assignment with steps", async () => {
  const { prisma, state } = setupFake();
  const app = buildServer({ prisma });

  const response = await app.inject({
    method: "POST",
    url: "/assignments",
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      createdById: ids.teacher,
      title: "G-dur skala",
      instructions: "Øv langsomt.",
      steps: [{ title: "Skala opad" }, { title: "Skala nedad" }],
      passages: [{ anchor: { measure: 1 }, tempoBpm: 60 }],
    },
  });

  assert.equal(response.statusCode, 201);
  const payload = response.json();
  assert.equal(payload.steps.length, 2);
  assert.deepEqual(payload.steps.map((step: { position: number }) => step.position), [1, 2]);
  assert.equal(payload.passages.length, 1);
  assert.equal(state.auditEvents.length, 1);
  assert.equal(state.auditEvents[0].action, "assignment.created");
  await app.close();
});

test("assignment creation requires an existing relationship", async () => {
  const app = buildServer({ prisma: setupFake().prisma });
  const response = await app.inject({
    method: "POST",
    url: "/assignments",
    payload: {
      relationshipId: "99999999-9999-4999-8999-999999999999",
      pieceVersionId: ids.pieceVersion,
      createdById: ids.teacher,
      title: "Skala",
    },
  });
  assert.equal(response.statusCode, 404);
  await app.close();
});

test("assignment creation is rejected on inactive relationships", async () => {
  const { prisma, state } = setupFake();
  state.relationships[ids.relationship].status = "ENDED";
  const app = buildServer({ prisma });
  const response = await app.inject({
    method: "POST",
    url: "/assignments",
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      createdById: ids.teacher,
      title: "Skala",
    },
  });
  assert.equal(response.statusCode, 409);
  await app.close();
});

test("assignment body validation rejects invalid payloads", async () => {
  const app = buildServer({ prisma: setupFake().prisma });
  const response = await app.inject({
    method: "POST",
    url: "/assignments",
    payload: { title: "Mangler alle id'er" },
  });
  assert.equal(response.statusCode, 400);
  await app.close();
});

test("a student can start and update a practice session", async () => {
  const { prisma, state } = setupFake();
  const app = buildServer({ prisma });

  const assignment = await app.inject({
    method: "POST",
    url: "/assignments",
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      createdById: ids.teacher,
      title: "Skala",
      steps: [{ title: "Trin 1" }],
    },
  });
  const assignmentId = assignment.json().id as string;

  const session = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    payload: { assignmentId, studentId: ids.student },
  });
  assert.equal(session.statusCode, 201);
  const sessionId = session.json().id as string;

  const stepId = state.steps[0].id;
  const progress = await app.inject({
    method: "PUT",
    url: `/practice-sessions/${sessionId}/progress`,
    payload: { stepId, completed: true },
  });
  assert.equal(progress.statusCode, 200);
  assert.equal(progress.json().completed, true);

  const updated = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionId}`,
    payload: { reflection: "Skalaen føles sikkerere i dag." },
  });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().reflection, "Skalaen føles sikkerere i dag.");
  await app.close();
});

test("a student outside the assignment cannot start a session", async () => {
  const { prisma } = setupFake();
  const app = buildServer({ prisma });

  const assignment = await app.inject({
    method: "POST",
    url: "/assignments",
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      createdById: ids.teacher,
      title: "Skala",
    },
  });
  const assignmentId = assignment.json().id as string;

  const outsiderId = "88888888-8884-4888-8888-888888888888";
  const response = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    payload: { assignmentId, studentId: outsiderId },
  });
  assert.equal(response.statusCode, 403);
  await app.close();
});

test("progress rejects steps from other assignments", async () => {
  const { prisma, state } = setupFake();
  const app = buildServer({ prisma });

  const first = await app.inject({
    method: "POST",
    url: "/assignments",
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      createdById: ids.teacher,
      title: "Første lektie",
      steps: [{ title: "Trin 1" }],
    },
  });
  const second = await app.inject({
    method: "POST",
    url: "/assignments",
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      createdById: ids.teacher,
      title: "Anden lektie",
      steps: [{ title: "Andet trin" }],
    },
  });

  const session = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    payload: { assignmentId: first.json().id, studentId: ids.student },
  });
  const sessionId = session.json().id as string;
  const otherStepId = state.steps.find((step) => step.assignmentId === second.json().id)!.id;

  const response = await app.inject({
    method: "PUT",
    url: `/practice-sessions/${sessionId}/progress`,
    payload: { stepId: otherStepId },
  });
  assert.equal(response.statusCode, 400);
  await app.close();
});

test("updating a missing practice session returns 404", async () => {
  const app = buildServer({ prisma: setupFake().prisma });
  const response = await app.inject({
    method: "PATCH",
    url: "/practice-sessions/77777777-7777-4777-8777-777777777777",
    payload: { reflection: "finnes ikke" },
  });
  assert.equal(response.statusCode, 404);
  await app.close();
});
