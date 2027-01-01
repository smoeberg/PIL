import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "score-layer-account-race-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const ids = {
  teacher: "fb111111-1111-4111-8111-111111111111",
  student: "fb222222-2222-4222-8222-222222222222",
  relationship: "fb333333-3333-4333-8333-333333333333",
  piece: "fb444444-4444-4444-8444-444444444444",
  version: "fb555555-5555-4555-8555-555555555555",
  assignment: "fb666666-6666-4666-8666-666666666666",
};
const teacherEmail = "score-account-race-teacher@integration.test";

async function cleanup(prisma: PrismaClient) {
  await prisma.scoreLayer.deleteMany({ where: { assignmentId: ids.assignment } });
  await prisma.assignment.deleteMany({ where: { id: ids.assignment } });
  await prisma.pieceVersion.deleteMany({ where: { id: ids.version } });
  await prisma.piece.deleteMany({ where: { id: ids.piece } });
  await prisma.teachingRelationship.deleteMany({ where: { id: ids.relationship } });
  await prisma.auditEvent.deleteMany({ where: { actorId: { in: [ids.teacher, ids.student] } } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.teacher, ids.student] } } });
}

async function login(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const response = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().token as string;
}

test("PostgreSQL score-layer revision rechecks access after a concurrent account deletion", async (t) => {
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
  let reachedResolve!: () => void;
  let releaseResolve!: () => void;
  const reached = new Promise<void>((resolve) => { reachedResolve = resolve; });
  const released = new Promise<void>((resolve) => { releaseResolve = resolve; });
  let triggered = false;

  try {
    await cleanup(prisma);
    await prisma.user.createMany({
      data: [
        { id: ids.teacher, email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
        { id: ids.student, email: "score-account-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
    });
    await prisma.piece.create({ data: { id: ids.piece, title: "Score account race piece", createdById: ids.teacher } });
    await prisma.pieceVersion.create({ data: { id: ids.version, pieceId: ids.piece, version: 1, sourceKind: "MANUAL" } });
    await prisma.assignment.create({
      data: {
        id: ids.assignment,
        relationshipId: ids.relationship,
        pieceVersionId: ids.version,
        createdById: ids.teacher,
        title: "Score account race assignment",
        scoreLayers: {
          create: {
            kind: "TEACHER",
            basePieceVersionId: ids.version,
            createdById: ids.teacher,
            revisions: {
              create: {
                revision: 1,
                content: { schema: "pil.score-layer-content", version: 1, entries: [] },
                createdById: ids.teacher,
              },
            },
          },
        },
      },
    });

    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property !== "scoreLayer") {
          const value = Reflect.get(target, property, target);
          return typeof value === "function" ? value.bind(target) : value;
        }
        const delegate = Reflect.get(target, property, target) as object;
        return new Proxy(delegate, {
          get(delegateTarget, delegateProperty) {
            const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
            if (delegateProperty === "findMany") {
              return async (...args: unknown[]) => {
                const result = await Reflect.apply(method, delegateTarget, args);
                const query = args[0] as { where?: { assignmentId?: string } };
                if (!triggered && query.where?.assignmentId === ids.assignment) {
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

    app = await buildServer({ prisma: gatedPrisma });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const token = await login(app, teacherEmail);
    const pendingRevision = app.inject({
      method: "POST",
      url: `/assignments/${ids.assignment}/score-layers/teacher/revisions`,
      headers: { authorization: `Bearer ${token}` },
      payload: { expectedRevision: 1, content: { schema: "pil.score-layer-content", version: 1, entries: [] } },
    });

    await reached;
    const deletionToken = await login(deletionApp, teacherEmail);
    const deletion = await deletionApp.inject({
      method: "DELETE",
      url: "/me",
      headers: { authorization: `Bearer ${deletionToken}` },
    });
    assert.equal(deletion.statusCode, 200, deletion.body);
    releaseResolve();

    const response = await pendingRevision;
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(await prisma.scoreLayerRevision.count({ where: { layer: { assignmentId: ids.assignment, kind: "TEACHER" } } }), 1);
    assert.equal((await prisma.scoreLayer.findFirst({ where: { assignmentId: ids.assignment, kind: "TEACHER" } }))?.currentRevision, 1);
    assert.equal((await prisma.user.findUnique({ where: { id: ids.teacher } }))?.status, "DELETED");
    assert.equal((await prisma.teachingRelationship.findUnique({ where: { id: ids.relationship } }))?.status, "ENDED");
  } finally {
    releaseResolve();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup(prisma);
    await prisma.$disconnect();
    await appPrisma.$disconnect();
    await deletionPrisma.$disconnect();
  }
});
