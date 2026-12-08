import test from "node:test";
import assert from "node:assert/strict";
import { pianoLevelCatalog, PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

const ids = {
  teacher: "11111111-1111-4111-8111-111111111111",
  student: "22222222-2222-4222-8222-222222222222",
  relationship: "33333333-3333-4333-8333-333333333333",
  piece: "44444444-4444-4444-8444-444444444444",
  pieceVersion: "45454545-4545-4545-8545-454545454545",
};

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
    update: {},
    create: { id: ids.teacher, displayName: "Testl\u00e6rer", email: "teacher@test.test" },
  });
  await prisma.user.upsert({
    where: { id: ids.student },
    update: {},
    create: { id: ids.student, displayName: "Testelev", email: "student@test.test" },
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

  const app = buildServer({ prisma });

  const levels = await app.inject({ method: "GET", url: "/levels" });
  assert.equal(levels.statusCode, 200);
  assert.equal(levels.json().levels.length, 8);
  assert.ok(levels.json().levels[0].focusAreas.length > 0);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      createdById: ids.teacher,
      title: "Integrationstest-lektie",
      steps: [{ title: "Trin 1" }, { title: "Trin 2" }],
    },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const persisted = await app.inject({ method: "GET", url: `/assignments/${assignmentId}` });
  assert.equal(persisted.statusCode, 200);
  assert.equal(persisted.json().steps.length, 2);

  const session = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    payload: { assignmentId, studentId: ids.student },
  });
  assert.equal(session.statusCode, 201);
  const sessionId = session.json().id as string;

  const stepId = created.json().steps[0].id as string;
  const progress = await app.inject({
    method: "PUT",
    url: `/practice-sessions/${sessionId}/progress`,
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
