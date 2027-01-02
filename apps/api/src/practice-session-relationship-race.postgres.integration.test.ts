import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "practice-session-relationship-race-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const ids = {
  teacher: "ac111111-1111-4111-8111-111111111111",
  student: "ac222222-2222-4222-8222-222222222222",
  relationship: "ac333333-3333-4333-8333-333333333333",
  piece: "ac444444-4444-4444-8444-444444444444",
  version: "ac555555-5555-4555-8555-555555555555",
  assignment: "ac666666-6666-4666-8666-666666666666",
};

const teacherEmail = "practice-session-race-teacher@integration.test";

async function cleanup(prisma: PrismaClient) {
  await prisma.practiceSession.deleteMany({ where: { assignmentId: ids.assignment } });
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

async function login(app: Awaited<ReturnType<typeof buildServer>>) {
  const response = await app.inject({
    method: "POST",
    url: "/auth/dev-login",
    payload: { email: "practice-session-race-student@integration.test" },
  });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().token as string;
}

test("PostgreSQL practice-session creation rejects a relationship ended after preflight and before the transaction lock", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAssignmentRead> | undefined;

  try {
    await cleanup(prisma);
    await prisma.user.createMany({
      data: [
        { id: ids.teacher, email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
        { id: ids.student, email: "practice-session-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
    });
    await prisma.piece.create({
      data: { id: ids.piece, title: "Practice-session relationship race", createdById: ids.teacher },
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
        title: "Practice-session relationship race",
      },
    });

    gate = gateAssignmentRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    const token = await login(app);
    const pendingCreate = app.inject({
      method: "POST",
      url: "/practice-sessions",
      headers: { authorization: `Bearer ${token}` },
      payload: { assignmentId: ids.assignment },
    });

    // The route has read an ACTIVE relationship. End it before the route
    // enters its transaction, so only the in-transaction row lock can reject
    // the stale preflight result.
    await gate.reached;
    await prisma.teachingRelationship.update({
      where: { id: ids.relationship },
      data: { status: "ENDED" },
    });
    gate.release();

    const response = await pendingCreate;
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(
      await prisma.practiceSession.count({ where: { assignmentId: ids.assignment } }),
      0,
      "A session must not be created after the relationship has ended.",
    );
  } finally {
    gate?.release();
    if (app) await app.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});
