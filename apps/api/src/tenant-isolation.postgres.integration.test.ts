import assert from "node:assert/strict";
import test from "node:test";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";
import { createLocalSourceStorage } from "./source-storage.js";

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
  assignmentForMultiOrgTeacher: "d0252525-2525-4525-8525-252525252525",
  relationshipForMultiOrgTeacher: "d6262626-2626-4626-8626-262626262626",
  studentForMultiOrgTeacher: "d7272727-2727-4727-8727-272727272727",
  audioB: "d1111111-1111-4111-8111-111111111111",
  jobB: "d2121212-1212-4212-8212-121212121212",
  feedbackB: "d3131313-1313-4313-8313-131313131313",
  interpretationB: "d2323232-2323-4323-8323-232323232323",
  practiceSessionB: "d4141415-1414-4414-8414-141414141415",
  studentNoteB: "d5161616-1616-4616-8616-161616161616",
  teacherNoteB: "d5171717-1717-4717-8717-171717171717",
  lessonB: "d5181818-1818-4818-8818-181818181818",
  journalB: "d5191919-1919-4919-8919-191919191919",
  threadB: "d5202020-2020-4020-8020-202020202020",
  messageB: "d5212121-2121-4121-8121-121212121212",
  grantB: "d5222222-2222-4222-8222-222222222222",
  notificationB: "d5232323-2323-4323-8323-232323232323",
  personalGoalB: "d6242424-2424-4424-8424-242424242424",
  invitationB: "d5242424-2424-4424-8424-242424242424",
  sessionA: "d6161616-1616-4616-8616-161616161616",
  sessionB: "d4141414-1414-4414-8414-141414141414",
  grantA: "d5151515-1515-4515-8515-151515151515",
  raceTeacher: "d7171717-1717-4717-8717-171717171717",
  raceStudent: "d8181818-1818-4818-8818-181818181818",
  raceRelationship: "d9191919-1919-4919-8919-191919191919",
  racePiece: "da1a1a1a-1a1a-41a1-81a1-1a1a1a1a1a1a",
  raceVersion: "db2b2b2b-2b2b-42b2-82b2-2b2b2b2b2b2b",
};

const accounts = [
  { id: ids.adminA, email: "tenant-admin-a@integration.test", role: "TEACHER" as const },
  { id: ids.teacherA, email: "tenant-teacher-a@integration.test", role: "TEACHER" as const },
  { id: ids.studentA, email: "tenant-student-a@integration.test", role: "STUDENT" as const },
  { id: ids.adminB, email: "tenant-admin-b@integration.test", role: "TEACHER" as const },
  { id: ids.teacherB, email: "tenant-teacher-b@integration.test", role: "TEACHER" as const },
  { id: ids.studentB, email: "tenant-student-b@integration.test", role: "STUDENT" as const },
  { id: ids.studentForMultiOrgTeacher, email: "tenant-multi-org-student-b@integration.test", role: "STUDENT" as const },
];

test("PostgreSQL tenant isolation: cross-tenant IDOR/BOLA matrix rejects foreign IDs and revoked memberships", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;

  const cleanup = async () => {
    const userIds = accounts.map((account) => account.id);
    await prisma.auditEvent.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.notification.deleteMany({ where: { id: ids.notificationB } });
    await prisma.studentPersonalGoal.deleteMany({ where: { id: ids.personalGoalB } });
    await prisma.studentPracticePreference.deleteMany({ where: { studentId: ids.studentB } });
    await prisma.childPictureLogin.deleteMany({ where: { userId: { in: [ids.studentA, ids.studentB] } } });
    await prisma.message.deleteMany({ where: { id: ids.messageB } });
    await prisma.messageThread.deleteMany({ where: { id: ids.threadB } });
    await prisma.accessGrant.deleteMany({ where: { id: ids.grantB } });
    await prisma.studentNote.deleteMany({ where: { id: ids.studentNoteB } });
    await prisma.teacherNote.deleteMany({ where: { id: ids.teacherNoteB } });
    await prisma.teacherLessonRecord.deleteMany({ where: { id: ids.journalB } });
    await prisma.scheduledLesson.deleteMany({ where: { id: ids.lessonB } });
    await prisma.practiceSession.deleteMany({ where: { id: ids.practiceSessionB } });
    await prisma.organizationInvitation.deleteMany({ where: { id: ids.invitationB } });
    await prisma.feedback.deleteMany({ where: { id: ids.feedbackB } });
    await prisma.audioAnalysisJob.deleteMany({ where: { id: ids.jobB } });
    await prisma.audioAsset.deleteMany({ where: { id: ids.audioB } });
    await prisma.scoreLayer.deleteMany({ where: { assignmentId: ids.assignmentB } });
    await prisma.assignment.deleteMany({ where: { id: { in: [ids.assignmentA, ids.assignmentB, ids.assignmentForMultiOrgTeacher] } } });
    await prisma.pieceVersion.deleteMany({ where: { id: { in: [ids.versionA, ids.versionB] } } });
    await prisma.piece.deleteMany({ where: { id: { in: [ids.pieceA, ids.pieceB] } } });
    await prisma.teachingRelationship.deleteMany({ where: { id: { in: [ids.relationshipA, ids.relationshipB, ids.relationshipForMultiOrgTeacher] } } });
    await prisma.membership.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: [ids.orgA, ids.orgB] } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.auditEvent.deleteMany({ where: { actorId: { in: userIds } } });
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
        // One account belongs to both tenants, but only as a teacher in Tenant B.
        // Tenant-scoped admin and teaching access must still be resolved per organization.
        { userId: ids.adminA, organizationId: ids.orgB, role: "TEACHER", active: true },
        { userId: ids.teacherA, organizationId: ids.orgA, role: "TEACHER", active: true },
        { userId: ids.studentA, organizationId: ids.orgA, role: "STUDENT", active: true },
        // Student membership in Tenant B alone must not grant access to B assignments:
        // this student has an active teaching relationship only in Tenant A.
        { userId: ids.studentA, organizationId: ids.orgB, role: "STUDENT", active: true },
        { userId: ids.adminB, organizationId: ids.orgB, role: "ORGANIZATION_ADMIN", active: true },
        { userId: ids.teacherB, organizationId: ids.orgB, role: "TEACHER", active: true },
        { userId: ids.studentB, organizationId: ids.orgB, role: "STUDENT", active: true },
        { userId: ids.studentForMultiOrgTeacher, organizationId: ids.orgB, role: "STUDENT", active: true },
      ],
    });

    await prisma.teachingRelationship.createMany({
      data: [
        { id: ids.relationshipA, teacherId: ids.teacherA, studentId: ids.studentA, organizationId: ids.orgA, status: "ACTIVE" },
        { id: ids.relationshipB, teacherId: ids.teacherB, studentId: ids.studentB, organizationId: ids.orgB, status: "ACTIVE" },
        // The same multi-organization account is a legitimate teacher for this student in Tenant B.
        { id: ids.relationshipForMultiOrgTeacher, teacherId: ids.adminA, studentId: ids.studentForMultiOrgTeacher, organizationId: ids.orgB, status: "ACTIVE" },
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
        { id: ids.assignmentForMultiOrgTeacher, relationshipId: ids.relationshipForMultiOrgTeacher, pieceVersionId: ids.versionB, createdById: ids.adminA, title: "Tenant B assignment for multi-organization teacher" },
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
    await prisma.aIInterpretation.create({
      data: { id: ids.interpretationB, jobId: ids.jobB, suggestion: "Tenant B private AI suggestion" },
    });
    await prisma.practiceSession.create({
      data: { id: ids.practiceSessionB, assignmentId: ids.assignmentB, studentId: ids.studentB, reflection: "Tenant B private reflection" },
    });
    await prisma.studentNote.create({
      data: { id: ids.studentNoteB, studentId: ids.studentB, assignmentId: ids.assignmentB, content: "Tenant B private student note" },
    });
    await prisma.teacherNote.create({
      data: { id: ids.teacherNoteB, relationshipId: ids.relationshipB, content: "Tenant B private teacher note" },
    });
    await prisma.scheduledLesson.create({
      data: {
        id: ids.lessonB, relationshipId: ids.relationshipB,
        startsAt: new Date("2027-02-01T09:00:00.000Z"), endsAt: new Date("2027-02-01T09:45:00.000Z"),
        timeZone: "Europe/Copenhagen", title: "Tenant B private lesson",
      },
    });
    await prisma.teacherLessonRecord.create({
      data: {
        id: ids.journalB, relationshipId: ids.relationshipB, scheduledLessonId: ids.lessonB,
        lessonDate: new Date("2027-02-01T12:00:00.000Z"), summary: "Tenant B private journal",
      },
    });
    await prisma.messageThread.create({
      data: { id: ids.threadB, teacherId: ids.teacherB, studentId: ids.studentB },
    });
    await prisma.message.create({
      data: { id: ids.messageB, threadId: ids.threadB, senderId: ids.teacherB, body: "Tenant B private message" },
    });
    await prisma.accessGrant.create({
      data: { id: ids.grantB, studentId: ids.studentB, teacherId: ids.teacherB, status: "PENDING" },
    });
    await prisma.notification.create({
      data: { id: ids.notificationB, userId: ids.studentB, type: "TENANT_TEST", title: "Tenant B private notification" },
    });
    await prisma.studentPersonalGoal.create({
      data: { id: ids.personalGoalB, studentId: ids.studentB, title: "Tenant B private personal goal" },
    });
    await prisma.studentPracticePreference.create({
      data: { studentId: ids.studentB, minutesPerWeek: 75, preferredDays: ["MONDAY", "THURSDAY"] },
    });
    await prisma.organizationInvitation.create({
      data: {
        id: ids.invitationB, organizationId: ids.orgB, inviterId: ids.adminB,
        email: "tenant-b-invitation@integration.test", role: "STUDENT",
        tokenHash: "tenant-b-invitation-token-hash", expiresAt: new Date("2027-02-01T00:00:00.000Z"),
      },
    });

    app = await buildServer({ prisma: new PrismaClient() });
    const login = async (email: string) => {
      const response = await app!.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
      assert.equal(response.statusCode, 200, `dev login failed for ${email}: ${response.body}`);
      return response.json().token as string;
    };
    const [adminAToken, adminBToken, teacherAToken, studentAToken, teacherBToken, studentBToken] = await Promise.all([
      login("tenant-admin-a@integration.test"),
      login("tenant-admin-b@integration.test"),
      login("tenant-teacher-a@integration.test"),
      login("tenant-student-a@integration.test"),
      login("tenant-teacher-b@integration.test"),
      login("tenant-student-b@integration.test"),
    ]);
    const auth = (token: string) => ({ authorization: `Bearer ${token}` });

    const ownOverview = await app.inject({
      method: "GET",
      url: "/organization-admin/overview",
      headers: { authorization: `Bearer ${adminAToken}` },
    });
    assert.equal(ownOverview.statusCode, 200);
    assert.deepEqual(ownOverview.json().organizations.map((organization: { id: string }) => organization.id), [ids.orgA]);

    const multiOrganizationUserForeignAssignment = await app.inject({
      method: "GET",
      url: `/assignments/${ids.assignmentB}`,
      headers: { authorization: `Bearer ${adminAToken}` },
    });
    assert.equal(multiOrganizationUserForeignAssignment.statusCode, 403);
    assert.equal(
      (await prisma.assignment.findUnique({ where: { id: ids.assignmentB } }))?.title,
      "Tenant B assignment",
    );

    const multiOrganizationTeacherOwnAssignment = await app.inject({
      method: "GET",
      url: `/assignments/${ids.assignmentForMultiOrgTeacher}`,
      headers: { authorization: `Bearer ${adminAToken}` },
    });
    assert.equal(multiOrganizationTeacherOwnAssignment.statusCode, 200, multiOrganizationTeacherOwnAssignment.body);
    assert.equal(multiOrganizationTeacherOwnAssignment.json().title, "Tenant B assignment for multi-organization teacher");

    const foreignAudit = await app.inject({
      method: "GET",
      url: `/organization-admin/audit?organizationId=${ids.orgB}`,
      headers: { authorization: `Bearer ${adminAToken}` },
    });
    assert.equal(foreignAudit.statusCode, 404);

    const foreignOrganizationPatch = await app.inject({
      method: "PATCH",
      url: `/organization-admin/organizations/${ids.orgB}`,
      headers: { authorization: `Bearer ${adminAToken}` },
      payload: { name: "Unauthorized cross-tenant rename" },
    });
    assert.equal(foreignOrganizationPatch.statusCode, 404, foreignOrganizationPatch.body);
    assert.equal((await prisma.organization.findUnique({ where: { id: ids.orgB } }))?.name, "Tenant B");
    assert.equal(await prisma.auditEvent.count({
      where: { actorId: ids.adminA, resource: "Organization", resourceId: ids.orgB, action: "organization.updated" },
    }), 0);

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

    const studentMembershipInTenantB = await prisma.membership.findFirst({
      where: { userId: ids.studentA, organizationId: ids.orgB, role: "STUDENT", active: true },
    });
    assert.ok(studentMembershipInTenantB, "fixture must prove that the student is an active member of Tenant B");
    assert.equal(
      await prisma.teachingRelationship.count({
        where: { studentId: ids.studentA, organizationId: ids.orgB, status: "ACTIVE" },
      }),
      0,
      "the student must not have a teaching relationship in Tenant B",
    );
    const foreignAssignmentForStudent = await app.inject({
      method: "GET", url: `/assignments/${ids.assignmentB}`,
      headers: { authorization: `Bearer ${studentAToken}` },
    });
    assert.equal(foreignAssignmentForStudent.statusCode, 403, foreignAssignmentForStudent.body);
    assert.equal(
      (await prisma.assignment.findUnique({ where: { id: ids.assignmentB } }))?.title,
      "Tenant B assignment",
      "membership without a teaching relationship must not expose or mutate the foreign assignment",
    );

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

    await t.test("foreign core resource writes are rejected without changes", async () => {
      const assignmentPatch = await app!.inject({
        method: "PATCH", url: `/assignments/${ids.assignmentB}`, headers: auth(teacherAToken),
        payload: { title: "Unauthorized assignment edit" },
      });
      assert.equal(assignmentPatch.statusCode, 403, assignmentPatch.body);
      assert.equal((await prisma.assignment.findUnique({ where: { id: ids.assignmentB } }))?.title, "Tenant B assignment");

      const assignmentDelete = await app!.inject({
        method: "DELETE", url: `/assignments/${ids.assignmentB}`, headers: auth(teacherAToken),
      });
      assert.equal(assignmentDelete.statusCode, 403, assignmentDelete.body);
      assert.ok(await prisma.assignment.findUnique({ where: { id: ids.assignmentB } }));

      const audioPatch = await app!.inject({
        method: "PATCH", url: `/audio-assets/${ids.audioB}`, headers: auth(studentAToken),
        payload: { sharingScope: "PRIVATE" },
      });
      assert.equal(audioPatch.statusCode, 403, audioPatch.body);
      assert.equal((await prisma.audioAsset.findUnique({ where: { id: ids.audioB } }))?.sharingScope, "TEACHER");

      const audioDelete = await app!.inject({
        method: "DELETE", url: `/audio-assets/${ids.audioB}`, headers: auth(studentAToken),
      });
      assert.equal(audioDelete.statusCode, 403, audioDelete.body);
      assert.ok(await prisma.audioAsset.findUnique({ where: { id: ids.audioB } }));

      const foreignFile = await app!.inject({
        method: "GET", url: `/audio-assets/${ids.audioB}/file`, headers: auth(teacherAToken),
      });
      assert.equal(foreignFile.statusCode, 403, foreignFile.body);

      const foreignJob = await app!.inject({
        method: "POST", url: `/audio-assets/${ids.audioB}/analysis-jobs`, headers: auth(studentAToken), payload: {},
      });
      assert.equal(foreignJob.statusCode, 403, foreignJob.body);
      assert.equal(await prisma.audioAnalysisJob.count({ where: { audioAssetId: ids.audioB } }), 1);

      const foreignDecision = await app!.inject({
        method: "POST", url: `/analysis-jobs/${ids.jobB}/interpretations/${ids.interpretationB}/decision`,
        headers: auth(teacherAToken), payload: { status: "ACCEPTED", expectedDecisionVersion: 0 },
      });
      assert.equal(foreignDecision.statusCode, 403, foreignDecision.body);
      assert.equal((await prisma.aIInterpretation.findUnique({ where: { id: ids.interpretationB } }))?.status, "SUGGESTED");

      const foreignFeedbackDelete = await app!.inject({
        method: "DELETE", url: `/feedback/${ids.feedbackB}`, headers: auth(teacherAToken),
      });
      assert.equal(foreignFeedbackDelete.statusCode, 403, foreignFeedbackDelete.body);
      assert.ok(await prisma.feedback.findUnique({ where: { id: ids.feedbackB } }));

      const foreignRevision = await app!.inject({
        method: "POST", url: `/assignments/${ids.assignmentB}/score-layers/student/revisions`,
        headers: auth(studentAToken), payload: { expectedRevision: 1, content: {} },
      });
      assert.equal(foreignRevision.statusCode, 403, foreignRevision.body);
      assert.equal(await prisma.scoreLayerRevision.count({ where: { layer: { assignmentId: ids.assignmentB } } }), 1);
      assert.equal((await prisma.scoreLayer.findFirst({ where: { assignmentId: ids.assignmentB, kind: "STUDENT" } }))?.currentRevision, 1);

      const foreignSession = await app!.inject({
        method: "PATCH", url: `/practice-sessions/${ids.practiceSessionB}`, headers: auth(studentAToken),
        payload: { reflection: "Unauthorized reflection" },
      });
      assert.equal(foreignSession.statusCode, 403, foreignSession.body);
      assert.equal((await prisma.practiceSession.findUnique({ where: { id: ids.practiceSessionB } }))?.reflection, "Tenant B private reflection");

      const foreignRelationshipEnd = await app!.inject({
        method: "POST", url: `/relationships/${ids.relationshipB}/end`, headers: auth(teacherAToken),
      });
      assert.equal(foreignRelationshipEnd.statusCode, 403, foreignRelationshipEnd.body);
      assert.equal((await prisma.teachingRelationship.findUnique({ where: { id: ids.relationshipB } }))?.status, "ACTIVE");
    });

    await t.test("foreign notes, lessons, messages, grants and notifications are rejected", async () => {
      const foreignTeacherNote = await app!.inject({
        method: "PATCH", url: `/teacher/notes/${ids.teacherNoteB}`, headers: auth(teacherAToken),
        payload: { content: "Unauthorized teacher note" },
      });
      assert.equal(foreignTeacherNote.statusCode, 403, foreignTeacherNote.body);
      assert.equal((await prisma.teacherNote.findUnique({ where: { id: ids.teacherNoteB } }))?.content, "Tenant B private teacher note");

      const foreignTeacherNoteDelete = await app!.inject({
        method: "DELETE", url: `/teacher/notes/${ids.teacherNoteB}`, headers: auth(teacherAToken),
      });
      assert.equal(foreignTeacherNoteDelete.statusCode, 403, foreignTeacherNoteDelete.body);
      assert.ok(await prisma.teacherNote.findUnique({ where: { id: ids.teacherNoteB } }));

      const foreignStudentNote = await app!.inject({
        method: "PATCH", url: `/notes/${ids.studentNoteB}`, headers: auth(studentAToken),
        payload: { content: "Unauthorized student note" },
      });
      assert.equal(foreignStudentNote.statusCode, 403, foreignStudentNote.body);
      assert.equal((await prisma.studentNote.findUnique({ where: { id: ids.studentNoteB } }))?.content, "Tenant B private student note");

      const foreignStudentNoteDelete = await app!.inject({
        method: "DELETE", url: `/notes/${ids.studentNoteB}`, headers: auth(studentAToken),
      });
      assert.equal(foreignStudentNoteDelete.statusCode, 403, foreignStudentNoteDelete.body);
      assert.ok(await prisma.studentNote.findUnique({ where: { id: ids.studentNoteB } }));

      const foreignJournal = await app!.inject({
        method: "GET", url: `/teacher/students/${ids.studentB}/journal`, headers: auth(teacherAToken),
      });
      assert.equal(foreignJournal.statusCode, 404, foreignJournal.body);
      const foreignJournalWrite = await app!.inject({
        method: "POST", url: `/teacher/students/${ids.studentB}/journal`, headers: auth(teacherAToken),
        payload: { scheduledLessonId: ids.lessonB, summary: "Unauthorized journal" },
      });
      assert.equal(foreignJournalWrite.statusCode, 404, foreignJournalWrite.body);
      assert.equal(await prisma.teacherLessonRecord.count({ where: { summary: "Unauthorized journal" } }), 0);

      const foreignLesson = await app!.inject({
        method: "PATCH", url: `/lessons/${ids.lessonB}`, headers: auth(teacherAToken),
        payload: { title: "Unauthorized lesson" },
      });
      assert.equal(foreignLesson.statusCode, 403, foreignLesson.body);
      assert.equal((await prisma.scheduledLesson.findUnique({ where: { id: ids.lessonB } }))?.title, "Tenant B private lesson");

      const foreignThread = await app!.inject({
        method: "GET", url: `/messages/threads/${ids.threadB}`, headers: auth(studentAToken),
      });
      assert.equal(foreignThread.statusCode, 403, foreignThread.body);
      const foreignMessage = await app!.inject({
        method: "POST", url: `/messages/threads/${ids.threadB}/messages`, headers: auth(studentAToken),
        payload: { body: "Unauthorized message" },
      });
      assert.equal(foreignMessage.statusCode, 403, foreignMessage.body);
      assert.equal(await prisma.message.count({ where: { body: "Unauthorized message" } }), 0);
      const foreignRead = await app!.inject({
        method: "POST", url: `/messages/threads/${ids.threadB}/read`, headers: auth(studentAToken),
      });
      assert.equal(foreignRead.statusCode, 403, foreignRead.body);
      assert.equal((await prisma.message.findUnique({ where: { id: ids.messageB } }))?.readAt, null);

      const foreignGrantApprove = await app!.inject({
        method: "POST", url: `/access-grants/${ids.grantB}/approve`, headers: auth(studentAToken),
      });
      assert.equal(foreignGrantApprove.statusCode, 404, foreignGrantApprove.body);
      const foreignGrantRevoke = await app!.inject({
        method: "POST", url: `/access-grants/${ids.grantB}/revoke`, headers: auth(studentAToken),
      });
      assert.equal(foreignGrantRevoke.statusCode, 404, foreignGrantRevoke.body);
      assert.equal((await prisma.accessGrant.findUnique({ where: { id: ids.grantB } }))?.status, "PENDING");

      const foreignNotification = await app!.inject({
        method: "PATCH", url: `/notifications/${ids.notificationB}/read`, headers: auth(studentAToken),
      });
      assert.equal(foreignNotification.statusCode, 200, foreignNotification.body);
      assert.equal(foreignNotification.json().updated, 0);
      assert.equal((await prisma.notification.findUnique({ where: { id: ids.notificationB } }))?.readAt, null);

      const foreignProgression = await app!.inject({
        method: "PUT", url: `/teacher/students/${ids.studentB}/progression-profile`, headers: auth(teacherAToken),
        payload: { targetLevelNumber: 2 },
      });
      assert.equal(foreignProgression.statusCode, 404, foreignProgression.body);

      const foreignScore = await app!.inject({
        method: "GET", url: `/piece-versions/${ids.versionB}/score`, headers: auth(teacherAToken),
      });
      assert.equal(foreignScore.statusCode, 404, foreignScore.body);
      const foreignStructure = await app!.inject({
        method: "GET", url: `/piece-versions/${ids.versionB}/structure`, headers: auth(teacherAToken),
      });
      assert.equal(foreignStructure.statusCode, 404, foreignStructure.body);

      const studentNotes = await app!.inject({ method: "GET", url: "/notes", headers: auth(studentAToken) });
      assert.equal(studentNotes.statusCode, 200);
      assert.ok(!studentNotes.json().some((note: { id: string }) => note.id === ids.studentNoteB));
      const ownerNotes = await app!.inject({ method: "GET", url: "/notes", headers: auth(studentBToken) });
      assert.equal(ownerNotes.statusCode, 200);
      assert.ok(ownerNotes.json().some((note: { id: string }) => note.id === ids.studentNoteB));
      const teacherNotes = await app!.inject({ method: "GET", url: `/teacher/students/${ids.studentB}/notes`, headers: auth(teacherAToken) });
      assert.equal(teacherNotes.statusCode, 404);
      const lessons = await app!.inject({ method: "GET", url: "/lessons", headers: auth(studentAToken) });
      assert.equal(lessons.statusCode, 200);
      assert.ok(!lessons.json().some((lesson: { id: string }) => lesson.id === ids.lessonB));
      const threads = await app!.inject({ method: "GET", url: "/messages/threads", headers: auth(studentAToken) });
      assert.equal(threads.statusCode, 200);
      assert.ok(!threads.json().some((thread: { id: string }) => thread.id === ids.threadB));
      const grants = await app!.inject({ method: "GET", url: "/access-grants", headers: auth(studentAToken) });
      assert.equal(grants.statusCode, 200);
      assert.ok(!grants.json().some((grant: { id: string }) => grant.id === ids.grantB));
      const notifications = await app!.inject({ method: "GET", url: "/notifications", headers: auth(studentAToken) });
      assert.equal(notifications.statusCode, 200);
      assert.ok(!notifications.json().notifications.some((notification: { id: string }) => notification.id === ids.notificationB));
    });

    await t.test("personal goals and practice preferences stay private to their student", async () => {
      const foreignGoalList = await app!.inject({
        method: "GET", url: "/me/personal-goals", headers: auth(studentAToken),
      });
      assert.equal(foreignGoalList.statusCode, 200, foreignGoalList.body);
      assert.deepEqual(foreignGoalList.json().goals, []);

      const foreignGoalUpdate = await app!.inject({
        method: "PATCH", url: `/me/personal-goals/${ids.personalGoalB}`,
        headers: auth(studentAToken), payload: { title: "Unauthorized goal takeover" },
      });
      assert.equal(foreignGoalUpdate.statusCode, 404, foreignGoalUpdate.body);
      assert.equal(
        (await prisma.studentPersonalGoal.findUnique({ where: { id: ids.personalGoalB } }))?.title,
        "Tenant B private personal goal",
      );

      const foreignGoalDelete = await app!.inject({
        method: "DELETE", url: `/me/personal-goals/${ids.personalGoalB}`, headers: auth(studentAToken),
      });
      assert.equal(foreignGoalDelete.statusCode, 404, foreignGoalDelete.body);
      assert.ok(await prisma.studentPersonalGoal.findUnique({ where: { id: ids.personalGoalB } }));

      const ownPreferenceBefore = await app!.inject({
        method: "GET", url: "/me/practice-preference", headers: auth(studentAToken),
      });
      assert.equal(ownPreferenceBefore.statusCode, 200, ownPreferenceBefore.body);
      assert.equal(ownPreferenceBefore.json().preference, null);

      const ownPreferenceWrite = await app!.inject({
        method: "PUT", url: "/me/practice-preference", headers: auth(studentAToken),
        payload: { minutesPerWeek: 30, preferredDays: ["TUESDAY"] },
      });
      assert.equal(ownPreferenceWrite.statusCode, 200, ownPreferenceWrite.body);
      assert.deepEqual(ownPreferenceWrite.json().preference, { minutesPerWeek: 30, preferredDays: ["TUESDAY"] });

      const ownerPreference = await app!.inject({
        method: "GET", url: "/me/practice-preference", headers: auth(studentBToken),
      });
      assert.equal(ownerPreference.statusCode, 200, ownerPreference.body);
      assert.deepEqual(ownerPreference.json().preference, {
        minutesPerWeek: 75, preferredDays: ["MONDAY", "THURSDAY"],
      });
      assert.deepEqual(
        (await prisma.studentPracticePreference.findUnique({ where: { studentId: ids.studentB } }))?.preferredDays,
        ["MONDAY", "THURSDAY"],
      );
      assert.equal(
        await prisma.auditEvent.count({
          where: { actorId: ids.studentA, resource: "StudentPersonalGoal", resourceId: ids.personalGoalB },
        }),
        0,
        "a denied cross-student goal mutation must not create an audit event",
      );
    });

    await t.test("foreign organization mutations and invitations are rejected", async () => {
      const foreignOrganization = await app!.inject({
        method: "PATCH", url: `/organization-admin/organizations/${ids.orgB}`, headers: auth(adminAToken),
        payload: { name: "Unauthorized organization" },
      });
      assert.equal(foreignOrganization.statusCode, 404, foreignOrganization.body);
      assert.equal((await prisma.organization.findUnique({ where: { id: ids.orgB } }))?.name, "Tenant B");

      const foreignMembership = await prisma.membership.findFirstOrThrow({
        where: { userId: ids.teacherB, organizationId: ids.orgB, role: "TEACHER" },
      });
      const foreignMemberPatch = await app!.inject({
        method: "PATCH", url: `/organization-admin/organizations/${ids.orgB}/members/${foreignMembership.id}`,
        headers: auth(adminAToken), payload: { role: "STUDENT" },
      });
      assert.equal(foreignMemberPatch.statusCode, 404, foreignMemberPatch.body);
      assert.equal((await prisma.membership.findUnique({ where: { id: foreignMembership.id } }))?.role, "TEACHER");
      const foreignMemberDelete = await app!.inject({
        method: "DELETE", url: `/organization-admin/organizations/${ids.orgB}/members/${foreignMembership.id}`,
        headers: auth(adminAToken),
      });
      assert.equal(foreignMemberDelete.statusCode, 404, foreignMemberDelete.body);
      assert.equal((await prisma.membership.findUnique({ where: { id: foreignMembership.id } }))?.active, true);

      const foreignInvitationCreate = await app!.inject({
        method: "POST", url: "/organization-admin/invitations", headers: auth(adminAToken),
        payload: { organizationId: ids.orgB, email: "unauthorized-invitation@integration.test", role: "STUDENT" },
      });
      assert.equal(foreignInvitationCreate.statusCode, 404, foreignInvitationCreate.body);
      assert.equal(await prisma.organizationInvitation.count({ where: { email: "unauthorized-invitation@integration.test" } }), 0);
      const foreignInvitationRevoke = await app!.inject({
        method: "POST", url: `/organization-admin/invitations/${ids.invitationB}/revoke`, headers: auth(adminAToken),
      });
      assert.equal(foreignInvitationRevoke.statusCode, 404, foreignInvitationRevoke.body);
      assert.equal((await prisma.organizationInvitation.findUnique({ where: { id: ids.invitationB } }))?.status, "PENDING");
      const foreignInvitationList = await app!.inject({
        method: "GET", url: `/organization-admin/invitations?organizationId=${ids.orgB}`, headers: auth(adminAToken),
      });
      assert.equal(foreignInvitationList.statusCode, 404, foreignInvitationList.body);
    });

    await t.test("multi-organization memberships are evaluated per organization", async () => {
      const membershipB = await prisma.membership.findFirstOrThrow({
        where: { userId: ids.adminA, organizationId: ids.orgB, role: "TEACHER", active: true },
      });
      const initialOverview = await app!.inject({
        method: "GET", url: "/organization-admin/overview", headers: auth(adminAToken),
      });
      assert.equal(initialOverview.statusCode, 200);
      assert.deepEqual(initialOverview.json().organizations.map((organization: { id: string }) => organization.id), [ids.orgA]);

      const deniedBefore = await app!.inject({
        method: "PATCH", url: `/organization-admin/organizations/${ids.orgB}`, headers: auth(adminAToken),
        payload: { name: "Must not persist without org B admin" },
      });
      assert.equal(deniedBefore.statusCode, 404, deniedBefore.body);
      assert.equal((await prisma.organization.findUnique({ where: { id: ids.orgB } }))?.name, "Tenant B");

      await prisma.membership.update({
        where: { id: membershipB.id }, data: { role: "ORGANIZATION_ADMIN", active: true },
      });
      const bothOrganizations = await app!.inject({
        method: "GET", url: "/organization-admin/overview", headers: auth(adminAToken),
      });
      assert.equal(bothOrganizations.statusCode, 200);
      assert.deepEqual(
        bothOrganizations.json().organizations.map((organization: { id: string }) => organization.id).sort(),
        [ids.orgA, ids.orgB].sort(),
      );
      const allowedB = await app!.inject({
        method: "PATCH", url: `/organization-admin/organizations/${ids.orgB}`, headers: auth(adminAToken),
        payload: { name: "Tenant B updated by multi admin" },
      });
      assert.equal(allowedB.statusCode, 200, allowedB.body);
      assert.equal((await prisma.organization.findUnique({ where: { id: ids.orgB } }))?.name, "Tenant B updated by multi admin");

      await prisma.membership.update({ where: { id: membershipB.id }, data: { active: false } });
      const deniedAfter = await app!.inject({
        method: "PATCH", url: `/organization-admin/organizations/${ids.orgB}`, headers: auth(adminAToken),
        payload: { name: "Must not persist after revocation" },
      });
      assert.equal(deniedAfter.statusCode, 404, deniedAfter.body);
      assert.equal((await prisma.organization.findUnique({ where: { id: ids.orgB } }))?.name, "Tenant B updated by multi admin");

      const allowedA = await app!.inject({
        method: "PATCH", url: `/organization-admin/organizations/${ids.orgA}`, headers: auth(adminAToken),
        payload: { name: "Tenant A updated by multi admin" },
      });
      assert.equal(allowedA.statusCode, 200, allowedA.body);
      assert.equal((await prisma.organization.findUnique({ where: { id: ids.orgA } }))?.name, "Tenant A updated by multi admin");

      await prisma.membership.update({
        where: { id: membershipB.id }, data: { role: "TEACHER", active: true },
      });
    });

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

    await t.test("organization administrator child picture login access is tenant-scoped", async () => {
      await prisma.membership.updateMany({
        where: { userId: ids.adminA, organizationId: ids.orgA, role: "ORGANIZATION_ADMIN" },
        data: { active: true },
      });
      await prisma.user.update({ where: { id: ids.adminA }, data: { role: "ORGANIZATION_ADMIN" } });
      try {
        const headers = auth(adminAToken);
        const ownStatus = await app!.inject({
          method: "GET", url: `/students/${ids.studentA}/child-picture-login`, headers,
        });
        assert.equal(ownStatus.statusCode, 200, ownStatus.body);
        assert.equal(ownStatus.json().enabled, false);

        const ownActivation = await app!.inject({
          method: "PUT", url: `/students/${ids.studentA}/child-picture-login`, headers,
        });
        assert.equal(ownActivation.statusCode, 200, ownActivation.body);
        assert.ok(await prisma.childPictureLogin.findUnique({ where: { userId: ids.studentA } }));

        const foreignStatus = await app!.inject({
          method: "GET", url: `/students/${ids.studentB}/child-picture-login`, headers,
        });
        assert.equal(foreignStatus.statusCode, 403, foreignStatus.body);

        const foreignActivation = await app!.inject({
          method: "PUT", url: `/students/${ids.studentB}/child-picture-login`, headers,
        });
        assert.equal(foreignActivation.statusCode, 403, foreignActivation.body);
        assert.equal(await prisma.childPictureLogin.findUnique({ where: { userId: ids.studentB } }), null);

        const foreignDeactivation = await app!.inject({
          method: "DELETE", url: `/students/${ids.studentB}/child-picture-login`, headers,
        });
        assert.equal(foreignDeactivation.statusCode, 403, foreignDeactivation.body);
        assert.ok(await prisma.childPictureLogin.findUnique({ where: { userId: ids.studentA } }));
        assert.equal(await prisma.childPictureLogin.findUnique({ where: { userId: ids.studentB } }), null);
      } finally {
        await prisma.user.update({ where: { id: ids.adminA }, data: { role: "TEACHER" } });
        await prisma.membership.updateMany({
          where: { userId: ids.adminA, organizationId: ids.orgA, role: "ORGANIZATION_ADMIN" },
          data: { active: false },
        });
      }
    });

    await t.test("organization administrator cannot access platform-wide administration", async () => {
      await prisma.membership.updateMany({
        where: { userId: ids.adminA, organizationId: ids.orgA, role: "ORGANIZATION_ADMIN" },
        data: { active: true },
      });
      await prisma.user.update({ where: { id: ids.adminA }, data: { role: "ORGANIZATION_ADMIN" } });
      try {
        const headers = auth(adminAToken);
        const listUsers = await app!.inject({ method: "GET", url: "/admin/users", headers });
        assert.equal(listUsers.statusCode, 403, listUsers.body);

        const listOrganizations = await app!.inject({ method: "GET", url: "/admin/organizations", headers });
        assert.equal(listOrganizations.statusCode, 403, listOrganizations.body);

        const listAudit = await app!.inject({ method: "GET", url: "/admin/audit", headers });
        assert.equal(listAudit.statusCode, 403, listAudit.body);

        const listRelationships = await app!.inject({ method: "GET", url: "/admin/relationships", headers });
        assert.equal(listRelationships.statusCode, 403, listRelationships.body);

        // Other global administration surfaces must use the same platform-admin boundary.
        for (const url of ["/admin/mail", "/admin/operations", "/admin/retention", "/admin/storage", "/admin/platform-profile"]) {
          const response = await app!.inject({ method: "GET", url, headers });
          assert.equal(response.statusCode, 403, `${url}: ${response.body}`);
        }

        const mailConfigBefore = await prisma.mailServerConfig.findUnique({ where: { id: "global" } });
        const updateMailConfig = await app!.inject({
          method: "PUT", url: "/admin/mail/config", headers,
          payload: { host: "smtp.invalid", port: 587, fromEmail: "pil@example.test", enabled: true },
        });
        assert.equal(updateMailConfig.statusCode, 403, updateMailConfig.body);
        assert.deepEqual(await prisma.mailServerConfig.findUnique({ where: { id: "global" } }), mailConfigBefore);

        const templateCountBeforeDeniedWrite = await prisma.emailTemplate.count({ where: { key: "magic_link" } });
        const updateMailTemplate = await app!.inject({
          method: "PUT", url: "/admin/mail/templates/magic_link", headers,
          payload: { subject: "Unauthorized", textBody: "Login: {{link}}" },
        });
        assert.equal(updateMailTemplate.statusCode, 403, updateMailTemplate.body);
        assert.equal(
          await prisma.emailTemplate.count({ where: { key: "magic_link" } }),
          templateCountBeforeDeniedWrite,
        );

        const platformProfileBefore = await prisma.platformProfile.findUnique({ where: { id: 1 } });
        const updatePlatformProfile = await app!.inject({
          method: "PUT", url: "/admin/platform-profile", headers,
          payload: {
            displayName: "Unauthorized", legalName: null, cvrNumber: null, addressLine1: null,
            postalCode: null, city: null, region: null, country: null, contactName: null,
            contactEmail: null, contactPhone: null, website: null,
          },
        });
        assert.equal(updatePlatformProfile.statusCode, 403, updatePlatformProfile.body);
        assert.deepEqual(await prisma.platformProfile.findUnique({ where: { id: 1 } }), platformProfileBefore);
        assert.equal(
          await prisma.emailTemplate.count({ where: { key: "magic_link" } }),
          templateCountBeforeDeniedWrite,
        );

        const verifyMail = await app!.inject({ method: "POST", url: "/admin/mail/verify", headers });
        assert.equal(verifyMail.statusCode, 403, verifyMail.body);
        const sendTestMail = await app!.inject({ method: "POST", url: "/admin/mail/test", headers });
        assert.equal(sendTestMail.statusCode, 403, sendTestMail.body);

        const disableForeignUser = await app!.inject({
          method: "PATCH",
          url: `/admin/users/${ids.studentB}/status`,
          headers,
          payload: { status: "DISABLED" },
        });
        assert.equal(disableForeignUser.statusCode, 403, disableForeignUser.body);
        assert.equal((await prisma.user.findUnique({ where: { id: ids.studentB } }))?.status, "ACTIVE");

        const roleChangeAuditCountBefore = await prisma.auditEvent.count({
          where: {
            actorId: ids.adminA,
            action: "admin.user.role_changed",
            resource: "User",
            resourceId: ids.studentB,
          },
        });
        const promoteForeignUserToPlatformAdmin = await app!.inject({
          method: "PATCH",
          url: `/admin/users/${ids.studentB}/role`,
          headers,
          payload: { role: "PIL_ADMIN" },
        });
        assert.equal(promoteForeignUserToPlatformAdmin.statusCode, 403, promoteForeignUserToPlatformAdmin.body);
        assert.equal(
          (await prisma.user.findUnique({ where: { id: ids.studentB } }))?.role,
          "STUDENT",
          "organization admin must not change another tenant user's global role",
        );
        assert.equal(
          await prisma.auditEvent.count({
            where: {
              actorId: ids.adminA,
              action: "admin.user.role_changed",
              resource: "User",
              resourceId: ids.studentB,
            },
          }),
          roleChangeAuditCountBefore,
          "denied global role escalation must not create an audit event",
        );

        const createOrganization = await app!.inject({
          method: "POST",
          url: "/admin/organizations",
          headers,
          payload: { name: "Unauthorized platform organization", kind: "MUSIC_SCHOOL" },
        });
        assert.equal(createOrganization.statusCode, 403, createOrganization.body);
        assert.equal(
          await prisma.organization.count({ where: { name: "Unauthorized platform organization" } }),
          0,
        );
      } finally {
        await prisma.user.update({ where: { id: ids.adminA }, data: { role: "TEACHER" } });
        await prisma.membership.updateMany({
          where: { userId: ids.adminA, organizationId: ids.orgA, role: "ORGANIZATION_ADMIN" },
          data: { active: false },
        });
      }
    });
  } finally {
    if (app) await app.close();
    await cleanup();
    await prisma.$disconnect();
  }
});

test("PostgreSQL tenant isolation: writes reject foreign IDs in body and path, and files stay tenant-scoped", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }
  const { rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const storageDir = path.join(os.tmpdir(), `pil-tenant-write-${Date.now()}`);
  const storage = createLocalSourceStorage(storageDir);
  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  const userIds = [ids.teacherA, ids.studentA, ids.teacherB, ids.studentB];

  const cleanup = async () => {
    await prisma.practiceSession.deleteMany({ where: { id: ids.sessionB } });
    await prisma.audioAnalysisJob.deleteMany({ where: { audioAssetId: ids.audioB } });
    await prisma.audioAsset.deleteMany({ where: { id: ids.audioB } });
    await prisma.assignment.deleteMany({ where: { id: { in: [ids.assignmentA, ids.assignmentB, ids.assignmentForMultiOrgTeacher] } } });
    await prisma.pieceVersion.deleteMany({ where: { id: { in: [ids.versionA, ids.versionB] } } });
    await prisma.piece.deleteMany({ where: { id: { in: [ids.pieceA, ids.pieceB] } } });
    await prisma.teachingRelationship.deleteMany({ where: { id: { in: [ids.relationshipA, ids.relationshipB, ids.relationshipForMultiOrgTeacher] } } });
    await prisma.auditEvent.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: ids.teacherA, email: "tenant-teacher-a@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: ids.studentA, email: "tenant-student-a@integration.test", role: "STUDENT", status: "ACTIVE" },
        { id: ids.teacherB, email: "tenant-teacher-b@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: ids.studentB, email: "tenant-student-b@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.createMany({
      data: [
        { id: ids.relationshipA, teacherId: ids.teacherA, studentId: ids.studentA, status: "ACTIVE" },
        { id: ids.relationshipB, teacherId: ids.teacherB, studentId: ids.studentB, status: "ACTIVE" },
      ],
    });
    await prisma.piece.createMany({
      data: [
        { id: ids.pieceA, title: "Write test piece A", createdById: ids.teacherA },
        { id: ids.pieceB, title: "Write test piece B", createdById: ids.teacherB },
      ],
    });
    await prisma.pieceVersion.createMany({
      data: [
        { id: ids.versionA, pieceId: ids.pieceA, version: 1, sourceKind: "MANUAL" },
        { id: ids.versionB, pieceId: ids.pieceB, version: 1, sourceKind: "MANUAL" },
      ],
    });
    await prisma.assignment.createMany({
      data: [
        { id: ids.assignmentA, relationshipId: ids.relationshipA, pieceVersionId: ids.versionA, createdById: ids.teacherA, title: "Write test assignment A" },
        { id: ids.assignmentB, relationshipId: ids.relationshipB, pieceVersionId: ids.versionB, createdById: ids.teacherB, title: "Write test assignment B" },
      ],
    });
    const file = await storage.put(Buffer.from("tenant-b-private-audio"));
    await prisma.audioAsset.create({
      data: {
        id: ids.audioB,
        kind: "STUDENT_RECORDING",
        uploaderId: ids.studentB,
        assignmentId: ids.assignmentB,
        format: "audio/wav",
        sharingScope: "TEACHER",
        storageKey: file.key,
        checksum: file.checksum,
      },
    });
    await prisma.practiceSession.create({
      data: { id: ids.sessionB, assignmentId: ids.assignmentB, studentId: ids.studentB, reflection: "Tenant B private reflection" },
    });

    app = await buildServer({ prisma, audioStorage: storage });
    const login = async (email: string) => {
      const response = await app!.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
      assert.equal(response.statusCode, 200);
      return response.json().token as string;
    };
    const [teacherAToken, studentAToken, studentBToken] = await Promise.all([
      login("tenant-teacher-a@integration.test"),
      login("tenant-student-a@integration.test"),
      login("tenant-student-b@integration.test"),
    ]);
    const auth = (token: string) => ({ authorization: `Bearer ${token}` });

    // ID-mutation i request body: lærer A kan ikke oprette lektie i lærer B's relation.
    const foreignRelationship = await app.inject({
      method: "POST",
      url: "/assignments",
      headers: auth(teacherAToken),
      payload: { relationshipId: ids.relationshipB, pieceVersionId: ids.versionB, title: "Uautoriseret lektie" },
    });
    assert.equal(foreignRelationship.statusCode, 403);
    assert.equal(await prisma.assignment.count({ where: { title: "Uautoriseret lektie" } }), 0);

    // ID-mutation i body: elev A kan ikke starte øvesession i elev B's lektie.
    const foreignSession = await app.inject({
      method: "POST",
      url: "/practice-sessions",
      headers: auth(studentAToken),
      payload: { assignmentId: ids.assignmentB },
    });
    assert.equal(foreignSession.statusCode, 403);
    assert.equal(await prisma.practiceSession.count({ where: { assignmentId: ids.assignmentB, studentId: ids.studentA } }), 0);

    // ID-mutation i path: elev A kan ikke ændre deling på elev B's lydaktiv.
    const foreignShare = await app.inject({
      method: "PATCH",
      url: `/audio-assets/${ids.audioB}`,
      headers: auth(studentAToken),
      payload: { sharingScope: "PRIVATE" },
    });
    assert.equal(foreignShare.statusCode, 403);
    assert.equal((await prisma.audioAsset.findUniqueOrThrow({ where: { id: ids.audioB } })).sharingScope, "TEACHER");

    // Kendte fil-ID'er: kun ejeren (og den aktive lærer for B) må hente filen.
    const foreignFileStudent = await app.inject({ method: "GET", url: `/audio-assets/${ids.audioB}/file`, headers: auth(studentAToken) });
    assert.equal(foreignFileStudent.statusCode, 403);
    const foreignFileTeacher = await app.inject({ method: "GET", url: `/audio-assets/${ids.audioB}/file`, headers: auth(teacherAToken) });
    assert.equal(foreignFileTeacher.statusCode, 403);
    const ownerFile = await app.inject({ method: "GET", url: `/audio-assets/${ids.audioB}/file`, headers: auth(studentBToken) });
    assert.equal(ownerFile.statusCode, 200);
    assert.equal(Buffer.compare(ownerFile.rawPayload, Buffer.from("tenant-b-private-audio")), 0);

    // Kendte session-ID'er: lærer A's liste må aldrig indeholde elev B's sessioner.
    const teacherSessionList = await app.inject({ method: "GET", url: "/practice-sessions", headers: auth(teacherAToken) });
    assert.equal(teacherSessionList.statusCode, 200);
    assert.ok(!teacherSessionList.json().some((session: { id: string }) => session.id === ids.sessionB));

    await app.close();
    app = undefined;
  } finally {
    if (app) await app.close();
    await cleanup();
    await prisma.$disconnect();
    await rm(storageDir, { recursive: true, force: true });
  }
});

test("PostgreSQL tenant isolation: ended relationships and revoked grants remove access per request", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }
  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  const userIds = [ids.teacherA, ids.studentA];

  const cleanup = async () => {
    await prisma.practiceSession.deleteMany({ where: { id: ids.sessionA } });
    await prisma.accessGrant.deleteMany({ where: { id: ids.grantA } });
    await prisma.assignment.deleteMany({ where: { id: ids.assignmentA } });
    await prisma.pieceVersion.deleteMany({ where: { id: ids.versionA } });
    await prisma.piece.deleteMany({ where: { id: ids.pieceA } });
    await prisma.teachingRelationship.deleteMany({ where: { id: ids.relationshipA } });
    await prisma.auditEvent.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: ids.teacherA, email: "tenant-teacher-a@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: ids.studentA, email: "tenant-student-a@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: { id: ids.relationshipA, teacherId: ids.teacherA, studentId: ids.studentA, status: "ACTIVE" },
    });
    await prisma.piece.create({ data: { id: ids.pieceA, title: "Revocation piece A", createdById: ids.teacherA } });
    await prisma.pieceVersion.create({ data: { id: ids.versionA, pieceId: ids.pieceA, version: 1, sourceKind: "MANUAL" } });
    await prisma.assignment.create({
      data: { id: ids.assignmentA, relationshipId: ids.relationshipA, pieceVersionId: ids.versionA, createdById: ids.teacherA, title: "Revocation assignment A" },
    });
    await prisma.practiceSession.create({
      data: { id: ids.sessionA, assignmentId: ids.assignmentA, studentId: ids.studentA, reflection: "Session A reflection" },
    });

    app = await buildServer({ prisma });
    const login = async (email: string) => {
      const response = await app!.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
      assert.equal(response.statusCode, 200);
      return response.json().token as string;
    };
    const [teacherAToken, studentAToken] = await Promise.all([
      login("tenant-teacher-a@integration.test"),
      login("tenant-student-a@integration.test"),
    ]);
    const auth = (token: string) => ({ authorization: `Bearer ${token}` });
    const teacherSeesSession = async () => {
      const response = await app!.inject({ method: "GET", url: "/practice-sessions", headers: auth(teacherAToken) });
      assert.equal(response.statusCode, 200);
      return (response.json() as { id: string }[]).some((session) => session.id === ids.sessionA);
    };

    assert.equal(await teacherSeesSession(), true);
    const editWhileActive = await app.inject({
      method: "PATCH",
      url: `/assignments/${ids.assignmentA}`,
      headers: auth(teacherAToken),
      payload: { title: "Redigeret mens relation var aktiv" },
    });
    assert.equal(editWhileActive.statusCode, 200);

    // Adgangen ændres mellem to operationer: hvert kald evaluerer adgangen forfra.
    await prisma.teachingRelationship.update({
      where: { id: ids.relationshipA },
      data: { status: "ENDED", endsAt: new Date() },
    });
    assert.equal(await teacherSeesSession(), false);
    const editAfterEnd = await app.inject({
      method: "PATCH",
      url: `/assignments/${ids.assignmentA}`,
      headers: auth(teacherAToken),
      payload: { title: "Uautoriseret redigering efter ophør" },
    });
    assert.equal(editAfterEnd.statusCode, 409);
    assert.equal((await prisma.assignment.findUniqueOrThrow({ where: { id: ids.assignmentA } })).title, "Redigeret mens relation var aktiv");

    // Elevens godkendte historikadgang genåbner læsning, tilbagekaldelse lukker den igen.
    await prisma.accessGrant.create({
      data: { id: ids.grantA, studentId: ids.studentA, teacherId: ids.teacherA, status: "PENDING" },
    });
    const approvals = await Promise.all([
      app.inject({ method: "POST", url: `/access-grants/${ids.grantA}/approve`, headers: auth(studentAToken) }),
      app.inject({ method: "POST", url: `/access-grants/${ids.grantA}/approve`, headers: auth(studentAToken) }),
    ]);
    assert.deepEqual(approvals.map((response) => response.statusCode).sort(), [200, 409]);
    assert.equal(approvals.find((response) => response.statusCode === 200)?.json().status, "GRANTED");
    assert.equal(
      await prisma.auditEvent.count({ where: { resource: "AccessGrant", resourceId: ids.grantA, action: "history_access.granted" } }),
      1,
      "concurrent approvals must create exactly one grant audit event",
    );
    assert.equal(await teacherSeesSession(), true);

    const revocations = await Promise.all([
      app.inject({ method: "POST", url: `/access-grants/${ids.grantA}/revoke`, headers: auth(studentAToken) }),
      app.inject({ method: "POST", url: `/access-grants/${ids.grantA}/revoke`, headers: auth(studentAToken) }),
    ]);
    assert.deepEqual(revocations.map((response) => response.statusCode).sort(), [200, 409]);
    assert.equal(revocations.find((response) => response.statusCode === 200)?.json().status, "REVOKED");
    assert.equal(
      await prisma.auditEvent.count({ where: { resource: "AccessGrant", resourceId: ids.grantA, action: "history_access.revoked" } }),
      1,
      "concurrent revocations must create exactly one revoke audit event",
    );
    assert.equal(await teacherSeesSession(), false);

    await app.close();
    app = undefined;
  } finally {
    if (app) await app.close();
    await cleanup();
    await prisma.$disconnect();
  }
});


test("PostgreSQL tenant isolation: assignment creation rechecks relationship access after a concurrent end", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let releaseRead!: () => void;
  let reachedRead!: () => void;
  const readReached = new Promise<void>((resolve) => { reachedRead = resolve; });
  const readReleased = new Promise<void>((resolve) => { releaseRead = resolve; });

  const cleanup = async () => {
    await prisma.assignment.deleteMany({ where: { relationshipId: ids.raceRelationship } });
    await prisma.pieceVersion.deleteMany({ where: { id: ids.raceVersion } });
    await prisma.piece.deleteMany({ where: { id: ids.racePiece } });
    await prisma.teachingRelationship.deleteMany({ where: { id: ids.raceRelationship } });
    await prisma.auditEvent.deleteMany({ where: { actorId: ids.raceTeacher } });
    await prisma.user.deleteMany({ where: { id: { in: [ids.raceTeacher, ids.raceStudent] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: ids.raceTeacher, email: "tenant-race-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: ids.raceStudent, email: "tenant-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: {
        id: ids.raceRelationship,
        teacherId: ids.raceTeacher,
        studentId: ids.raceStudent,
        status: "ACTIVE",
      },
    });
    await prisma.piece.create({
      data: { id: ids.racePiece, title: "Concurrent authorization piece", createdById: ids.raceTeacher },
    });
    await prisma.pieceVersion.create({
      data: { id: ids.raceVersion, pieceId: ids.racePiece, version: 1, sourceKind: "MANUAL" },
    });

    // Pause the real request after its preliminary piece-version read, which
    // occurs after the initial ACTIVE relationship check but before its write
    // transaction. This gives the revocation a deterministic place in the race.
    const gatedPrisma = new Proxy(prisma, {
      get(target, property) {
        if (property === "pieceVersion") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findUnique") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: { id?: string } };
                  if (query.where?.id === ids.raceVersion) {
                    reachedRead();
                    await readReleased;
                  }
                  return result;
                };
              }
              return typeof method === "function" ? method.bind(delegateTarget) : method;
            },
          });
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    const login = await app.inject({
      method: "POST",
      url: "/auth/dev-login",
      payload: { email: "tenant-race-teacher@integration.test" },
    });
    assert.equal(login.statusCode, 200);
    const token = login.json().token as string;

    const pendingCreate = app.inject({
      method: "POST",
      url: "/assignments",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        relationshipId: ids.raceRelationship,
        pieceVersionId: ids.raceVersion,
        title: "Must not be created after relationship end",
      },
    });

    await readReached;
    await prisma.teachingRelationship.update({
      where: { id: ids.raceRelationship },
      data: { status: "ENDED", endsAt: new Date() },
    });
    releaseRead();

    const response = await pendingCreate;
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(
      await prisma.assignment.count({ where: { relationshipId: ids.raceRelationship } }),
      0,
    );
  } finally {
    releaseRead();
    if (app) await app.close();
    await cleanup();
    await prisma.$disconnect();
  }
});


test("PostgreSQL score-layer writes recheck teacher access after a concurrent relationship end", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const race = {
    teacher: "dc1c1c1c-1c1c-41c1-81c1-1c1c1c1c1c1c",
    student: "dd2d2d2d-2d2d-42d2-82d2-2d2d2d2d2d2d",
    relationship: "de3e3e3e-3e3e-43e3-83e3-3e3e3e3e3e3e",
    piece: "df4f4f4f-4f4f-44f4-84f4-4f4f4f4f4f4f",
    version: "e0505050-5050-4050-8050-505050505050",
    assignment: "e1616161-6161-4161-8161-616161616161",
  };
  const prisma = new PrismaClient();
  const appPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gateMode: "revision" | "proposal" | null = null;
  let releaseGate!: () => void;
  let reachedGate!: () => void;
  let gateReached = new Promise<void>((resolve) => { reachedGate = resolve; });
  let gateReleased = new Promise<void>((resolve) => { releaseGate = resolve; });

  const cleanup = async () => {
    await prisma.scoreLayer.deleteMany({ where: { assignmentId: race.assignment } });
    await prisma.assignment.deleteMany({ where: { id: race.assignment } });
    await prisma.musicStructure.deleteMany({ where: { pieceVersionId: race.version } });
    await prisma.pieceVersion.deleteMany({ where: { id: race.version } });
    await prisma.piece.deleteMany({ where: { id: race.piece } });
    await prisma.teachingRelationship.deleteMany({ where: { id: race.relationship } });
    await prisma.user.deleteMany({ where: { id: { in: [race.teacher, race.student] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: race.teacher, email: "score-race-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: race.student, email: "score-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: { id: race.relationship, teacherId: race.teacher, studentId: race.student, status: "ACTIVE" },
    });
    await prisma.piece.create({ data: { id: race.piece, title: "Score-layer concurrency fixture", createdById: race.teacher } });
    await prisma.pieceVersion.create({
      data: { id: race.version, pieceId: race.piece, version: 1, sourceKind: "MANUAL" },
    });
    const anchor = {
      type: "event", pieceVersionId: race.version, partId: "P1",
      measureId: "measure-1", staffId: "staff-1", voiceId: "voice-1", eventId: "event-1",
    };
    const studentContent = {
      schema: "pil.score-layer-content", version: 1,
      entries: [{
        id: "race-student-correction", type: "correction", operation: "set_pitch",
        target: anchor, pitch: { step: "C", alter: 0, octave: 4 },
      }],
    };
    await prisma.musicStructure.create({
      data: {
        pieceVersionId: race.version,
        measures: [],
        events: [{
          id: "event-1", partId: "P1", measureId: "measure-1",
          staffId: "staff-1", voiceId: "voice-1",
        }],
      },
    });
    await prisma.assignment.create({
      data: {
        id: race.assignment, relationshipId: race.relationship, pieceVersionId: race.version,
        createdById: race.teacher, title: "Score-layer concurrency assignment",
        scoreLayers: {
          create: [
            {
              kind: "TEACHER", basePieceVersionId: race.version, createdById: race.teacher,
              revisions: { create: { revision: 1, content: { schema: "pil.score-layer-content", version: 1, entries: [] }, createdById: race.teacher } },
            },
            {
              kind: "STUDENT", basePieceVersionId: race.version, createdById: race.teacher,
              currentRevision: 2,
              revisions: {
                create: [
                  { revision: 1, content: { schema: "pil.score-layer-content", version: 1, entries: [] }, createdById: race.teacher },
                  { revision: 2, content: studentContent, createdById: race.student },
                ],
              },
            },
          ],
        },
      },
    });

    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property === "scoreLayer") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findMany") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: { assignmentId?: string } };
                  if (gateMode && query.where?.assignmentId === race.assignment) {
                    const activeGate = gateMode;
                    gateMode = null;
                    reachedGate();
                    await gateReleased;
                    // Re-arm the gate promise for the next independent race.
                    gateReached = new Promise<void>((resolve) => { reachedGate = resolve; });
                    gateReleased = new Promise<void>((resolve) => { releaseGate = resolve; });
                    void activeGate;
                  }
                  return result;
                };
              }
              return typeof method === "function" ? method.bind(delegateTarget) : method;
            },
          });
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    const login = async (email: string) => {
      const response = await app!.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
      assert.equal(response.statusCode, 200, response.body);
      return response.json().token as string;
    };
    const [teacherToken, studentToken] = await Promise.all([
      login("score-race-teacher@integration.test"),
      login("score-race-student@integration.test"),
    ]);
    const auth = (token: string) => ({ authorization: `Bearer ${token}` });

    gateMode = "revision";
    const pendingRevision = app.inject({
      method: "POST", url: `/assignments/${race.assignment}/score-layers/teacher/revisions`,
      headers: auth(teacherToken),
      payload: { expectedRevision: 1, content: { schema: "pil.score-layer-content", version: 1, entries: [] } },
    });
    await gateReached;
    await app.inject({ method: "POST", url: `/relationships/${race.relationship}/end`, headers: auth(teacherToken) })
      .then((response) => assert.equal(response.statusCode, 200, response.body));
    releaseGate();
    const revisionResponse = await pendingRevision;
    assert.equal(revisionResponse.statusCode, 409, revisionResponse.body);
    assert.equal(await prisma.scoreLayerRevision.count({
      where: { layer: { assignmentId: race.assignment, kind: "TEACHER" } },
    }), 1);

    await prisma.teachingRelationship.update({
      where: { id: race.relationship }, data: { status: "ACTIVE", endsAt: null, startsAt: new Date() },
    });
    gateMode = "proposal";
    const pendingProposal = app.inject({
      method: "POST", url: `/assignments/${race.assignment}/score-layers/student/proposals`,
      headers: auth(teacherToken),
      payload: {
        expectedRevision: 2,
        proposal: {
          schema: "pil.score-layer-proposal", version: 1, targetEntryId: "race-student-correction",
          changes: [{
            id: "race-teacher-proposal", type: "correction", operation: "set_pitch",
            target: anchor, pitch: { step: "D", alter: 0, octave: 4 },
          }],
        },
      },
    });
    await gateReached;
    await app.inject({ method: "POST", url: `/relationships/${race.relationship}/end`, headers: auth(teacherToken) })
      .then((response) => assert.equal(response.statusCode, 200, response.body));
    releaseGate();
    const proposalResponse = await pendingProposal;
    assert.equal(proposalResponse.statusCode, 409, proposalResponse.body);
    assert.equal(await prisma.scoreLayerProposal.count({
      where: { layer: { assignmentId: race.assignment } },
    }), 0);

    // Ending the teacher relationship must not revoke the student's own layer.
    const studentWrite = await app.inject({
      method: "POST", url: `/assignments/${race.assignment}/score-layers/student/revisions`,
      headers: auth(studentToken),
      payload: { expectedRevision: 2, content: studentContent },
    });
    assert.equal(studentWrite.statusCode, 201, studentWrite.body);
    assert.equal(studentWrite.json().revision, 3);
  } finally {
    releaseGate();
    if (app) await app.close();
    await cleanup();
    await appPrisma.$disconnect();
    await prisma.$disconnect();
  }
});

test("PostgreSQL AI decisions recheck teacher access after a concurrent relationship end", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const race = {
    teacher: "e2727272-7272-4272-8272-727272727272",
    student: "e3838383-8383-4383-8383-838383838383",
    relationship: "e4949494-9494-4494-8494-949494949494",
    piece: "e5a5a5a5-a5a5-45a5-85a5-a5a5a5a5a5a5",
    version: "e6b6b6b6-b6b6-46b6-86b6-b6b6b6b6b6b6",
    assignment: "e7c7c7c7-c7c7-47c7-87c7-c7c7c7c7c7c7",
    audio: "e8d8d8d8-d8d8-48d8-88d8-d8d8d8d8d8d8",
    job: "e9e9e9e9-e9e9-49e9-89e9-e9e9e9e9e9e9",
    interpretation: "eafafafa-fafa-4afa-8afa-fafafafafafa",
  };
  const prisma = new PrismaClient();
  const appPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gateDecisionRead = false;
  let releaseGate!: () => void;
  let reachedGate!: () => void;
  const gateReached = new Promise<void>((resolve) => { reachedGate = resolve; });
  const gateReleased = new Promise<void>((resolve) => { releaseGate = resolve; });

  const cleanup = async () => {
    await prisma.audioAnalysisJob.deleteMany({ where: { id: race.job } });
    await prisma.audioAsset.deleteMany({ where: { id: race.audio } });
    await prisma.assignment.deleteMany({ where: { id: race.assignment } });
    await prisma.pieceVersion.deleteMany({ where: { id: race.version } });
    await prisma.piece.deleteMany({ where: { id: race.piece } });
    await prisma.teachingRelationship.deleteMany({ where: { id: race.relationship } });
    await prisma.user.deleteMany({ where: { id: { in: [race.teacher, race.student] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: race.teacher, email: "ai-decision-race-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: race.student, email: "ai-decision-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: { id: race.relationship, teacherId: race.teacher, studentId: race.student, status: "ACTIVE" },
    });
    await prisma.piece.create({
      data: { id: race.piece, title: "AI decision concurrency fixture", createdById: race.teacher },
    });
    await prisma.pieceVersion.create({
      data: { id: race.version, pieceId: race.piece, version: 1, sourceKind: "MANUAL" },
    });
    await prisma.assignment.create({
      data: {
        id: race.assignment, relationshipId: race.relationship, pieceVersionId: race.version,
        createdById: race.teacher, title: "AI decision concurrency assignment",
      },
    });
    await prisma.audioAsset.create({
      data: {
        id: race.audio, kind: "STUDENT_RECORDING", uploaderId: race.student,
        assignmentId: race.assignment, pieceVersionId: race.version,
        format: "audio/webm", sharingScope: "TEACHER",
      },
    });
    await prisma.audioAnalysisJob.create({
      data: { id: race.job, audioAssetId: race.audio },
    });
    await prisma.aIInterpretation.create({
      data: { id: race.interpretation, jobId: race.job, suggestion: "Hold pulsen jævnt." },
    });

    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property === "aIInterpretation") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findUnique") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: { id?: string } };
                  if (!gateDecisionRead && query.where?.id === race.interpretation) {
                    gateDecisionRead = true;
                    reachedGate();
                    await gateReleased;
                  }
                  return result;
                };
              }
              return typeof method === "function" ? method.bind(delegateTarget) : method;
            },
          });
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    const login = async (email: string) => {
      const response = await app!.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
      assert.equal(response.statusCode, 200, response.body);
      return response.json().token as string;
    };
    const teacherToken = await login("ai-decision-race-teacher@integration.test");
    const auth = { authorization: `Bearer ${teacherToken}` };

    const pendingDecision = app.inject({
      method: "POST",
      url: `/analysis-jobs/${race.job}/interpretations/${race.interpretation}/decision`,
      headers: auth,
      payload: { expectedDecisionVersion: 0, status: "ACCEPTED" },
    });
    await gateReached;
    const ended = await app.inject({
      method: "POST", url: `/relationships/${race.relationship}/end`, headers: auth,
    });
    assert.equal(ended.statusCode, 200, ended.body);
    releaseGate();

    const decisionResponse = await pendingDecision;
    assert.equal(decisionResponse.statusCode, 409, decisionResponse.body);
    const persisted = await prisma.aIInterpretation.findUnique({ where: { id: race.interpretation } });
    assert.equal(persisted?.status, "SUGGESTED");
    assert.equal(persisted?.decisionVersion, 0);
    assert.equal(await prisma.empiricalEvent.count({ where: { interpretationId: race.interpretation } }), 0);
    assert.equal(await prisma.auditEvent.count({
      where: { resource: "AIInterpretation", resourceId: race.interpretation },
    }), 0);
  } finally {
    releaseGate();
    if (app) await app.close();
    await cleanup();
    await appPrisma.$disconnect();
    await prisma.$disconnect();
  }
});


test("PostgreSQL messages recheck relationship access after a concurrent relationship end", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const race = {
    teacher: "f1010101-0101-4101-8101-010101010101",
    student: "f2020202-0202-4202-8202-020202020202",
    relationship: "f3030303-0303-4303-8303-030303030303",
    thread: "f4040404-0404-4404-8404-040404040404",
  };
  const prisma = new PrismaClient();
  const appPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gateReachedResolve!: () => void;
  let gateReleasedResolve!: () => void;
  let gateTriggered = false;
  const gateReached = new Promise<void>((resolve) => { gateReachedResolve = resolve; });
  const gateReleased = new Promise<void>((resolve) => { gateReleasedResolve = resolve; });

  const cleanup = async () => {
    await prisma.message.deleteMany({ where: { threadId: race.thread } });
    await prisma.messageThread.deleteMany({ where: { id: race.thread } });
    await prisma.teachingRelationship.deleteMany({ where: { id: race.relationship } });
    await prisma.auditEvent.deleteMany({ where: { actorId: race.teacher } });
    await prisma.user.deleteMany({ where: { id: { in: [race.teacher, race.student] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: race.teacher, email: "message-race-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: race.student, email: "message-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: { id: race.relationship, teacherId: race.teacher, studentId: race.student, status: "ACTIVE" },
    });
    await prisma.messageThread.create({
      data: { id: race.thread, teacherId: race.teacher, studentId: race.student },
    });

    // Pause after the preliminary ACTIVE relationship read and before the
    // transaction obtains its row lock, then end the relationship independently.
    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property === "teachingRelationship") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findFirst") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: { status?: string; OR?: unknown[] } };
                  if (!gateTriggered && query.where?.status === "ACTIVE" && Array.isArray(query.where.OR)) {
                    gateTriggered = true;
                    gateReachedResolve();
                    await gateReleased;
                  }
                  return result;
                };
              }
              return typeof method === "function" ? method.bind(delegateTarget) : method;
            },
          });
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    const login = await app.inject({
      method: "POST",
      url: "/auth/dev-login",
      payload: { email: "message-race-teacher@integration.test" },
    });
    assert.equal(login.statusCode, 200, login.body);
    const token = login.json().token as string;
    const auth = { authorization: `Bearer ${token}` };

    const pendingMessage = app.inject({
      method: "POST",
      url: `/messages/threads/${race.thread}/messages`,
      headers: auth,
      payload: { body: "This must not be sent after the relationship ends." },
    });

    await gateReached;
    const ended = await app.inject({
      method: "POST",
      url: `/relationships/${race.relationship}/end`,
      headers: auth,
    });
    assert.equal(ended.statusCode, 200, ended.body);
    gateReleasedResolve();

    const response = await pendingMessage;
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(await prisma.message.count({ where: { threadId: race.thread } }), 0);
    assert.equal(await prisma.auditEvent.count({
      where: { actorId: race.teacher, action: "message.created", resourceId: race.thread },
    }), 0);
  } finally {
    gateReleasedResolve();
    if (app) await app.close();
    await cleanup();
    await appPrisma.$disconnect();
    await prisma.$disconnect();
  }
});


test("PostgreSQL lesson scheduling and journal writes recheck relationship access after a concurrent relationship end", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const race = {
    createTeacher: "e1010101-0101-4101-8101-010101010101",
    createStudent: "e2020202-0202-4202-8202-020202020202",
    createRelationship: "e3030303-0303-4303-8303-030303030303",
    updateTeacher: "e4040404-0404-4404-8404-040404040404",
    updateStudent: "e5050505-0505-4505-8505-050505050505",
    updateRelationship: "e6060606-0606-4606-8606-060606060606",
    updateLesson: "e7070707-0707-4707-8707-070707070707",
    journalTeacher: "e8080808-0808-4808-8808-080808080808",
    journalStudent: "e9090909-0909-4909-8909-090909090909",
    journalRelationship: "ea0a0a0a-0a0a-40a0-80a0-0a0a0a0a0a0a",
    journalLesson: "eb0b0b0b-0b0b-40b0-80b0-0b0b0b0b0b0b",
  };
  const teacherIds = [race.createTeacher, race.updateTeacher, race.journalTeacher];
  const studentIds = [race.createStudent, race.updateStudent, race.journalStudent];
  const relationshipIds = [race.createRelationship, race.updateRelationship, race.journalRelationship];
  const prisma = new PrismaClient();
  const appPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;

  type Gate = {
    matches: (where: Record<string, unknown>) => boolean;
    reached: Promise<void>;
    release: () => void;
    released: Promise<void>;
    trigger: () => void;
    triggered: boolean;
  };
  let activeGate: Gate | null = null;
  let releaseActiveGate = () => {};
  const armGate = (matches: Gate["matches"]) => {
    let reachedResolve!: () => void;
    let releasedResolve!: () => void;
    const gate: Gate = {
      matches,
      reached: new Promise<void>((resolve) => { reachedResolve = resolve; }),
      released: new Promise<void>((resolve) => { releasedResolve = resolve; }),
      release: () => releasedResolve(),
      trigger: () => reachedResolve(),
      triggered: false,
    };
    activeGate = gate;
    releaseActiveGate = gate.release;
    return gate;
  };

  const cleanup = async () => {
    await prisma.teacherLessonRecord.deleteMany({ where: { relationshipId: { in: relationshipIds } } });
    await prisma.scheduledLesson.deleteMany({ where: { relationshipId: { in: relationshipIds } } });
    await prisma.teachingRelationship.deleteMany({ where: { id: { in: relationshipIds } } });
    await prisma.auditEvent.deleteMany({ where: { actorId: { in: teacherIds } } });
    await prisma.user.deleteMany({ where: { id: { in: [...teacherIds, ...studentIds] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: race.createTeacher, email: "lesson-create-race-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: race.createStudent, email: "lesson-create-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
        { id: race.updateTeacher, email: "lesson-update-race-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: race.updateStudent, email: "lesson-update-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
        { id: race.journalTeacher, email: "lesson-journal-race-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: race.journalStudent, email: "lesson-journal-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.createMany({
      data: [
        { id: race.createRelationship, teacherId: race.createTeacher, studentId: race.createStudent, status: "ACTIVE" },
        { id: race.updateRelationship, teacherId: race.updateTeacher, studentId: race.updateStudent, status: "ACTIVE" },
        { id: race.journalRelationship, teacherId: race.journalTeacher, studentId: race.journalStudent, status: "ACTIVE" },
      ],
    });
    await prisma.scheduledLesson.create({
      data: {
        id: race.updateLesson,
        relationshipId: race.updateRelationship,
        startsAt: new Date("2026-12-29T10:00:00.000Z"),
        endsAt: new Date("2026-12-29T11:00:00.000Z"),
        timeZone: "Europe/Copenhagen",
        title: "Original scheduled lesson",
        status: "SCHEDULED",
      },
    });
    await prisma.scheduledLesson.create({
      data: {
        id: race.journalLesson,
        relationshipId: race.journalRelationship,
        startsAt: new Date("2026-12-29T10:00:00.000Z"),
        endsAt: new Date("2026-12-29T11:00:00.000Z"),
        timeZone: "Europe/Copenhagen",
        title: "Completed lesson for journal",
        status: "COMPLETED",
      },
    });

    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property === "teachingRelationship") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findFirst") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: Record<string, unknown> };
                  const gate = activeGate;
                  if (gate && !gate.triggered && gate.matches(query.where ?? {})) {
                    gate.triggered = true;
                    gate.trigger();
                    await gate.released;
                    if (activeGate === gate) activeGate = null;
                  }
                  return result;
                };
              }
              return typeof method === "function" ? method.bind(delegateTarget) : method;
            },
          });
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    const login = async (email: string) => {
      const response = await app!.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
      assert.equal(response.statusCode, 200, response.body);
      return response.json().token as string;
    };
    const [createToken, updateToken, journalToken] = await Promise.all([
      login("lesson-create-race-teacher@integration.test"),
      login("lesson-update-race-teacher@integration.test"),
      login("lesson-journal-race-teacher@integration.test"),
    ]);

    const runRace = async (
      gate: Gate,
      teacherToken: string,
      relationshipId: string,
      pendingRequest: Promise<{ statusCode: number; body: string }>,
    ) => {
      await gate.reached;
      const ended = await app!.inject({
        method: "POST",
        url: `/relationships/${relationshipId}/end`,
        headers: { authorization: `Bearer ${teacherToken}` },
      });
      assert.equal(ended.statusCode, 200, ended.body);
      gate.release();
      const response = await pendingRequest;
      assert.equal(response.statusCode, 409, response.body);
      return response;
    };

    const createGate = armGate((where) =>
      where.id === race.createRelationship && where.status === "ACTIVE",
    );
    const pendingCreate = app.inject({
      method: "POST",
      url: "/lessons",
      headers: { authorization: `Bearer ${createToken}` },
      payload: {
        relationshipId: race.createRelationship,
        startsAt: "2030-02-01T10:00:00.000Z",
        endsAt: "2030-02-01T11:00:00.000Z",
        timeZone: "Europe/Copenhagen",
        title: "Must not be scheduled after relationship end",
      },
    });
    await runRace(createGate, createToken, race.createRelationship, pendingCreate);
    assert.equal(await prisma.scheduledLesson.count({ where: { relationshipId: race.createRelationship } }), 0);
    assert.equal(await prisma.auditEvent.count({
      where: { actorId: race.createTeacher, action: "scheduled_lesson.created" },
    }), 0);

    const updateGate = armGate((where) =>
      where.id === race.updateRelationship && where.status === "ACTIVE",
    );
    const pendingUpdate = app.inject({
      method: "PATCH",
      url: `/lessons/${race.updateLesson}`,
      headers: { authorization: `Bearer ${updateToken}` },
      payload: { title: "Must not be changed after relationship end" },
    });
    await runRace(updateGate, updateToken, race.updateRelationship, pendingUpdate);
    const unchangedLesson = await prisma.scheduledLesson.findUnique({ where: { id: race.updateLesson } });
    assert.equal(unchangedLesson?.status, "SCHEDULED");
    assert.equal(unchangedLesson?.title, "Original scheduled lesson");
    assert.equal(await prisma.auditEvent.count({
      where: { actorId: race.updateTeacher, resource: "ScheduledLesson", resourceId: race.updateLesson },
    }), 0);

    const journalGate = armGate((where) =>
      where.teacherId === race.journalTeacher &&
      where.studentId === race.journalStudent &&
      where.status === "ACTIVE",
    );
    const pendingJournal = app.inject({
      method: "POST",
      url: `/teacher/students/${race.journalStudent}/journal`,
      headers: { authorization: `Bearer ${journalToken}` },
      payload: {
        scheduledLessonId: race.journalLesson,
        summary: "Must not be journaled after relationship end.",
      },
    });
    await runRace(journalGate, journalToken, race.journalRelationship, pendingJournal);
    assert.equal(await prisma.teacherLessonRecord.count({ where: { scheduledLessonId: race.journalLesson } }), 0);
    assert.equal(await prisma.auditEvent.count({
      where: { actorId: race.journalTeacher, action: "teacher_lesson_record.created" },
    }), 0);
  } finally {
    releaseActiveGate();
    activeGate = null;
    if (app) await app.close();
    await cleanup();
    await appPrisma.$disconnect();
    await prisma.$disconnect();
  }
});



test("PostgreSQL teacher feedback creation and publishing recheck relationship access after a concurrent end", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const race = {
    teacher: "f5151515-1515-4515-8515-151515151515",
    student: "f6262626-2626-4626-8626-262626262626",
    relationship: "f7373737-3737-4737-8737-373737373737",
    piece: "f8484848-4848-4848-8484-484848484848",
    version: "f9595959-5959-4959-8959-595959595959",
    assignment: "fa6a6a6a-6a6a-4a6a-8a6a-6a6a6a6a6a6a",
    feedback: "fb7b7b7b-7b7b-4b7b-8b7b-7b7b7b7b7b7b",
  };
  const prisma = new PrismaClient();
  const appPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  type Gate = { target: "assignment" | "feedback"; id: string; reached: Promise<void>; release: () => void; released: Promise<void>; trigger: () => void; triggered: boolean };
  let activeGate: Gate | null = null;
  let releaseActiveGate = () => {};
  const armGate = (target: Gate["target"], id: string): Gate => {
    let reachedResolve!: () => void;
    let releasedResolve!: () => void;
    const gate: Gate = {
      target,
      id,
      reached: new Promise<void>((resolve) => { reachedResolve = resolve; }),
      released: new Promise<void>((resolve) => { releasedResolve = resolve; }),
      release: () => releasedResolve(),
      trigger: () => reachedResolve(),
      triggered: false,
    };
    activeGate = gate;
    releaseActiveGate = gate.release;
    return gate;
  };
  const cleanup = async () => {
    await prisma.feedback.deleteMany({ where: { id: race.feedback } });
    await prisma.assignment.deleteMany({ where: { id: race.assignment } });
    await prisma.pieceVersion.deleteMany({ where: { id: race.version } });
    await prisma.piece.deleteMany({ where: { id: race.piece } });
    await prisma.teachingRelationship.deleteMany({ where: { id: race.relationship } });
    await prisma.auditEvent.deleteMany({ where: { actorId: race.teacher } });
    await prisma.user.deleteMany({ where: { id: { in: [race.teacher, race.student] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: race.teacher, email: "feedback-race-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: race.student, email: "feedback-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: { id: race.relationship, teacherId: race.teacher, studentId: race.student, status: "ACTIVE" },
    });
    await prisma.piece.create({
      data: { id: race.piece, title: "Feedback race piece", createdById: race.teacher },
    });
    await prisma.pieceVersion.create({
      data: { id: race.version, pieceId: race.piece, version: 1, sourceKind: "MANUAL" },
    });
    await prisma.assignment.create({
      data: {
        id: race.assignment,
        relationshipId: race.relationship,
        pieceVersionId: race.version,
        createdById: race.teacher,
        title: "Feedback race assignment",
      },
    });
    await prisma.feedback.create({
      data: {
        id: race.feedback,
        studentId: race.student,
        assignmentId: race.assignment,
        createdById: race.teacher,
        content: "Draft feedback",
        status: "DRAFT",
      },
    });

    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property === "assignment" || property === "feedback") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findUnique") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: { id?: string } };
                  const gate = activeGate;
                  const targetName = property === "assignment" ? "assignment" : "feedback";
                  if (gate && !gate.triggered && gate.target === targetName && query.where?.id === gate.id) {
                    gate.triggered = true;
                    gate.trigger();
                    await gate.released;
                    if (activeGate === gate) activeGate = null;
                  }
                  return result;
                };
              }
              return typeof method === "function" ? method.bind(delegateTarget) : method;
            },
          });
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    const login = await app.inject({
      method: "POST",
      url: "/auth/dev-login",
      payload: { email: "feedback-race-teacher@integration.test" },
    });
    assert.equal(login.statusCode, 200, login.body);
    const auth = { authorization: `Bearer ${login.json().token as string}` };

    const createGate = armGate("assignment", race.assignment);
    const pendingCreate = app.inject({
      method: "POST",
      url: `/assignments/${race.assignment}/feedback`,
      headers: auth,
      payload: { content: "Must not be created after relationship end", status: "SHARED" },
    });
    await createGate.reached;
    const endedBeforeCreate = await app.inject({
      method: "POST", url: `/relationships/${race.relationship}/end`, headers: auth,
    });
    assert.equal(endedBeforeCreate.statusCode, 200, endedBeforeCreate.body);
    createGate.release();
    const createResponse = await pendingCreate;
    assert.equal(createResponse.statusCode, 409, createResponse.body);
    assert.equal(await prisma.feedback.count({
      where: { assignmentId: race.assignment, content: "Must not be created after relationship end" },
    }), 0);
    assert.equal(await prisma.auditEvent.count({
      where: { actorId: race.teacher, action: "teacher_feedback.created" },
    }), 0);

    await prisma.teachingRelationship.update({
      where: { id: race.relationship }, data: { status: "ACTIVE", endsAt: null, startsAt: new Date() },
    });
    const updateGate = armGate("feedback", race.feedback);
    const pendingPublish = app.inject({
      method: "PATCH",
      url: `/feedback/${race.feedback}`,
      headers: auth,
      payload: { status: "SHARED" },
    });
    await updateGate.reached;
    const endedBeforePublish = await app.inject({
      method: "POST", url: `/relationships/${race.relationship}/end`, headers: auth,
    });
    assert.equal(endedBeforePublish.statusCode, 200, endedBeforePublish.body);
    updateGate.release();
    const publishResponse = await pendingPublish;
    assert.equal(publishResponse.statusCode, 409, publishResponse.body);
    assert.equal((await prisma.feedback.findUnique({ where: { id: race.feedback } }))?.status, "DRAFT");
    assert.equal(await prisma.auditEvent.count({
      where: { actorId: race.teacher, action: "teacher_feedback.published", resourceId: race.feedback },
    }), 0);
  } finally {
    releaseActiveGate();
    activeGate = null;
    if (app) await app.close();
    await cleanup();
    await appPrisma.$disconnect();
    await prisma.$disconnect();
  }
});



test("PostgreSQL assignment edits and deletion recheck relationship access after a concurrent end", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const race = {
    teacher: "fc111111-1111-4111-8111-111111111111",
    patchStudent: "fc222222-2222-4222-8222-222222222222",
    deleteStudent: "fc333333-3333-4333-8333-333333333333",
    patchRelationship: "fc444444-4444-4444-8444-444444444444",
    deleteRelationship: "fc555555-5555-4555-8555-555555555555",
    piece: "fc666666-6666-4666-8666-666666666666",
    version: "fc777777-7777-4777-8777-777777777777",
    patchAssignment: "fc888888-8888-4888-8888-888888888888",
    deleteAssignment: "fc999999-9999-4999-8999-999999999999",
  };
  const prisma = new PrismaClient();
  const appPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  type Gate = { id: string; reached: Promise<void>; released: Promise<void>; release: () => void; trigger: () => void; triggered: boolean };
  let activeGate: Gate | null = null;
  let releaseActiveGate = () => {};
  const armGate = (id: string): Gate => {
    let reachedResolve!: () => void;
    let releasedResolve!: () => void;
    const gate: Gate = {
      id,
      reached: new Promise<void>((resolve) => { reachedResolve = resolve; }),
      released: new Promise<void>((resolve) => { releasedResolve = resolve; }),
      release: () => releasedResolve(),
      trigger: () => reachedResolve(),
      triggered: false,
    };
    activeGate = gate;
    releaseActiveGate = gate.release;
    return gate;
  };
  const cleanup = async () => {
    await prisma.assignment.deleteMany({ where: { id: { in: [race.patchAssignment, race.deleteAssignment] } } });
    await prisma.pieceVersion.deleteMany({ where: { id: race.version } });
    await prisma.piece.deleteMany({ where: { id: race.piece } });
    await prisma.teachingRelationship.deleteMany({ where: { id: { in: [race.patchRelationship, race.deleteRelationship] } } });
    await prisma.auditEvent.deleteMany({ where: { actorId: race.teacher } });
    await prisma.user.deleteMany({ where: { id: { in: [race.teacher, race.patchStudent, race.deleteStudent] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: race.teacher, email: "assignment-mutation-teacher@integration.test", role: "TEACHER", status: "ACTIVE" },
        { id: race.patchStudent, email: "assignment-patch-student@integration.test", role: "STUDENT", status: "ACTIVE" },
        { id: race.deleteStudent, email: "assignment-delete-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.createMany({
      data: [
        { id: race.patchRelationship, teacherId: race.teacher, studentId: race.patchStudent, status: "ACTIVE" },
        { id: race.deleteRelationship, teacherId: race.teacher, studentId: race.deleteStudent, status: "ACTIVE" },
      ],
    });
    await prisma.piece.create({
      data: { id: race.piece, title: "Assignment mutation race piece", createdById: race.teacher },
    });
    await prisma.pieceVersion.create({
      data: { id: race.version, pieceId: race.piece, version: 1, sourceKind: "MANUAL" },
    });
    await prisma.assignment.createMany({
      data: [
        { id: race.patchAssignment, relationshipId: race.patchRelationship, pieceVersionId: race.version, createdById: race.teacher, title: "Original patch title" },
        { id: race.deleteAssignment, relationshipId: race.deleteRelationship, pieceVersionId: race.version, createdById: race.teacher, title: "Assignment to preserve" },
      ],
    });

    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property === "assignment") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findUnique") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: { id?: string } };
                  const gate = activeGate;
                  if (gate && !gate.triggered && query.where?.id === gate.id) {
                    gate.triggered = true;
                    gate.trigger();
                    await gate.released;
                    if (activeGate === gate) activeGate = null;
                  }
                  return result;
                };
              }
              return typeof method === "function" ? method.bind(delegateTarget) : method;
            },
          });
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    const login = await app.inject({
      method: "POST",
      url: "/auth/dev-login",
      payload: { email: "assignment-mutation-teacher@integration.test" },
    });
    assert.equal(login.statusCode, 200, login.body);
    const auth = { authorization: `Bearer ${login.json().token as string}` };

    const patchGate = armGate(race.patchAssignment);
    const pendingPatch = app.inject({
      method: "PATCH",
      url: `/assignments/${race.patchAssignment}`,
      headers: auth,
      payload: { title: "Must not change after relationship end" },
    });
    await patchGate.reached;
    const endedBeforePatch = await app.inject({
      method: "POST", url: `/relationships/${race.patchRelationship}/end`, headers: auth,
    });
    assert.equal(endedBeforePatch.statusCode, 200, endedBeforePatch.body);
    patchGate.release();
    const patchResponse = await pendingPatch;
    assert.equal(patchResponse.statusCode, 409, patchResponse.body);
    assert.equal((await prisma.assignment.findUnique({ where: { id: race.patchAssignment } }))?.title, "Original patch title");
    assert.equal(await prisma.auditEvent.count({ where: { actorId: race.teacher, action: "assignment.updated" } }), 0);

    const deleteGate = armGate(race.deleteAssignment);
    const pendingDelete = app.inject({
      method: "DELETE",
      url: `/assignments/${race.deleteAssignment}`,
      headers: auth,
    });
    await deleteGate.reached;
    const endedBeforeDelete = await app.inject({
      method: "POST", url: `/relationships/${race.deleteRelationship}/end`, headers: auth,
    });
    assert.equal(endedBeforeDelete.statusCode, 200, endedBeforeDelete.body);
    deleteGate.release();
    const deleteResponse = await pendingDelete;
    assert.equal(deleteResponse.statusCode, 409, deleteResponse.body);
    assert.ok(await prisma.assignment.findUnique({ where: { id: race.deleteAssignment } }));
    assert.equal(await prisma.auditEvent.count({ where: { actorId: race.teacher, action: "assignment.deleted" } }), 0);
  } finally {
    releaseActiveGate();
    activeGate = null;
    if (app) await app.close();
    await cleanup();
    await appPrisma.$disconnect();
    await prisma.$disconnect();
  }
});



test("PostgreSQL account deletion revokes teacher access before a pending assignment mutation commits", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const race = {
    teacher: "fd101010-1010-4010-8010-101010101010",
    student: "fd202020-2020-4020-8020-202020202020",
    relationship: "fd303030-3030-4030-8030-303030303030",
    piece: "fd404040-4040-4040-8040-404040404040",
    version: "fd505050-5050-4050-8050-505050505050",
    assignment: "fd606060-6060-4060-8060-606060606060",
  };
  const teacherEmail = "account-delete-assignment-race-teacher@integration.test";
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

  const cleanup = async () => {
    await prisma.assignment.deleteMany({ where: { id: race.assignment } });
    await prisma.pieceVersion.deleteMany({ where: { id: race.version } });
    await prisma.piece.deleteMany({ where: { id: race.piece } });
    await prisma.teachingRelationship.deleteMany({ where: { id: race.relationship } });
    await prisma.auditEvent.deleteMany({ where: { actorId: race.teacher } });
    await prisma.user.deleteMany({ where: { id: { in: [race.teacher, race.student] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: race.teacher, email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
        { id: race.student, email: "account-delete-assignment-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: { id: race.relationship, teacherId: race.teacher, studentId: race.student, status: "ACTIVE" },
    });
    await prisma.piece.create({
      data: { id: race.piece, title: "Account deletion race piece", createdById: race.teacher },
    });
    await prisma.pieceVersion.create({
      data: { id: race.version, pieceId: race.piece, version: 1, sourceKind: "MANUAL" },
    });
    await prisma.assignment.create({
      data: {
        id: race.assignment,
        relationshipId: race.relationship,
        pieceVersionId: race.version,
        createdById: race.teacher,
        title: "Original title must survive account deletion race",
      },
    });

    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property === "assignment") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findUnique") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: { id?: string } };
                  if (!triggered && query.where?.id === race.assignment) {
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
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const login = await app.inject({
      method: "POST",
      url: "/auth/dev-login",
      payload: { email: teacherEmail },
    });
    assert.equal(login.statusCode, 200, login.body);
    const auth = { authorization: `Bearer ${login.json().token as string}` };

    const pendingPatch = app.inject({
      method: "PATCH",
      url: `/assignments/${race.assignment}`,
      headers: auth,
      payload: { title: "Must not change after account deletion" },
    });

    await reached;
    const deletionLogin = await deletionApp.inject({
      method: "POST",
      url: "/auth/dev-login",
      payload: { email: teacherEmail },
    });
    assert.equal(deletionLogin.statusCode, 200, deletionLogin.body);
    const deletion = await deletionApp.inject({
      method: "DELETE",
      url: "/me",
      headers: { authorization: `Bearer ${deletionLogin.json().token as string}` },
    });
    assert.equal(deletion.statusCode, 200, deletion.body);
    releaseResolve();

    const response = await pendingPatch;
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(
      (await prisma.assignment.findUnique({ where: { id: race.assignment } }))?.title,
      "Original title must survive account deletion race",
    );
    assert.equal((await prisma.user.findUnique({ where: { id: race.teacher } }))?.status, "DELETED");
    assert.equal((await prisma.teachingRelationship.findUnique({ where: { id: race.relationship } }))?.status, "ENDED");
    assert.equal(await prisma.auditEvent.count({
      where: { actorId: race.teacher, action: "assignment.updated", resourceId: race.assignment },
    }), 0);
  } finally {
    releaseResolve();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup();
    await appPrisma.$disconnect();
    await deletionPrisma.$disconnect();
    await prisma.$disconnect();
  }
});


test("PostgreSQL account deletion prevents a pending private teacher note from being created", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const race = {
    teacher: "fe101010-1010-4010-8010-101010101010",
    student: "fe202020-2020-4020-8020-202020202020",
    relationship: "fe303030-3030-4030-8030-303030303030",
  };
  const teacherEmail = "account-delete-teacher-note-race-teacher@integration.test";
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

  const cleanup = async () => {
    await prisma.teacherNote.deleteMany({ where: { relationshipId: race.relationship } });
    await prisma.teachingRelationship.deleteMany({ where: { id: race.relationship } });
    await prisma.auditEvent.deleteMany({ where: { actorId: race.teacher } });
    await prisma.user.deleteMany({ where: { id: { in: [race.teacher, race.student] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: race.teacher, email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
        { id: race.student, email: "account-delete-teacher-note-race-student@integration.test", role: "STUDENT", status: "ACTIVE" },
      ],
    });
    await prisma.teachingRelationship.create({
      data: { id: race.relationship, teacherId: race.teacher, studentId: race.student, status: "ACTIVE" },
    });

    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property === "teachingRelationship") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findFirst") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: { teacherId?: string; studentId?: string; status?: string } };
                  if (
                    !triggered &&
                    query.where?.teacherId === race.teacher &&
                    query.where?.studentId === race.student &&
                    query.where?.status === "ACTIVE"
                  ) {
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
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const login = await app.inject({
      method: "POST",
      url: "/auth/dev-login",
      payload: { email: teacherEmail },
    });
    assert.equal(login.statusCode, 200, login.body);
    const auth = { authorization: `Bearer ${login.json().token as string}` };

    const pendingCreate = app.inject({
      method: "POST",
      url: `/teacher/students/${race.student}/notes`,
      headers: auth,
      payload: { content: "This note must not survive concurrent account deletion." },
    });

    await reached;
    const deletionLogin = await deletionApp.inject({
      method: "POST",
      url: "/auth/dev-login",
      payload: { email: teacherEmail },
    });
    assert.equal(deletionLogin.statusCode, 200, deletionLogin.body);
    const deletion = await deletionApp.inject({
      method: "DELETE",
      url: "/me",
      headers: { authorization: `Bearer ${deletionLogin.json().token as string}` },
    });
    assert.equal(deletion.statusCode, 200, deletion.body);
    releaseResolve();

    const response = await pendingCreate;
    assert.equal(response.statusCode, 409, response.body);
    assert.equal(await prisma.teacherNote.count({ where: { relationshipId: race.relationship } }), 0);
    assert.equal((await prisma.user.findUnique({ where: { id: race.teacher } }))?.status, "DELETED");
    assert.equal((await prisma.teachingRelationship.findUnique({ where: { id: race.relationship } }))?.status, "ENDED");
    assert.equal(await prisma.auditEvent.count({
      where: { actorId: race.teacher, action: "teacher_note.created" },
    }), 0);
  } finally {
    releaseResolve();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup();
    await appPrisma.$disconnect();
    await deletionPrisma.$disconnect();
    await prisma.$disconnect();
  }
});


test("PostgreSQL account deletion wins over pending private teacher note update and deletion", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const race = {
    teacher: "ff101010-1010-4010-8010-101010101010",
    student: "ff202020-2020-4020-8020-202020202020",
    relationship: "ff303030-3030-4030-8030-303030303030",
    updateNote: "ff404040-4040-4040-8040-404040404040",
    deleteNote: "ff505050-5050-4050-8050-505050505050",
  };
  const teacherEmail = "account-delete-teacher-note-mutation-race@integration.test";
  const prisma = new PrismaClient();
  const appPrisma = new PrismaClient();
  const deletionPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let deletionApp: Awaited<ReturnType<typeof buildServer>> | undefined;
  let reachedCount = 0;
  let reachedResolve!: () => void;
  let releaseResolve!: () => void;
  const reached = new Promise<void>((resolve) => { reachedResolve = resolve; });
  const released = new Promise<void>((resolve) => { releaseResolve = resolve; });
  const gatedIds = new Set([race.updateNote, race.deleteNote]);

  const cleanup = async () => {
    await prisma.teacherNote.deleteMany({ where: { id: { in: [race.updateNote, race.deleteNote] } } });
    await prisma.teachingRelationship.deleteMany({ where: { id: race.relationship } });
    await prisma.auditEvent.deleteMany({ where: { actorId: race.teacher } });
    await prisma.user.deleteMany({ where: { id: { in: [race.teacher, race.student] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({ data: [
      { id: race.teacher, email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
      { id: race.student, email: "account-delete-teacher-note-mutation-student@integration.test", role: "STUDENT", status: "ACTIVE" },
    ] });
    await prisma.teachingRelationship.create({
      data: { id: race.relationship, teacherId: race.teacher, studentId: race.student, status: "ACTIVE" },
    });
    await prisma.teacherNote.createMany({ data: [
      { id: race.updateNote, relationshipId: race.relationship, content: "Original update note" },
      { id: race.deleteNote, relationshipId: race.relationship, content: "Original delete note" },
    ] });

    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property === "teacherNote") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findUnique") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: { id?: string } };
                  if (query.where?.id && gatedIds.delete(query.where.id)) {
                    reachedCount += 1;
                    if (reachedCount === 2) reachedResolve();
                    await released;
                  }
                  return result;
                };
              }
              return typeof method === "function" ? method.bind(delegateTarget) : method;
            },
          });
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const login = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: teacherEmail } });
    assert.equal(login.statusCode, 200, login.body);
    const auth = { authorization: `Bearer ${login.json().token as string}` };

    const pendingUpdate = app.inject({
      method: "PATCH", url: `/teacher/notes/${race.updateNote}`, headers: auth,
      payload: { content: "Must not update after account deletion." },
    });
    const pendingDelete = app.inject({
      method: "DELETE", url: `/teacher/notes/${race.deleteNote}`, headers: auth,
    });

    await reached;
    const deletionLogin = await deletionApp.inject({ method: "POST", url: "/auth/dev-login", payload: { email: teacherEmail } });
    assert.equal(deletionLogin.statusCode, 200, deletionLogin.body);
    const deletion = await deletionApp.inject({
      method: "DELETE", url: "/me",
      headers: { authorization: `Bearer ${deletionLogin.json().token as string}` },
    });
    assert.equal(deletion.statusCode, 200, deletion.body);
    releaseResolve();

    const [updateResponse, deleteResponse] = await Promise.all([pendingUpdate, pendingDelete]);
    assert.equal(updateResponse.statusCode, 404, updateResponse.body);
    assert.equal(deleteResponse.statusCode, 404, deleteResponse.body);
    assert.equal(await prisma.teacherNote.count({ where: { id: { in: [race.updateNote, race.deleteNote] } } }), 0);
    assert.equal((await prisma.user.findUnique({ where: { id: race.teacher } }))?.status, "DELETED");
    assert.equal((await prisma.teachingRelationship.findUnique({ where: { id: race.relationship } }))?.status, "ENDED");
    assert.equal(await prisma.auditEvent.count({
      where: { actorId: race.teacher, action: { in: ["teacher_note.updated", "teacher_note.deleted"] } },
    }), 0);
  } finally {
    releaseResolve();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup();
    await appPrisma.$disconnect();
    await deletionPrisma.$disconnect();
    await prisma.$disconnect();
  }
});


test("PostgreSQL account deletion wins over pending student score-layer proposal decisions", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const race = {
    teacher: "fa101010-1010-4010-8010-101010101010",
    student: "fa202020-2020-4020-8020-202020202020",
    relationship: "fa303030-3030-4030-8030-303030303030",
    piece: "fa404040-4040-4040-8040-404040404040",
    version: "fa505050-5050-4050-8050-505050505050",
    assignment: "fa606060-6060-4060-8060-606060606060",
  };
  const teacherEmail = "account-delete-score-proposal-teacher@integration.test";
  const studentEmail = "account-delete-score-proposal-student@integration.test";
  const prisma = new PrismaClient();
  const appPrisma = new PrismaClient();
  const deletionPrisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let deletionApp: Awaited<ReturnType<typeof buildServer>> | undefined;
  let reachedCount = 0;
  let reachedResolve!: () => void;
  let releaseResolve!: () => void;
  const reached = new Promise<void>((resolve) => { reachedResolve = resolve; });
  const released = new Promise<void>((resolve) => { releaseResolve = resolve; });

  const cleanup = async () => {
    await prisma.scoreLayer.deleteMany({ where: { assignmentId: race.assignment } });
    await prisma.assignment.deleteMany({ where: { id: race.assignment } });
    await prisma.musicStructure.deleteMany({ where: { pieceVersionId: race.version } });
    await prisma.pieceVersion.deleteMany({ where: { id: race.version } });
    await prisma.piece.deleteMany({ where: { id: race.piece } });
    await prisma.teachingRelationship.deleteMany({ where: { id: race.relationship } });
    await prisma.user.deleteMany({ where: { id: { in: [race.teacher, race.student] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({ data: [
      { id: race.teacher, email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
      { id: race.student, email: studentEmail, role: "STUDENT", status: "ACTIVE" },
    ] });
    await prisma.teachingRelationship.create({
      data: { id: race.relationship, teacherId: race.teacher, studentId: race.student, status: "ACTIVE" },
    });
    await prisma.piece.create({ data: { id: race.piece, title: "Account deletion score proposal race", createdById: race.teacher } });
    await prisma.pieceVersion.create({
      data: { id: race.version, pieceId: race.piece, version: 1, sourceKind: "MANUAL" },
    });
    const anchor = {
      type: "event", pieceVersionId: race.version, partId: "P1",
      measureId: "measure-1", staffId: "staff-1", voiceId: "voice-1", eventId: "event-1",
    };
    const studentContent = {
      schema: "pil.score-layer-content", version: 1,
      entries: [{
        id: "account-delete-student-correction", type: "correction", operation: "set_pitch",
        target: anchor, pitch: { step: "C", alter: 0, octave: 4 },
      }],
    };
    await prisma.musicStructure.create({
      data: {
        pieceVersionId: race.version,
        measures: [],
        events: [{
          id: "event-1", partId: "P1", measureId: "measure-1",
          staffId: "staff-1", voiceId: "voice-1",
        }],
      },
    });
    await prisma.assignment.create({
      data: {
        id: race.assignment, relationshipId: race.relationship, pieceVersionId: race.version,
        createdById: race.teacher, title: "Account deletion score proposal race",
        scoreLayers: {
          create: {
            kind: "STUDENT", basePieceVersionId: race.version, createdById: race.teacher,
            revisions: {
              create: {
                revision: 1, content: studentContent, createdById: race.student,
              },
            },
          },
        },
      },
    });
    const layer = await prisma.scoreLayer.findUnique({
      where: { assignmentId_kind: { assignmentId: race.assignment, kind: "STUDENT" } },
      include: { revisions: true },
    });
    assert.ok(layer);
    const targetRevision = layer.revisions.find((revision) => revision.revision === 1);
    assert.ok(targetRevision);
    const proposalChanges = (pitch: "D" | "E") => ({
      schema: "pil.score-layer-proposal", version: 1,
      targetEntryId: "account-delete-student-correction",
      changes: [{
        id: `account-delete-proposal-${pitch}`, type: "correction", operation: "set_pitch",
        target: anchor, pitch: { step: pitch, alter: 0, octave: 4 },
      }],
    });
    const proposals = await prisma.scoreLayerProposal.createMany({
      data: [
        { layerId: layer.id, targetRevisionId: targetRevision.id, changes: proposalChanges("D"), createdById: race.teacher },
        { layerId: layer.id, targetRevisionId: targetRevision.id, changes: proposalChanges("E"), createdById: race.teacher },
      ],
    });
    assert.equal(proposals.count, 2);
    const pendingProposals = await prisma.scoreLayerProposal.findMany({
      where: { layerId: layer.id }, orderBy: { createdAt: "asc" },
    });
    assert.equal(pendingProposals.length, 2);
    const acceptProposal = pendingProposals[0];
    const rejectProposal = pendingProposals[1];
    assert.ok(acceptProposal);
    assert.ok(rejectProposal);

    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property === "scoreLayer") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findMany") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: { assignmentId?: string } };
                  if (query.where?.assignmentId === race.assignment) {
                    reachedCount += 1;
                    if (reachedCount === 2) reachedResolve();
                    await released;
                  }
                  return result;
                };
              }
              return typeof method === "function" ? method.bind(delegateTarget) : method;
            },
          });
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const login = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: studentEmail } });
    assert.equal(login.statusCode, 200, login.body);
    const auth = { authorization: `Bearer ${login.json().token as string}` };

    const pendingAccept = app.inject({
      method: "POST",
      url: `/assignments/${race.assignment}/score-layers/student/proposals/${acceptProposal.id}/decision`,
      headers: auth,
      payload: { decision: "accept" },
    });
    const pendingReject = app.inject({
      method: "POST",
      url: `/assignments/${race.assignment}/score-layers/student/proposals/${rejectProposal.id}/decision`,
      headers: auth,
      payload: { decision: "reject" },
    });

    await reached;
    const deletionLogin = await deletionApp.inject({ method: "POST", url: "/auth/dev-login", payload: { email: studentEmail } });
    assert.equal(deletionLogin.statusCode, 200, deletionLogin.body);
    const deletion = await deletionApp.inject({
      method: "DELETE", url: "/me",
      headers: { authorization: `Bearer ${deletionLogin.json().token as string}` },
    });
    assert.equal(deletion.statusCode, 200, deletion.body);
    releaseResolve();

    const [acceptResponse, rejectResponse] = await Promise.all([pendingAccept, pendingReject]);
    assert.equal(acceptResponse.statusCode, 404, acceptResponse.body);
    assert.equal(rejectResponse.statusCode, 404, rejectResponse.body);
    assert.equal(await prisma.scoreLayer.count({ where: { assignmentId: race.assignment, kind: "STUDENT" } }), 0);
    assert.equal(await prisma.scoreLayerProposal.count({ where: { layer: { assignmentId: race.assignment } } }), 0);
    assert.equal(await prisma.scoreLayerRevision.count({ where: { layer: { assignmentId: race.assignment } } }), 0);
    assert.equal((await prisma.user.findUnique({ where: { id: race.student } }))?.status, "DELETED");
    assert.equal((await prisma.teachingRelationship.findUnique({ where: { id: race.relationship } }))?.status, "ENDED");
  } finally {
    releaseResolve();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup();
    await appPrisma.$disconnect();
    await deletionPrisma.$disconnect();
    await prisma.$disconnect();
  }
});


test("PostgreSQL account deletion wins over a pending student score-layer revision", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const race = {
    teacher: "fb101010-1010-4010-8010-101010101010",
    student: "fb202020-2020-4020-8020-202020202020",
    relationship: "fb303030-3030-4030-8030-303030303030",
    piece: "fb404040-4040-4040-8040-404040404040",
    version: "fb505050-5050-4050-8050-505050505050",
    assignment: "fb606060-6060-4060-8060-606060606060",
  };
  const teacherEmail = "account-delete-score-revision-teacher@integration.test";
  const studentEmail = "account-delete-score-revision-student@integration.test";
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

  const cleanup = async () => {
    await prisma.scoreLayer.deleteMany({ where: { assignmentId: race.assignment } });
    await prisma.assignment.deleteMany({ where: { id: race.assignment } });
    await prisma.musicStructure.deleteMany({ where: { pieceVersionId: race.version } });
    await prisma.pieceVersion.deleteMany({ where: { id: race.version } });
    await prisma.piece.deleteMany({ where: { id: race.piece } });
    await prisma.teachingRelationship.deleteMany({ where: { id: race.relationship } });
    await prisma.user.deleteMany({ where: { id: { in: [race.teacher, race.student] } } });
  };

  try {
    await cleanup();
    await prisma.user.createMany({ data: [
      { id: race.teacher, email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
      { id: race.student, email: studentEmail, role: "STUDENT", status: "ACTIVE" },
    ] });
    await prisma.teachingRelationship.create({
      data: { id: race.relationship, teacherId: race.teacher, studentId: race.student, status: "ENDED" },
    });
    await prisma.piece.create({ data: { id: race.piece, title: "Account deletion score revision race", createdById: race.teacher } });
    await prisma.pieceVersion.create({
      data: { id: race.version, pieceId: race.piece, version: 1, sourceKind: "MANUAL" },
    });
    const anchor = {
      type: "event", pieceVersionId: race.version, partId: "P1",
      measureId: "measure-1", staffId: "staff-1", voiceId: "voice-1", eventId: "event-1",
    };
    const studentContent = {
      schema: "pil.score-layer-content", version: 1,
      entries: [{
        id: "account-delete-revision-correction", type: "correction", operation: "set_pitch",
        target: anchor, pitch: { step: "C", alter: 0, octave: 4 },
      }],
    };
    await prisma.musicStructure.create({
      data: {
        pieceVersionId: race.version,
        measures: [],
        events: [{
          id: "event-1", partId: "P1", measureId: "measure-1",
          staffId: "staff-1", voiceId: "voice-1",
        }],
      },
    });
    await prisma.assignment.create({
      data: {
        id: race.assignment, relationshipId: race.relationship, pieceVersionId: race.version,
        createdById: race.teacher, title: "Account deletion score revision race",
        scoreLayers: {
          create: {
            kind: "STUDENT", basePieceVersionId: race.version, createdById: race.teacher,
            revisions: {
              create: {
                revision: 1, content: studentContent, createdById: race.student,
              },
            },
          },
        },
      },
    });

    const gatedPrisma = new Proxy(appPrisma, {
      get(target, property) {
        if (property === "scoreLayer") {
          const delegate = Reflect.get(target, property, target) as object;
          return new Proxy(delegate, {
            get(delegateTarget, delegateProperty) {
              const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
              if (delegateProperty === "findMany") {
                return async (...args: unknown[]) => {
                  const result = await Reflect.apply(method, delegateTarget, args);
                  const query = args[0] as { where?: { assignmentId?: string } };
                  if (!triggered && query.where?.assignmentId === race.assignment) {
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
        }
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    }) as PrismaClient;

    app = await buildServer({ prisma: gatedPrisma });
    deletionApp = await buildServer({ prisma: deletionPrisma });
    const login = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: studentEmail } });
    assert.equal(login.statusCode, 200, login.body);
    const auth = { authorization: `Bearer ${login.json().token as string}` };

    const pendingRevision = app.inject({
      method: "POST",
      url: `/assignments/${race.assignment}/score-layers/student/revisions`,
      headers: auth,
      payload: {
        expectedRevision: 1,
        content: {
          schema: "pil.score-layer-content", version: 1,
          entries: [{
            id: "account-delete-revision-correction", type: "correction", operation: "set_pitch",
            target: anchor, pitch: { step: "D", alter: 0, octave: 4 },
          }],
        },
      },
    });

    await reached;
    const deletionLogin = await deletionApp.inject({ method: "POST", url: "/auth/dev-login", payload: { email: studentEmail } });
    assert.equal(deletionLogin.statusCode, 200, deletionLogin.body);
    const deletion = await deletionApp.inject({
      method: "DELETE", url: "/me",
      headers: { authorization: `Bearer ${deletionLogin.json().token as string}` },
    });
    assert.equal(deletion.statusCode, 200, deletion.body);
    releaseResolve();

    const response = await pendingRevision;
    assert.equal(response.statusCode, 404, response.body);
    assert.equal(await prisma.scoreLayer.count({ where: { assignmentId: race.assignment, kind: "STUDENT" } }), 0);
    assert.equal(await prisma.scoreLayerRevision.count({ where: { layer: { assignmentId: race.assignment } } }), 0);
    assert.equal((await prisma.user.findUnique({ where: { id: race.student } }))?.status, "DELETED");
    assert.equal((await prisma.teachingRelationship.findUnique({ where: { id: race.relationship } }))?.status, "ENDED");
  } finally {
    releaseResolve();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup();
    await appPrisma.$disconnect();
    await deletionPrisma.$disconnect();
    await prisma.$disconnect();
  }
});
