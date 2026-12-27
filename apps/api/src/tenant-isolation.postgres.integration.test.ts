import assert from "node:assert/strict";
import test from "node:test";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "tenant-isolation-postgres-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const ids = {
  orgA: "c1010101-0101-4101-8101-010101010101",
  orgB: "c2020202-0202-4202-8202-020202020202",
  adminA: "c3030303-0303-4303-8303-030303030303",
  teacherA: "c4040404-0404-4404-8404-040404040404",
  studentA: "c5050505-0505-4505-8505-050505050505",
  adminB: "c6060606-0606-4606-8606-060606060606",
  teacherB: "c7070707-0707-4707-8707-070707070707",
  studentB: "c8080808-0808-4808-8808-080808080808",
  relationshipA: "c9090909-0909-4909-8909-090909090909",
  relationshipB: "ca0a0a0a-0a0a-40a0-80a0-0a0a0a0a0a0a",
  pieceA: "cb0b0b0b-0b0b-40b0-80b0-0b0b0b0b0b0b",
  pieceB: "cc0c0c0c-0c0c-40c0-80c0-0c0c0c0c0c0c",
  versionA: "cd0d0d0d-0d0d-40d0-80d0-0d0d0d0d0d0d",
  versionB: "ce0e0e0e-0e0e-40e0-80e0-0e0e0e0e0e0e",
  assignmentA: "cf0f0f0f-0f0f-40f0-80f0-0f0f0f0f0f0f",
  assignmentB: "d0101010-1010-4010-8010-101010101010",
  audioB: "d1111111-1111-4111-8111-111111111111",
  jobB: "d2121212-1212-4212-8212-121212121212",
  feedbackB: "d3131313-1313-4313-8313-131313131313",
};

const accounts = [
  { id: ids.adminA, email: "tenant-admin-a@integration.test", role: "TEACHER" as const },
  { id: ids.teacherA, email: "tenant-teacher-a@integration.test", role: "TEACHER" as const },
  { id: ids.studentA, email: "tenant-student-a@integration.test", role: "STUDENT" as const },
  { id: ids.adminB, email: "tenant-admin-b@integration.test", role: "TEACHER" as const },
  { id: ids.teacherB, email: "tenant-teacher-b@integration.test", role: "TEACHER" as const },
  { id: ids.studentB, email: "tenant-student-b@integration.test", role: "STUDENT" as const },
];

test("PostgreSQL tenant isolation: organization admin API rejects foreign and revoked memberships", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;

  const cleanup = async () => {
    await prisma.feedback.deleteMany({ where: { id: ids.feedbackB } });
    await prisma.audioAnalysisJob.deleteMany({ where: { id: ids.jobB } });
    await prisma.audioAsset.deleteMany({ where: { id: ids.audioB } });
    await prisma.scoreLayer.deleteMany({ where: { assignmentId: ids.assignmentB } });
    await prisma.assignment.deleteMany({ where: { id: { in: [ids.assignmentA, ids.assignmentB] } } });
    await prisma.pieceVersion.deleteMany({ where: { id: { in: [ids.versionA, ids.versionB] } } });
    await prisma.piece.deleteMany({ where: { id: { in: [ids.pieceA, ids.pieceB] } } });
    await prisma.teachingRelationship.deleteMany({ where: { id: { in: [ids.relationshipA, ids.relationshipB] } } });
    await prisma.membership.deleteMany({ where: { userId: { in: accounts.map((account) => account.id) } } });
    await prisma.organization.deleteMany({ where: { id: { in: [ids.orgA, ids.orgB] } } });
    await prisma.user.deleteMany({ where: { id: { in: accounts.map((account) => account.id) } } });
  };

  try {
    await cleanup();
    await prisma.organization.createMany({
      data: [
        { id: ids.orgA, name: "Tenant A", kind: "MUSIC_SCHOOL" },
        { id: ids.orgB, name: "Tenant B", kind: "MUSIC_SCHOOL" },
      ],
    });
    await prisma.user.createMany({
      data: accounts.map((account) => ({
        id: account.id,
        displayName: account.email,
        email: account.email,
        role: account.role,
        status: "ACTIVE",
      })),
    });
    await prisma.membership.createMany({
      data: [
        { userId: ids.adminA, organizationId: ids.orgA, role: "ORGANIZATION_ADMIN", active: true },
        { userId: ids.teacherA, organizationId: ids.orgA, role: "TEACHER", active: true },
        { userId: ids.studentA, organizationId: ids.orgA, role: "STUDENT", active: true },
        { userId: ids.adminB, organizationId: ids.orgB, role: "ORGANIZATION_ADMIN", active: true },
        { userId: ids.teacherB, organizationId: ids.orgB, role: "TEACHER", active: true },
        { userId: ids.studentB, organizationId: ids.orgB, role: "STUDENT", active: true },
      ],
    });

    await prisma.teachingRelationship.createMany({
      data: [
        { id: ids.relationshipA, teacherId: ids.teacherA, studentId: ids.studentA, organizationId: ids.orgA, status: "ACTIVE" },
        { id: ids.relationshipB, teacherId: ids.teacherB, studentId: ids.studentB, organizationId: ids.orgB, status: "ACTIVE" },
      ],
    });
    await prisma.piece.createMany({
      data: [
        { id: ids.pieceA, title: "Tenant A piece" },
        { id: ids.pieceB, title: "Tenant B piece" },
      ],
    });
    await prisma.pieceVersion.createMany({
      data: [
        { id: ids.versionA, pieceId: ids.pieceA, version: 1, sourceKind: "MUSICXML" },
        { id: ids.versionB, pieceId: ids.pieceB, version: 1, sourceKind: "MUSICXML" },
      ],
    });
    await prisma.assignment.createMany({
      data: [
        { id: ids.assignmentA, relationshipId: ids.relationshipA, pieceVersionId: ids.versionA, createdById: ids.teacherA, title: "Tenant A assignment" },
        { id: ids.assignmentB, relationshipId: ids.relationshipB, pieceVersionId: ids.versionB, createdById: ids.teacherB, title: "Tenant B assignment" },
      ],
    });
    await prisma.scoreLayer.create({
      data: {
        assignmentId: ids.assignmentB, kind: "STUDENT", basePieceVersionId: ids.versionB, createdById: ids.teacherB,
        revisions: { create: { revision: 1, content: { schema: "pil.score-layer-content", version: 1, entries: [] }, createdById: ids.teacherB } },
      },
    });
    await prisma.audioAsset.create({
      data: { id: ids.audioB, kind: "STUDENT_RECORDING", uploaderId: ids.studentB, assignmentId: ids.assignmentB, pieceVersionId: ids.versionB, format: "audio/wav", sharingScope: "TEACHER", storageKey: "tenant-b/private-recording.wav" },
    });
    await prisma.audioAnalysisJob.create({
      data: { id: ids.jobB, audioAssetId: ids.audioB, basePieceVersionId: ids.versionB, engineName: "integration-fixture", engineVersion: "1" },
    });
    await prisma.feedback.create({
      data: { id: ids.feedbackB, studentId: ids.studentB, assignmentId: ids.assignmentB, createdById: ids.teacherB, content: "Tenant B private feedback", status: "SHARED" },
    });

    app = await buildServer({ prisma: new PrismaClient() });
    const login = async (email: string) => {
      const response = await app!.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
      assert.equal(response.statusCode, 200, `dev login failed for ${email}: ${response.body}`);
      return response.json().token as string;
    };
    const [adminAToken, adminBToken, teacherAToken, studentAToken, teacherBToken] = await Promise.all([
      login("tenant-admin-a@integration.test"),
      login("tenant-admin-b@integration.test"),
      login("tenant-teacher-a@integration.test"),
      login("tenant-student-a@integration.test"),
      login("tenant-teacher-b@integration.test"),
    ]);

    const ownOverview = await app.inject({
      method: "GET",
      url: "/organization-admin/overview",
      headers: { authorization: `Bearer ${adminAToken}` },
    });
    assert.equal(ownOverview.statusCode, 200);
    assert.deepEqual(ownOverview.json().organizations.map((organization: { id: string }) => organization.id), [ids.orgA]);

    const foreignAudit = await app.inject({
      method: "GET",
      url: `/organization-admin/audit?organizationId=${ids.orgB}`,
      headers: { authorization: `Bearer ${adminAToken}` },
    });
    assert.equal(foreignAudit.statusCode, 404);

    const otherTenantOverview = await app.inject({
      method: "GET",
      url: "/organization-admin/overview",
      headers: { authorization: `Bearer ${adminBToken}` },
    });
    assert.equal(otherTenantOverview.statusCode, 200);
    assert.deepEqual(otherTenantOverview.json().organizations.map((organization: { id: string }) => organization.id), [ids.orgB]);

    const teacherDenied = await app.inject({
      method: "GET",
      url: "/organization-admin/overview",
      headers: { authorization: `Bearer ${teacherAToken}` },
    });
    assert.equal(teacherDenied.statusCode, 403);

    const foreignAssignmentForTeacher = await app.inject({
      method: "GET", url: `/assignments/${ids.assignmentB}`,
      headers: { authorization: `Bearer ${teacherAToken}` },
    });
    assert.equal(foreignAssignmentForTeacher.statusCode, 403);

    const foreignAssignmentForStudent = await app.inject({
      method: "GET", url: `/assignments/${ids.assignmentB}`,
      headers: { authorization: `Bearer ${studentAToken}` },
    });
    assert.equal(foreignAssignmentForStudent.statusCode, 403);

    const foreignScoreLayers = await app.inject({
      method: "GET", url: `/assignments/${ids.assignmentB}/score-layers`,
      headers: { authorization: `Bearer ${teacherAToken}` },
    });
    assert.equal(foreignScoreLayers.statusCode, 403);

    const foreignAnalysis = await app.inject({
      method: "GET", url: `/analysis-jobs/${ids.jobB}`,
      headers: { authorization: `Bearer ${teacherAToken}` },
    });
    assert.equal(foreignAnalysis.statusCode, 403);

    const ownerAnalysis = await app.inject({
      method: "GET", url: `/analysis-jobs/${ids.jobB}`,
      headers: { authorization: `Bearer ${teacherBToken}` },
    });
    assert.equal(ownerAnalysis.statusCode, 200);
    assert.equal(ownerAnalysis.json().audioAsset.storageKey, undefined);

    const foreignFeedbackEdit = await app.inject({
      method: "PATCH", url: `/feedback/${ids.feedbackB}`,
      headers: { authorization: `Bearer ${teacherAToken}` },
      payload: { content: "Unauthorized edit" },
    });
    assert.equal(foreignFeedbackEdit.statusCode, 403);
    assert.equal((await prisma.feedback.findUnique({ where: { id: ids.feedbackB } }))?.content, "Tenant B private feedback");

    await prisma.membership.updateMany({
      where: { userId: ids.adminA, organizationId: ids.orgA, role: "ORGANIZATION_ADMIN" },
      data: { active: false },
    });
    const revokedAdminDenied = await app.inject({
      method: "GET",
      url: "/organization-admin/overview",
      headers: { authorization: `Bearer ${adminAToken}` },
    });
    assert.equal(revokedAdminDenied.statusCode, 403);
  } finally {
    if (app) await app.close();
    await cleanup();
    await prisma.$disconnect();
  }
});
