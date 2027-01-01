import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "feedback-ai-account-race-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const ids = {
  teacher: "af111111-1111-4111-8111-111111111111",
  student: "af222222-2222-4222-8222-222222222222",
  relationship: "af333333-3333-4333-8333-333333333333",
  piece: "af444444-4444-4444-8444-444444444444",
  version: "af555555-5555-4555-8555-555555555555",
  assignment: "af666666-6666-4666-8666-666666666666",
  audio: "af777777-7777-4777-8777-777777777777",
  job: "af888888-8888-4888-8888-888888888888",
  interpretation: "af999999-9999-4999-8999-999999999999",
};
const teacherEmail = "feedback-ai-account-race-teacher@integration.test";

async function cleanup(prisma: PrismaClient) {
  await prisma.empiricalEvent.deleteMany({ where: { interpretationId: ids.interpretation } });
  await prisma.aIInterpretation.deleteMany({ where: { id: ids.interpretation } });
  await prisma.audioAnalysisJob.deleteMany({ where: { id: ids.job } });
  await prisma.audioAsset.deleteMany({ where: { id: ids.audio } });
  await prisma.feedback.deleteMany({ where: { assignmentId: ids.assignment } });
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
      { id: ids.teacher, email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
      { id: ids.student, email: "feedback-ai-account-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
    ],
  });
  await prisma.teachingRelationship.create({
    data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
  });
  await prisma.piece.create({ data: { id: ids.piece, title: "Feedback AI race piece", createdById: ids.teacher } });
  await prisma.pieceVersion.create({ data: { id: ids.version, pieceId: ids.piece, version: 1, sourceKind: "MANUAL" } });
  await prisma.assignment.create({
    data: { id: ids.assignment, relationshipId: ids.relationship, pieceVersionId: ids.version, createdById: ids.teacher, title: "Feedback AI race assignment" },
  });
  await prisma.audioAsset.create({
    data: {
      id: ids.audio,
      kind: "STUDENT_RECORDING",
      uploaderId: ids.student,
      assignmentId: ids.assignment,
      pieceVersionId: ids.version,
      format: "audio/webm",
      sharingScope: "TEACHER",
    },
  });
  await prisma.audioAnalysisJob.create({ data: { id: ids.job, audioAssetId: ids.audio } });
  await prisma.aIInterpretation.create({
    data: { id: ids.interpretation, jobId: ids.job, suggestion: "Hold pulsen jævnt." },
  });
}

async function login(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const response = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().token as string;
}

async function deleteAccount(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const token = await login(app, email);
  const response = await app.inject({ method: "DELETE", url: "/me", headers: { authorization: `Bearer ${token}` } });
  assert.equal(response.statusCode, 200, response.body);
}

function gateRead(prisma: PrismaClient, targetProperty: "assignment" | "aIInterpretation", id: string) {
  let reachedResolve!: () => void;
  let releaseResolve!: () => void;
  const reached = new Promise<void>((resolve) => { reachedResolve = resolve; });
  const released = new Promise<void>((resolve) => { releaseResolve = resolve; });
  let triggered = false;
  const gated = new Proxy(prisma, {
    get(target, property) {
      if (property !== targetProperty) {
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
              if (!triggered && query.where?.id === id) {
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

test("PostgreSQL feedback creation rechecks access after a concurrent account deletion", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  const appPrisma = new PrismaClient();
  const deletionPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let deletionApp: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateRead> | undefined;

  try {
    await seed(prisma);
    gate = gateRead(appPrisma, "assignment", ids.assignment);
    app = await buildServer({ prisma: gate.prisma });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const token = await login(app, teacherEmail);
    const pendingFeedback = app.inject({
      method: "POST",
      url: `/assignments/${ids.assignment}/feedback`,
      headers: { authorization: `Bearer ${token}` },
      payload: { content: "Must not be created after account deletion", status: "SHARED" },
    });

    await gate.reached;
    await deleteAccount(deletionApp, teacherEmail);
    gate.release();

    const response = await pendingFeedback;
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(await prisma.feedback.count({ where: { assignmentId: ids.assignment, content: "Must not be created after account deletion" } }), 0);
    assert.equal(await prisma.auditEvent.count({ where: { actorId: ids.teacher, action: "teacher_feedback.created" } }), 0);
    assert.equal((await prisma.user.findUnique({ where: { id: ids.teacher } }))?.status, "DELETED");
  } finally {
    gate?.release();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup(prisma);
    await prisma.$disconnect();
    await appPrisma.$disconnect();
    await deletionPrisma.$disconnect();
  }
});

test("PostgreSQL AI decision rechecks access after a concurrent account deletion", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  const appPrisma = new PrismaClient();
  const deletionPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let deletionApp: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateRead> | undefined;

  try {
    await seed(prisma);
    gate = gateRead(appPrisma, "aIInterpretation", ids.interpretation);
    app = await buildServer({ prisma: gate.prisma });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const token = await login(app, teacherEmail);
    const pendingDecision = app.inject({
      method: "POST",
      url: `/analysis-jobs/${ids.job}/interpretations/${ids.interpretation}/decision`,
      headers: { authorization: `Bearer ${token}` },
      payload: { expectedDecisionVersion: 0, status: "ACCEPTED" },
    });

    await gate.reached;
    await deleteAccount(deletionApp, teacherEmail);
    gate.release();

    const response = await pendingDecision;
    assert.equal(response.statusCode, 409, response.body);
    const persisted = await prisma.aIInterpretation.findUnique({ where: { id: ids.interpretation } });
    assert.equal(persisted?.status, "SUGGESTED");
    assert.equal(persisted?.decisionVersion, 0);
    assert.equal(await prisma.empiricalEvent.count({ where: { interpretationId: ids.interpretation } }), 0);
    assert.equal(await prisma.auditEvent.count({ where: { resource: "AIInterpretation", resourceId: ids.interpretation } }), 0);
    assert.equal((await prisma.user.findUnique({ where: { id: ids.teacher } }))?.status, "DELETED");
  } finally {
    gate?.release();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup(prisma);
    await prisma.$disconnect();
    await appPrisma.$disconnect();
    await deletionPrisma.$disconnect();
  }
});
