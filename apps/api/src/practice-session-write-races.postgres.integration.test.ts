import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "practice-session-write-race-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const ids = {
  teacher: "ae111111-1111-4111-8111-111111111111",
  student: "ae222222-2222-4222-8222-222222222222",
  relationship: "ae333333-3333-4333-8333-333333333333",
  piece: "ae444444-4444-4444-8444-444444444444",
  version: "ae555555-5555-4555-8555-555555555555",
  assignment: "ae666666-6666-4666-8666-666666666666",
  session: "ae777777-7777-4777-8777-777777777777",
  step: "ae888888-8888-4888-8888-888888888888",
};

async function cleanup(prisma: PrismaClient) {
  await prisma.practiceSession.deleteMany({ where: { id: ids.session } });
  await prisma.assignment.deleteMany({ where: { id: ids.assignment } });
  await prisma.pieceVersion.deleteMany({ where: { id: ids.version } });
  await prisma.piece.deleteMany({ where: { id: ids.piece } });
  await prisma.teachingRelationship.deleteMany({ where: { id: ids.relationship } });
  await prisma.auditEvent.deleteMany({ where: { actorId: { in: [ids.teacher, ids.student] } } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.teacher, ids.student] } } });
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

async function setup(prisma: PrismaClient) {
  await cleanup(prisma);
  await prisma.user.createMany({
    data: [
      { id: ids.teacher, email: "practice-write-race-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
      { id: ids.student, email: "practice-write-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
    ],
  });
  await prisma.teachingRelationship.create({
    data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
  });
  await prisma.piece.create({
    data: { id: ids.piece, title: "Practice-session write race", createdById: ids.teacher },
  });
  await prisma.pieceVersion.create({
    data: { id: ids.version, pieceId: ids.piece, version: 1, sourceKind: "MANUAL" },
  });
  await prisma.assignment.create({
    data: {
      id: ids.assignment, relationshipId: ids.relationship, pieceVersionId: ids.version,
      createdById: ids.teacher, title: "Practice-session write race",
    },
  });
  await prisma.practiceStep.create({
    data: { id: ids.step, assignmentId: ids.assignment, position: 1, title: "First step" },
  });
  await prisma.practiceSession.create({
    data: { id: ids.session, assignmentId: ids.assignment, studentId: ids.student },
  });
}

async function login(app: Awaited<ReturnType<typeof buildServer>>) {
  // Issue a test JWT for the seeded student directly. The API's authenticate
  // hook still verifies the token and checks the active user in PostgreSQL;
  // the dev-login route is unrelated to the write-race contract under test.
  return app.jwt.sign({ sub: ids.student, displayName: "Practice race student" }, { expiresIn: "12h" });
}

test("PostgreSQL session PATCH rejects writes when relationship ends after preflight", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }
  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAssignmentRead> | undefined;
  try {
    await setup(prisma);
    gate = gateAssignmentRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    const token = await login(app);
    const pending = app.inject({
      method: "PATCH", url: `/practice-sessions/${ids.session}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { reflection: "Must not be saved" },
    });
    await gate.reached;
    await prisma.teachingRelationship.update({ where: { id: ids.relationship }, data: { status: "ENDED" } });
    gate.release();
    const response = await pending;
    assert.equal(response.statusCode, 409, response.body);
    const session = await prisma.practiceSession.findUniqueOrThrow({ where: { id: ids.session } });
    assert.equal(session.reflection, null);
    assert.equal(session.endedAt, null);
  } finally {
    gate?.release();
    if (app) await app.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});

test("PostgreSQL progress PUT rejects writes when relationship ends after preflight", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }
  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAssignmentRead> | undefined;
  try {
    await setup(prisma);
    gate = gateAssignmentRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    const token = await login(app);
    const pending = app.inject({
      method: "PUT", url: `/practice-sessions/${ids.session}/progress`,
      headers: { authorization: `Bearer ${token}` },
      payload: { stepId: ids.step, completed: true },
    });
    await gate.reached;
    await prisma.teachingRelationship.update({ where: { id: ids.relationship }, data: { status: "ENDED" } });
    gate.release();
    const response = await pending;
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(
      await prisma.stepProgress.count({ where: { sessionId: ids.session, stepId: ids.step } }),
      0,
      "Progress must not be written after the relationship has ended.",
    );
  } finally {
    gate?.release();
    if (app) await app.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});
