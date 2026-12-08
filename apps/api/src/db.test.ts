import test from "node:test";
import assert from "node:assert/strict";
import { pianoLevelCatalog, PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

const ids = {
  teacher: "a1111111-a111-4a11-8a11-a11111111111",
  student: "b2222222-b222-4b22-8b22-b22222222222",
  relationship: "c3333333-c333-4c33-8c33-c33333333333",
  piece: "d4444444-d444-4d44-8d44-d44444444444",
  pieceVersion: "e4545454-e545-4e45-8e45-e45454545454",
};

const emails = {
  teacher: "teacher@test.test",
  student: "student@test.test",
};

type App = Awaited<ReturnType<typeof buildServer>>;

async function canConnect() {
  if (!process.env.DATABASE_URL) return false;
  const prisma = new PrismaClient();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  } finally {
    await prisma.$disconnect();
  }
}

async function login(app: App, email: string) {
  const response = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
  assert.equal(response.statusCode, 200);
  return response.json().token as string;
}

test("endpoints work against a real database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();

  for (const level of pianoLevelCatalog) {
    await prisma.pianoLevel.upsert({
      where: { id: level.number },
      update: { title: level.title, summary: level.summary },
      create: {
        id: level.number,
        title: level.title,
        summary: level.summary,
        areas: {
          create: level.focusAreas.map((name, index) => ({ position: index + 1, name })),
        },
      },
    });
  }

  await prisma.user.upsert({
    where: { id: ids.teacher },
    update: { email: emails.teacher },
    create: { id: ids.teacher, displayName: "Testl\u00e6rer", email: emails.teacher },
  });
  await prisma.user.upsert({
    where: { id: ids.student },
    update: { email: emails.student },
    create: { id: ids.student, displayName: "Testelev", email: emails.student },
  });
  await prisma.teachingRelationship.upsert({
    where: { id: ids.relationship },
    update: { status: "ACTIVE" },
    create: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
  });
  await prisma.piece.upsert({
    where: { id: ids.piece },
    update: {},
    create: { id: ids.piece, title: "Teststykke", composer: "Testkomponist" },
  });
  await prisma.pieceVersion.upsert({
    where: { pieceId_version: { pieceId: ids.piece, version: 1 } },
    update: {},
    create: { id: ids.pieceVersion, pieceId: ids.piece, version: 1, sourceKind: "MUSICXML" },
  });

  const app = await buildServer({ prisma });

  const levels = await app.inject({ method: "GET", url: "/levels" });
  assert.equal(levels.statusCode, 200);
  assert.equal(levels.json().levels.length, 8);
  assert.ok(levels.json().levels[0].focusAreas.length > 0);

  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const me = await app.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().teacherOf.length, 1);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "Integrationstest-lektie",
      steps: [{ title: "Trin 1" }, { title: "Trin 2" }],
    },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const persisted = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(persisted.statusCode, 200);
  assert.equal(persisted.json().steps.length, 2);

  const session = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId },
  });
  assert.equal(session.statusCode, 201);
  const sessionId = session.json().id as string;

  const stepId = created.json().steps[0].id as string;
  const progress = await app.inject({
    method: "PUT",
    url: `/practice-sessions/${sessionId}/progress`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { stepId, completed: true },
  });
  assert.equal(progress.statusCode, 200);

  const sessionProgress = await prisma.stepProgress.findUnique({
    where: { sessionId_stepId: { sessionId, stepId } },
  });
  assert.equal(sessionProgress?.completed, true);

  await app.close();
  await prisma.$disconnect();
});
