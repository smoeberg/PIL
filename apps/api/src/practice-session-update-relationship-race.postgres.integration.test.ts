import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "practice-session-update-race-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const ids = {
  teacher: "ad111111-1111-4111-8111-111111111111",
  student: "ad222222-2222-4222-8222-222222222222",
  relationship: "ad333333-3333-4333-8333-333333333333",
  piece: "ad444444-4444-4444-8444-444444444444",
  version: "ad555555-5555-4555-8555-555555555555",
  assignment: "ad666666-6666-4666-8666-666666666666",
  step: "ad777777-7777-4777-8777-777777777777",
  session: "ad888888-8888-4888-8888-888888888888",
};

const studentEmail = "practice-session-update-race-student@integration.test";

async function cleanup(prisma: PrismaClient) {
  await prisma.practiceSession.deleteMany({ where: { id: ids.session } });
  await prisma.practiceStep.deleteMany({ where: { id: ids.step } });
  await prisma.assignment.deleteMany({ where: { id: ids.assignment } });
  await prisma.pieceVersion.deleteMany({ where: { id: ids.version } });
  await prisma.piece.deleteMany({ where: { id: ids.piece } });
  await prisma.teachingRelationship.deleteMany({ where: { id: ids.relationship } });
  await prisma.auditEvent.deleteMany({ where: { actorId: { in: [ids.teacher, ids.student] } } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.teacher, ids.student] } } });
}

async function seed(prisma: PrismaClient) {
  await cleanup(prisma);
  await prisma.user.createMany({
    data: [
      { id: ids.teacher, email: "practice-session-update-race-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
      { id: ids.student, email: studentEmail, role: "STUDENT", status: "ACTIVE" },
    ],
  });
  await prisma.teachingRelationship.create({
    data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
  });
  await prisma.piece.create({
    data: { id: ids.piece, title: "Practice-session update relationship race", createdById: ids.teacher },
  });
  await prisma.pieceVersion.create({
    data: { id: ids.version, pieceId: ids.piece, version: 1, sourceKind: "MANUAL" },
  });
  await prisma.assignment.create({
    data: {
      id: ids.assignment,
      relationshipId: ids.relationship,
      pieceVersionId: ids.version,
      createdById: ids.teacher,
      title: "Practice-session update relationship race",
    },
  });
  await prisma.practiceStep.create({
    data: { id: ids.step, assignmentId: ids.assignment, position: 1, title: "Play the passage" },
  });
  await prisma.practiceSession.create({
    data: { id: ids.session, assignmentId: ids.assignment, studentId: ids.student },
  });
}

function gateAssignmentRead(prisma: PrismaClient) {
  let reachedResolve!: () => void;
  let releaseResolve!: () => void;
  const reached = new Promise<void>((resolve) => { reachedResolve = resolve; });
  const released = new Promise<void>((resolve) => { releaseResolve = resolve; });
  let triggered = false;

  const gated = new Proxy(prisma, {
    get(target, property) {
      if (property !== "assignment") {
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      }
      const delegate = Reflect.get(target, property, target) as object;
      return new Proxy(delegate, {
        get(delegateTarget, delegateProperty) {
          const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
          if (delegateProperty === "findUnique") {
            return async (...args: unknown[]) => {
              const result = await Reflect.apply(method, delegateTarget, args);
              const query = args[0] as { where?: { id?: string } };
              if (!triggered && query.where?.id === ids.assignment) {
                triggered = true;
                reachedResolve();
                await released;
              }
              return result;
            };
          }
          return typeof method === "function" ? method.bind(delegateTarget) : method;
        },
      });
    },
  }) as PrismaClient;

  return { prisma: gated, reached, release: () => releaseResolve() };
}

async function login(app: Awaited<ReturnType<typeof buildServer>>) {
  const response = await app.inject({
    method: "POST",
    url: "/auth/dev-login",
    payload: { email: studentEmail },
  });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().token as string;
}

async function withDatabase(t: { skip: (message?: string) => void }, run: (prisma: PrismaClient) => Promise<void>) {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }
  const prisma = new PrismaClient();
  try {
    await seed(prisma);
    await run(prisma);
  } finally {
    await cleanup(prisma);
    await prisma.$disconnect();
  }
}

test("PostgreSQL practice-session reflection update rejects a relationship ended after preflight and before the transaction lock", async (t) => {
  await withDatabase(t, async (prisma) => {
    const gate = gateAssignmentRead(prisma);
    const app = await buildServer({ prisma: gate.prisma });
    try {
      const token = await login(app);
      const pendingUpdate = app.inject({
        method: "PATCH",
        url: `/practice-sessions/${ids.session}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { reflection: "Must not be persisted after relationship end." },
      });

      await gate.reached;
      await prisma.teachingRelationship.update({
        where: { id: ids.relationship },
        data: { status: "ENDED" },
      });
      gate.release();

      const response = await pendingUpdate;
      assert.equal(response.statusCode, 409, response.body);
      const session = await prisma.practiceSession.findUnique({ where: { id: ids.session } });
      assert.equal(session?.reflection, null, "The reflection must remain unchanged after relationship termination.");
    } finally {
      gate.release();
      await app.close();
    }
  });
});

test("PostgreSQL practice-session progress update rejects a relationship ended after preflight and before the transaction lock", async (t) => {
  await withDatabase(t, async (prisma) => {
    const gate = gateAssignmentRead(prisma);
    const app = await buildServer({ prisma: gate.prisma });
    try {
      const token = await login(app);
      const pendingUpdate = app.inject({
        method: "PUT",
        url: `/practice-sessions/${ids.session}/progress`,
        headers: { authorization: `Bearer ${token}` },
        payload: { stepId: ids.step, completed: true },
      });

      await gate.reached;
      await prisma.teachingRelationship.update({
        where: { id: ids.relationship },
        data: { status: "ENDED" },
      });
      gate.release();

      const response = await pendingUpdate;
      assert.equal(response.statusCode, 409, response.body);
      assert.equal(
        await prisma.stepProgress.count({ where: { sessionId: ids.session, stepId: ids.step } }),
        0,
        "Progress must not be written after relationship termination.",
      );
    } finally {
      gate.release();
      await app.close();
    }
  });
});
