import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "message-lesson-account-race-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const ids = {
  teacher: "ae111111-1111-4111-8111-111111111111",
  student: "ae222222-2222-4222-8222-222222222222",
  relationship: "ae333333-3333-4333-8333-333333333333",
  thread: "ae444444-4444-4444-8444-444444444444",
};
const teacherEmail = "message-lesson-account-race-teacher@integration.test";

async function cleanup(prisma: PrismaClient) {
  await prisma.message.deleteMany({ where: { threadId: ids.thread } });
  await prisma.messageThread.deleteMany({ where: { id: ids.thread } });
  await prisma.scheduledLesson.deleteMany({ where: { relationshipId: ids.relationship } });
  await prisma.teachingRelationship.deleteMany({ where: { id: ids.relationship } });
  await prisma.auditEvent.deleteMany({ where: { actorId: { in: [ids.teacher, ids.student] } } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.teacher, ids.student] } } });
}

async function seed(prisma: PrismaClient) {
  await cleanup(prisma);
  await prisma.user.createMany({
    data: [
      { id: ids.teacher, email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
      { id: ids.student, email: "message-lesson-account-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
    ],
  });
  await prisma.teachingRelationship.create({
    data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
  });
  await prisma.messageThread.create({ data: { id: ids.thread, teacherId: ids.teacher, studentId: ids.student } });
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

function gateRelationshipRead(prisma: PrismaClient, matches: (where: Record<string, unknown>) => boolean) {
  let reachedResolve!: () => void;
  let releaseResolve!: () => void;
  const reached = new Promise<void>((resolve) => { reachedResolve = resolve; });
  const released = new Promise<void>((resolve) => { releaseResolve = resolve; });
  let triggered = false;
  const gated = new Proxy(prisma, {
    get(target, property) {
      if (property !== "teachingRelationship") {
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      }
      const delegate = Reflect.get(target, property, target) as object;
      return new Proxy(delegate, {
        get(delegateTarget, delegateProperty) {
          const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
          if (delegateProperty === "findFirst") {
            return async (...args: unknown[]) => {
              const result = await Reflect.apply(method, delegateTarget, args);
              const query = args[0] as { where?: Record<string, unknown> };
              if (!triggered && matches(query.where ?? {})) {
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

test("PostgreSQL message creation rechecks access after a concurrent account deletion", async (t) => {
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
  let gate: ReturnType<typeof gateRelationshipRead> | undefined;

  try {
    await seed(prisma);
    gate = gateRelationshipRead(appPrisma, (where) => where.status === "ACTIVE" && Array.isArray(where.OR));
    app = await buildServer({ prisma: gate.prisma });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const token = await login(app, teacherEmail);
    const pendingMessage = app.inject({
      method: "POST",
      url: `/messages/threads/${ids.thread}/messages`,
      headers: { authorization: `Bearer ${token}` },
      payload: { body: "Must not be sent after account deletion" },
    });

    await gate.reached;
    await deleteAccount(deletionApp, teacherEmail);
    gate.release();

    const response = await pendingMessage;
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(await prisma.message.count({ where: { threadId: ids.thread } }), 0);
    assert.equal(await prisma.auditEvent.count({ where: { actorId: ids.teacher, action: "message.created", resourceId: ids.thread } }), 0);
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

test("PostgreSQL lesson creation rechecks access after a concurrent account deletion", async (t) => {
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
  let gate: ReturnType<typeof gateRelationshipRead> | undefined;

  try {
    await seed(prisma);
    gate = gateRelationshipRead(appPrisma, (where) => where.id === ids.relationship && where.status === "ACTIVE");
    app = await buildServer({ prisma: gate.prisma });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const token = await login(app, teacherEmail);
    const pendingLesson = app.inject({
      method: "POST",
      url: "/lessons",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        relationshipId: ids.relationship,
        startsAt: "2030-02-01T10:00:00.000Z",
        endsAt: "2030-02-01T11:00:00.000Z",
        timeZone: "Europe/Copenhagen",
        title: "Must not be scheduled after account deletion",
      },
    });

    await gate.reached;
    await deleteAccount(deletionApp, teacherEmail);
    gate.release();

    const response = await pendingLesson;
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(await prisma.scheduledLesson.count({ where: { relationshipId: ids.relationship } }), 0);
    assert.equal(await prisma.auditEvent.count({ where: { actorId: ids.teacher, action: "scheduled_lesson.created" } }), 0);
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
