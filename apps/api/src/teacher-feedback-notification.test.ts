process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const teacherId = "11111111-1111-4111-8111-111111111111";
const studentId = "22222222-2222-4222-8222-222222222222";
const assignmentId = "33333333-3333-4333-8333-333333333333";

test("kun feedback der deles med eleven opretter en elevnotifikation", async () => {
  const { prisma, state } = createFakePrisma();
  state.users[teacherId] = {
    id: teacherId,
    displayName: "Lærer",
    email: "feedback-teacher@example.test",
    role: "TEACHER",
    status: "ACTIVE",
  };
  const relationshipId = "44444444-4444-4444-8444-444444444444";
  const transactionClient = Object.assign({}, prisma, {
    $queryRaw: async () => [{ id: relationshipId, teacherId, studentId, status: "ACTIVE" }],
  });
  Object.assign(prisma, {
    $transaction: async (callback: (tx: typeof prisma) => Promise<unknown>) =>
      callback(transactionClient as typeof prisma),
  });
  const notifications: Array<{ userId: string; type: string; title: string; body: string | null; href: string | null }> = [];
  let createdFeedbackId = 0;
  Object.assign(prisma, {
    assignment: {
      findUnique: async () => ({
        id: assignmentId,
        relationship: { id: relationshipId, teacherId, studentId, status: "ACTIVE" },
        pieceVersionId: null,
      }),
    },
    feedback: {
      create: async ({ data }: { data: { status?: string; studentId: string; content: string } }) => ({
        id: `feedback-${++createdFeedbackId}`,
        ...data,
        status: data.status ?? "SHARED",
      }),
    },
    auditEvent: { create: async () => ({}) },
    notification: {
      create: async ({ data }: { data: (typeof notifications)[number] }) => {
        notifications.push(data);
        return { id: crypto.randomUUID(), ...data, createdAt: new Date(), readAt: null };
      },
    },
  });

  const app = await buildServer({ prisma });
  const login = await app.inject({
    method: "POST",
    url: "/auth/dev-login",
    payload: { email: "feedback-teacher@example.test" },
  });
  assert.equal(login.statusCode, 200);
  const authorization = { authorization: `Bearer ${login.json().token as string}` };

  const draft = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: authorization,
    payload: { content: "Privat kladde", status: "DRAFT" },
  });
  assert.equal(draft.statusCode, 201);
  assert.equal(notifications.length, 0);

  const shared = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: authorization,
    payload: { content: "Delt feedback", status: "SHARED" },
  });
  assert.equal(shared.statusCode, 201);
  assert.deepEqual(notifications, [{
    userId: studentId,
    type: "TEACHER_FEEDBACK_SHARED",
    title: "Ny feedback fra din underviser",
    body: "Din underviser har delt feedback på en øveopgave.",
    href: "/student",
  }]);
  assert.notEqual(notifications[0].userId, teacherId);
  assert.equal(notifications[0].body?.includes("Delt feedback"), false);

  await app.close();
});
