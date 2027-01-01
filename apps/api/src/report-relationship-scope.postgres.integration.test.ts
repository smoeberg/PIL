import assert from "node:assert/strict";
import test from "node:test";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "teacher-report-relationship-scope-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

test("PostgreSQL teacher progress report excludes a student's ended-relationship history", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const ids = {
    formerTeacher: "e1010101-0101-4010-8010-101010101010",
    currentTeacher: "e2020202-0202-4020-8020-202020202020",
    student: "e3030303-0303-4030-8030-303030303030",
    endedRelationship: "e4040404-0404-4040-8040-404040404040",
    activeRelationship: "e5050505-0505-4050-8050-505050505050",
    piece: "e6060606-0606-4060-8060-606060606060",
    version: "e7070707-0707-4070-8070-707070707070",
    endedAssignment: "e8080808-0808-4080-8080-808080808080",
    activeAssignment: "e9090909-0909-4090-8090-909090909090",
    endedSession: "ea101010-1010-4010-8010-101010101010",
    activeSession: "ea202020-2020-4020-8020-202020202020",
    endedFeedback: "ea303030-3030-4030-8030-303030303030",
    activeFeedback: "ea404040-4040-4040-8040-404040404040",
  };

  const prisma = new PrismaClient();
  const appPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;

  const cleanup = async () => {
    await prisma.accessGrant.deleteMany({
      where: { studentId: ids.student, teacherId: ids.currentTeacher },
    });
    await prisma.feedback.deleteMany({ where: { id: { in: [ids.endedFeedback, ids.activeFeedback] } } });
    await prisma.practiceSession.deleteMany({ where: { id: { in: [ids.endedSession, ids.activeSession] } } });
    await prisma.assignment.deleteMany({ where: { id: { in: [ids.endedAssignment, ids.activeAssignment] } } });
    await prisma.pieceVersion.deleteMany({ where: { id: ids.version } });
    await prisma.piece.deleteMany({ where: { id: ids.piece } });
    await prisma.teachingRelationship.deleteMany({
      where: { id: { in: [ids.endedRelationship, ids.activeRelationship] } },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [ids.formerTeacher, ids.currentTeacher, ids.student] } },
    });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: ids.formerTeacher, email: "report-former-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: ids.currentTeacher, email: "report-current-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: ids.student, email: "report-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.createMany({
      data: [
        {
          id: ids.endedRelationship,
          teacherId: ids.formerTeacher,
          studentId: ids.student,
          status: "ENDED",
        },
        {
          id: ids.activeRelationship,
          teacherId: ids.currentTeacher,
          studentId: ids.student,
          status: "ACTIVE",
        },
      ],
    });
    await prisma.piece.create({
      data: { id: ids.piece, title: "Relationship-scoped report fixture", createdById: ids.formerTeacher },
    });
    await prisma.pieceVersion.create({
      data: { id: ids.version, pieceId: ids.piece, version: 1, sourceKind: "MANUAL" },
    });
    await prisma.assignment.createMany({
      data: [
        {
          id: ids.endedAssignment,
          relationshipId: ids.endedRelationship,
          pieceVersionId: ids.version,
          createdById: ids.formerTeacher,
          title: "Former teacher assignment",
        },
        {
          id: ids.activeAssignment,
          relationshipId: ids.activeRelationship,
          pieceVersionId: ids.version,
          createdById: ids.currentTeacher,
          title: "Current teacher assignment",
        },
      ],
    });
    await prisma.practiceSession.createMany({
      data: [
        { id: ids.endedSession, assignmentId: ids.endedAssignment, studentId: ids.student },
        { id: ids.activeSession, assignmentId: ids.activeAssignment, studentId: ids.student },
      ],
    });
    await prisma.accessGrant.create({
      data: {
        studentId: ids.student,
        teacherId: ids.currentTeacher,
        status: "PENDING",
      },
    });
    await prisma.feedback.createMany({
      data: [
        {
          id: ids.endedFeedback,
          studentId: ids.student,
          assignmentId: ids.endedAssignment,
          createdById: ids.formerTeacher,
          content: "Former teacher feedback",
          status: "SHARED",
        },
        {
          id: ids.activeFeedback,
          studentId: ids.student,
          assignmentId: ids.activeAssignment,
          createdById: ids.currentTeacher,
          content: "Current teacher feedback",
          status: "SHARED",
        },
      ],
    });

    app = await buildServer({ prisma: appPrisma });
    const login = await app.inject({
      method: "POST",
      url: "/auth/dev-login",
      payload: { email: "report-current-teacher@integration.test" },
    });
    assert.equal(login.statusCode, 200, login.body);

    const response = await app.inject({
      method: "GET",
      url: "/teacher/reports/progress",
      headers: { authorization: `Bearer ${login.json().token as string}` },
    });
    assert.equal(response.statusCode, 200, response.body);
    const rows = response.json().rows as Array<{
      student: { id: string };
      assignmentCount: number;
      practiceSessionCount: number;
      completedPracticeSessionCount: number;
      feedbackCount: number;
    }>;
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.student.id, ids.student);
    assert.equal(rows[0]?.assignmentCount, 1);
    assert.equal(rows[0]?.practiceSessionCount, 1);
    assert.equal(rows[0]?.completedPracticeSessionCount, 0);
    assert.equal(rows[0]?.feedbackCount, 1);

    // Explicit student approval restores historical session/feedback visibility,
    // but does not expand the active assignment count.
    await prisma.accessGrant.update({
      where: { studentId_teacherId: { studentId: ids.student, teacherId: ids.currentTeacher } },
      data: { status: "GRANTED" },
    });
    const grantedResponse = await app.inject({
      method: "GET",
      url: "/teacher/reports/progress",
      headers: { authorization: `Bearer ${login.json().token as string}` },
    });
    assert.equal(grantedResponse.statusCode, 200, grantedResponse.body);
    const grantedRows = grantedResponse.json().rows as typeof rows;
    assert.equal(grantedRows[0]?.assignmentCount, 1);
    assert.equal(grantedRows[0]?.practiceSessionCount, 2);
    assert.equal(grantedRows[0]?.feedbackCount, 2);
  } finally {
    if (app) await app.close();
    await cleanup();
    await appPrisma.$disconnect();
    await prisma.$disconnect();
  }
});
