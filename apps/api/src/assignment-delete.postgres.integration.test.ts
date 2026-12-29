import assert from "node:assert/strict";
import test from "node:test";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "assignment-delete-postgres-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const ids = {
  teacher: "f0000000-0000-4000-8000-000000000001",
  teacherOther: "f0000000-0000-4000-8000-000000000002",
  student: "f0000000-0000-4000-8000-000000000003",
  relationshipActive: "f0000000-0000-4000-8000-000000000004",
  relationshipEnded: "f0000000-0000-4000-8000-000000000005",
  piece: "f0000000-0000-4000-8000-000000000006",
  version: "f0000000-0000-4000-8000-000000000007",
  assignmentClean: "f0000000-0000-4000-8000-000000000008",
  assignmentSession: "f0000000-0000-4000-8000-000000000009",
  assignmentEnded: "f0000000-0000-4000-8000-00000000000a",
  session: "f0000000-0000-4000-8000-00000000000b",
};

const accounts = [
  { id: ids.teacher, email: "delete-teacher@integration.test", role: "TEACHER" as const },
  { id: ids.teacherOther, email: "delete-teacher-other@integration.test", role: "TEACHER" as const },
  { id: ids.student, email: "delete-student@integration.test", role: "STUDENT" as const },
];

test("PostgreSQL assignment deletion: creator, active relationship and no sessions required", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  const assignmentIds = [ids.assignmentClean, ids.assignmentSession, ids.assignmentEnded];

  const cleanup = async () => {
    await prisma.auditEvent.deleteMany({ where: { resource: "Assignment", resourceId: { in: assignmentIds } } });
    await prisma.practiceSession.deleteMany({ where: { id: ids.session } });
    await prisma.assignment.deleteMany({ where: { id: { in: assignmentIds } } });
    await prisma.pieceVersion.deleteMany({ where: { id: ids.version } });
    await prisma.piece.deleteMany({ where: { id: ids.piece } });
    await prisma.teachingRelationship.deleteMany({ where: { id: { in: [ids.relationshipActive, ids.relationshipEnded] } } });
    await prisma.user.deleteMany({ where: { id: { in: accounts.map((account) => account.id) } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: accounts.map((account) => ({
        id: account.id,
        displayName: account.email,
        email: account.email,
        role: account.role,
        status: "ACTIVE",
      })),
    });
    await prisma.teachingRelationship.createMany({
      data: [
        { id: ids.relationshipActive, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE", startsAt: new Date("2026-01-01T00:00:00.000Z") },
        { id: ids.relationshipEnded, teacherId: ids.teacher, studentId: ids.student, status: "ENDED", startsAt: new Date("2025-01-01T00:00:00.000Z"), endsAt: new Date("2025-06-01T00:00:00.000Z") },
      ],
    });
    await prisma.piece.create({ data: { id: ids.piece, title: "Delete piece" } });
    await prisma.pieceVersion.create({ data: { id: ids.version, pieceId: ids.piece, version: 1, sourceKind: "MUSICXML" } });
    await prisma.assignment.createMany({
      data: assignmentIds.map((id, index) => ({
        id,
        relationshipId: index === 2 ? ids.relationshipEnded : ids.relationshipActive,
        pieceVersionId: ids.version,
        createdById: ids.teacher,
        title: `Delete assignment ${index}`,
      })),
    });
    await prisma.practiceSession.create({
      data: { id: ids.session, assignmentId: ids.assignmentSession, studentId: ids.student },
    });

    app = await buildServer({ prisma: new PrismaClient() });
    const login = async (email: string) => {
      const response = await app!.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
      assert.equal(response.statusCode, 200, `dev login failed for ${email}: ${response.body}`);
      return response.json().token as string;
    };
    const [teacherToken, otherTeacherToken] = await Promise.all([
      login("delete-teacher@integration.test"),
      login("delete-teacher-other@integration.test"),
    ]);
    const auth = (token: string) => ({ authorization: `Bearer ${token}` });
    const deleteUrl = (id: string) => `/assignments/${id}`;

    await t.test("unauthenticated requests cannot delete assignments", async () => {
      const response = await app!.inject({ method: "DELETE", url: deleteUrl(ids.assignmentClean) });
      assert.equal(response.statusCode, 401);
    });

    await t.test("a teacher cannot delete another teacher's assignment", async () => {
      const response = await app!.inject({ method: "DELETE", url: deleteUrl(ids.assignmentClean), headers: auth(otherTeacherToken) });
      assert.equal(response.statusCode, 403);
    });

    await t.test("an assignment with practice sessions cannot be deleted", async () => {
      const response = await app!.inject({ method: "DELETE", url: deleteUrl(ids.assignmentSession), headers: auth(teacherToken) });
      assert.equal(response.statusCode, 409);
      assert.ok(await prisma.assignment.findUnique({ where: { id: ids.assignmentSession } }));
    });

    await t.test("an assignment in an ended relationship cannot be deleted", async () => {
      const response = await app!.inject({ method: "DELETE", url: deleteUrl(ids.assignmentEnded), headers: auth(teacherToken) });
      assert.equal(response.statusCode, 409);
      assert.ok(await prisma.assignment.findUnique({ where: { id: ids.assignmentEnded } }));
    });

    await t.test("the creator can delete a clean assignment with audit", async () => {
      const response = await app!.inject({ method: "DELETE", url: deleteUrl(ids.assignmentClean), headers: auth(teacherToken) });
      assert.equal(response.statusCode, 204);
      assert.equal(await prisma.assignment.findUnique({ where: { id: ids.assignmentClean } }), null);
      const audit = await prisma.auditEvent.findFirst({ where: { resource: "Assignment", resourceId: ids.assignmentClean, action: "assignment.deleted" } });
      assert.ok(audit);
      assert.equal(audit.actorId, ids.teacher);
    });
  } finally {
    await app?.close();
    await cleanup();
    await prisma.$disconnect();
  }
});
