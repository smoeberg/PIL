process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import assert from "node:assert/strict";
import { levelGoalsCatalog, pianoLevelCatalog, PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";
import { createLocalSourceStorage } from "./source-storage.js";
import { processStorageDeletionJobs, purgeExpiredAudioAssets, purgeExpiredStudentScoreLayers, purgeExpiredTeacherLessonRecords } from "./retention.js";

const ids = {
  teacher: "a1111111-a111-4a11-8a11-a11111111111",
  unrelatedTeacher: "a2222222-a222-4a22-8a22-a22222222222",
  student: "b2222222-b222-4b22-8b22-b22222222222",
  unrelatedStudent: "b3333333-b333-4b33-8b33-b33333333333",
  relationship: "c3333333-c333-4c33-8c33-c33333333333",
  piece: "d4444444-d444-4d44-8d44-d44444444444",
  pieceVersion: "e4545454-e545-4e45-8e45-e45454545454",
};

const emails = {
  teacher: "teacher@test.test",
  unrelatedTeacher: "unrelated-teacher@test.test",
  student: "student@test.test",
  unrelatedStudent: "unrelated-student@test.test",
};

const areaCodeByName: Record<string, string> = {
  "Skalaer & teknik": "SCALES_TECHNIQUE",
  Etuder: "ETUDES",
  Repertoire: "REPERTOIRE",
  Bladspil: "SIGHT_READING",
  Sammenspil: "ENSEMBLE",
  "Hørelære & teori": "AURAL_THEORY",
};

function levelIdForNumber(number: number): string {
  return `00000000-0000-4000-8000-00000000000${number}`;
}

type App = Awaited<ReturnType<typeof buildServer>>;

async function canConnect() {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI) {
      throw new Error("DATABASE_URL skal være sat i CI – databasetest må ikke springes over.");
    }
    return false;
  }
  const prisma = new PrismaClient();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    if (process.env.CI) {
      throw new Error(`Kunne ikke få kontakt til databasen i CI: ${error instanceof Error ? error.message : error}`);
    }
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
    const levelId = levelIdForNumber(level.number);
    await prisma.pianoLevel.upsert({
      where: { number: level.number },
      update: { id: levelId, title: level.title, description: level.summary },
      create: { id: levelId, number: level.number, title: level.title, description: level.summary },
    });
    for (const [index, name] of level.focusAreas.entries()) {
      await prisma.levelArea.upsert({
        where: { levelId_code: { levelId, code: areaCodeByName[name] } },
        update: { title: name, position: index + 1 },
        create: { levelId, code: areaCodeByName[name], title: name, position: index + 1 },
      });
    }
  }

  await prisma.user.upsert({
    where: { id: ids.teacher },
    update: { email: emails.teacher, role: "TEACHER" },
    create: { id: ids.teacher, displayName: "Testl\u00e6rer", email: emails.teacher, role: "TEACHER" },
  });
  await prisma.user.upsert({
    where: { id: ids.student },
    update: { email: emails.student, role: "STUDENT" },
    create: { id: ids.student, displayName: "Testelev", email: emails.student, role: "STUDENT" },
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

  const levelOneId = levelIdForNumber(1);
  const levelTwoId = levelIdForNumber(2);
  const levelThreeId = levelIdForNumber(3);
  const area = await prisma.levelArea.upsert({
    where: { levelId_code: { levelId: levelOneId, code: "SCALES_TECHNIQUE" } },
    update: {},
    create: { levelId: levelOneId, code: "SCALES_TECHNIQUE", title: "Skalaer & teknik", position: 1 },
  });
  const goal = await prisma.levelGoal.upsert({
    where: { areaId_code: { areaId: area.id, code: "DB_TEST_MAL" } },
    update: {},
    create: {
      areaId: area.id,
      code: "DB_TEST_MAL",
      title: "G-dur skala over to oktaver",
      description: "Jævn puls og ensartet klang i begge hænder.",
      position: 900,
    },
  });
  const profile = await prisma.studentLevelProfile.upsert({
    where: { studentId: ids.student },
    update: { currentLevelId: levelOneId, targetLevelId: levelTwoId },
    create: { studentId: ids.student, currentLevelId: levelOneId, targetLevelId: levelTwoId },
  });
  await prisma.progressEvidence.create({
    data: {
      profileId: profile.id,
      studentId: ids.student,
      goalId: goal.id,
      type: "PRACTICE_SESSION",
      description: "Elevens seneste øvesession med G-dur skala.",
    },
  });

  const anonymousProgression = await app.inject({
    method: "GET",
    url: `/students/${ids.student}/progression`,
  });
  assert.equal(anonymousProgression.statusCode, 401);

  const studentProgression = await app.inject({
    method: "GET",
    url: `/students/${ids.student}/progression`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentProgression.statusCode, 200);

  const studentTeacherView = await app.inject({
    method: "GET",
    url: `/teacher/students/${ids.student}/progression`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentTeacherView.statusCode, 403);

  const teacherProgression = await app.inject({
    method: "GET",
    url: `/teacher/students/${ids.student}/progression`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherProgression.statusCode, 200);

  const approve = await app.inject({
    method: "POST",
    url: `/teacher/students/${ids.student}/progression-decisions`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { goalId: goal.id, decision: "APPROVE_GOAL", approvedStatus: "ACHIEVED", reason: "Skalaen s\u00e5 spilles roligt og stabilt." },
  });
  assert.equal(approve.statusCode, 201);

  const areaProgress = await prisma.studentAreaProgress.findUnique({
    where: { profileId_goalId: { profileId: profile.id, goalId: goal.id } },
  });
  assert.equal(areaProgress?.status, "ACHIEVED");

  const advance = await app.inject({
    method: "POST",
    url: `/teacher/students/${ids.student}/progression-decisions`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { decision: "ADVANCE_LEVEL", targetLevelId: levelTwoId, reason: "Alle mål i niveau 1 er opfyldt." },
  });
  assert.equal(advance.statusCode, 201);

  const advancedProfile = await prisma.studentLevelProfile.findUnique({
    where: { studentId: ids.student },
  });
  assert.equal(advancedProfile?.currentLevelId, levelTwoId);
  assert.equal(advancedProfile?.targetLevelId, levelThreeId);

  const decisionAudits = await prisma.auditEvent.findMany({
    where: { resource: "TeacherProgressDecision" },
    orderBy: { occurredAt: "asc" },
  });
  assert.ok(
    decisionAudits.some((event) => event.resourceId === approve.json().decision.id && event.action === "progression.approve_goal"),
  );
  assert.ok(
    decisionAudits.some((event) => event.resourceId === advance.json().decision.id && event.action === "progression.advance_level"),
  );
  assert.ok(decisionAudits.every((event) => event.actorId === ids.teacher));

  const note = await app.inject({
    method: "POST",
    url: "/notes",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId, content: "Integrationstest-note" },
  });
  assert.equal(note.statusCode, 201);
  const noteList = await app.inject({
    method: "GET",
    url: "/notes",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(noteList.statusCode, 200);
  assert.ok(noteList.json().some((item: { id: string }) => item.id === note.json().id));

  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: {
      kind: "STUDENT_RECORDING",
      assignmentId,
      pieceVersionId: ids.pieceVersion,
      format: "audio/webm",
      durationSec: 60,
      sharingScope: "TEACHER",
    },
  });
  assert.equal(recording.statusCode, 201);
  const recordingUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${recording.json().id}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("db-endpoints-audio-fixture"),
  });
  assert.equal(recordingUpload.statusCode, 200);

  const assetList = await app.inject({
    method: "GET",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(assetList.statusCode, 200);
  assert.ok(assetList.json().some((item: { id: string }) => item.id === recording.json().id));

  const jobRequests = await Promise.all([
    app.inject({
      method: "POST",
      url: `/audio-assets/${recording.json().id}/analysis-jobs`,
      headers: { authorization: `Bearer ${studentToken}` },
      payload: { engineName: "muse", engineVersion: "0.1" },
    }),
    app.inject({
      method: "POST",
      url: `/audio-assets/${recording.json().id}/analysis-jobs`,
      headers: { authorization: `Bearer ${studentToken}` },
      payload: { engineName: "muse", engineVersion: "0.1" },
    }),
  ]);
  assert.deepEqual(jobRequests.map((response) => response.statusCode).sort(), [202, 409]);
  const job = jobRequests.find((response) => response.statusCode === 202);
  assert.ok(job);

  const jobDetail = await app.inject({
    method: "GET",
    url: `/analysis-jobs/${job.json().id}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(jobDetail.statusCode, 200);
  assert.equal(jobDetail.json().audioAsset.id, recording.json().id);

  const feedback = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "Integrationstest-feedback" },
  });
  assert.equal(feedback.statusCode, 201);
  const studentFeedback = await app.inject({
    method: "GET",
    url: "/feedback",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentFeedback.statusCode, 200);
  assert.ok(studentFeedback.json().some((item: { id: string }) => item.id === feedback.json().id));

  const positionedFeedback = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      content: "Lyt til netop dette sted i din optagelse",
      audioAssetId: recording.json().id,
      positionSec: 42,
    },
  });
  assert.equal(positionedFeedback.statusCode, 201);
  assert.equal(positionedFeedback.json().audioAsset.id, recording.json().id);
  assert.equal(positionedFeedback.json().positionSec, 42);
  const persistedFeedback = await prisma.feedback.findUniqueOrThrow({
    where: { id: positionedFeedback.json().id },
  });
  assert.equal(persistedFeedback.audioAssetId, recording.json().id);
  assert.equal(persistedFeedback.positionSec, 42);

  const detachedAsset = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { kind: "REFERENCE", format: "audio/mpeg", durationSec: 30, sharingScope: "TEACHER" },
  });
  assert.equal(detachedAsset.statusCode, 201);
  const foreignAssetFeedback = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      content: "Forkert lektie",
      audioAssetId: detachedAsset.json().id,
      positionSec: 5,
    },
  });
  assert.equal(foreignAssetFeedback.statusCode, 400);

  const privateRecording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: {
      kind: "STUDENT_RECORDING",
      assignmentId,
      format: "audio/webm",
      durationSec: 30,
      sharingScope: "PRIVATE",
    },
  });
  assert.equal(privateRecording.statusCode, 201);
  const privateAssetFeedback = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      content: "Privat optagelse",
      audioAssetId: privateRecording.json().id,
      positionSec: 5,
    },
  });
  assert.equal(privateAssetFeedback.statusCode, 403);

  const beyondDurationFeedback = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      content: "Uden for optagelsen",
      audioAssetId: recording.json().id,
      positionSec: 61,
    },
  });
  assert.equal(beyondDurationFeedback.statusCode, 400);

  const movedPosition = await app.inject({
    method: "PATCH",
    url: `/feedback/${positionedFeedback.json().id}`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { positionSec: 17 },
  });
  assert.equal(movedPosition.statusCode, 200);
  assert.equal(movedPosition.json().positionSec, 17);

  await prisma.studentAreaProgress.deleteMany({ where: { profileId: profile.id, goalId: goal.id } });
  await prisma.progressEvidence.deleteMany({ where: { goalId: goal.id } });
  await prisma.levelGoal.delete({ where: { id: goal.id } });

  await app.close();
  await prisma.$disconnect();
});

test("practice session lifecycle is enforced against a real database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Lifecycle-test" },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const first = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId },
  });
  assert.equal(first.statusCode, 201);
  const sessionId = first.json().id as string;
  const startedAt = new Date(first.json().startedAt as string).getTime();

  const second = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId },
  });
  assert.equal(second.statusCode, 409);

  const beforeStart = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { endedAt: new Date(startedAt - 1000).toISOString() },
  });
  assert.equal(beforeStart.statusCode, 400);

  const future = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { endedAt: new Date(Date.now() + 3_600_000).toISOString() },
  });
  assert.equal(future.statusCode, 400);

  const validEnd = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { endedAt: new Date().toISOString() },
  });
  assert.equal(validEnd.statusCode, 200);
  const endedRow = await prisma.practiceSession.findUnique({ where: { id: sessionId } });
  assert.ok(endedRow?.endedAt);
  assert.ok(endedRow.endedAt.getTime() >= startedAt);

  const reend = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { endedAt: new Date().toISOString() },
  });
  assert.equal(reend.statusCode, 409);

  const afterEnd = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId },
  });
  assert.equal(afterEnd.statusCode, 201);

  await app.close();
  await prisma.$disconnect();
});

test("list endpoints paginate with cursor against a real database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const assetIds: string[] = [];
  const sessionIds: string[] = [];
  for (let index = 0; index < 3; index += 1) {
    const created = await app.inject({
      method: "POST",
      url: "/assignments",
      headers: { authorization: `Bearer ${teacherToken}` },
      payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: `Pagineringslektie ${index}` },
    });
    assert.equal(created.statusCode, 201);
    const assignmentId = created.json().id as string;

    const recording = await app.inject({
      method: "POST",
      url: "/audio-assets",
      headers: { authorization: `Bearer ${studentToken}` },
      payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", sharingScope: "PRIVATE" },
    });
    assert.equal(recording.statusCode, 201);
    assetIds.push(recording.json().id as string);

    const session = await app.inject({
      method: "POST",
      url: "/practice-sessions",
      headers: { authorization: `Bearer ${studentToken}` },
      payload: { assignmentId },
    });
    assert.equal(session.statusCode, 201);
    sessionIds.push(session.json().id as string);
  }

  const collectPages = async (path: string): Promise<string[]> => {
    const ids: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 10; page += 1) {
      const response: Awaited<ReturnType<typeof app.inject>> = await app.inject({
        method: "GET",
        url: `${path}?limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        headers: { authorization: `Bearer ${studentToken}` },
      });
      assert.equal(response.statusCode, 200);
      const body = response.json() as { id: string }[];
      assert.ok(Array.isArray(body));
      assert.ok(body.length <= 2);
      ids.push(...body.map((item) => item.id));
      const nextCursor = response.headers["x-next-cursor"];
      cursor = typeof nextCursor === "string" ? nextCursor : null;
      if (!cursor) return ids;
    }
    throw new Error("Pagination did not terminate.");
  };

  // The shared database may contain earlier fixtures for the same student, so
  // assert page integrity (no duplicates) and inclusion of this test's rows.
  const assetPageIds = await collectPages("/audio-assets");
  assert.equal(new Set(assetPageIds).size, assetPageIds.length);
  for (const id of assetIds) assert.ok(assetPageIds.includes(id));

  const sessionPageIds = await collectPages("/practice-sessions");
  assert.equal(new Set(sessionPageIds).size, sessionPageIds.length);
  for (const id of sessionIds) assert.ok(sessionPageIds.includes(id));

  const firstPage = await app.inject({
    method: "GET",
    url: "/audio-assets?limit=2",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(firstPage.statusCode, 200);
  assert.equal(firstPage.json().length, 2);
  assert.ok(firstPage.headers["x-next-cursor"]);

  const invalidCursor = await app.inject({
    method: "GET",
    url: "/audio-assets?cursor=not-a-cursor",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(invalidCursor.statusCode, 400);

  const invalidLimit = await app.inject({
    method: "GET",
    url: "/audio-assets?limit=0",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(invalidLimit.statusCode, 400);

  const excessiveLimit = await app.inject({
    method: "GET",
    url: "/audio-assets?limit=101",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(excessiveLimit.statusCode, 400);

  await app.close();
  await prisma.$disconnect();
});

test("relationship lifecycle works against a real database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  const app = await buildServer({ prisma });

  const teacherToken = await login(app, emails.teacher);

  const inviteEmail = `ny-elev-${Date.now()}@test.test`;
  const invited = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail: inviteEmail, studentName: "Ny DBelev" },
  });
  assert.equal(invited.statusCode, 201);
  assert.equal(invited.json().status, "PENDING");
  assert.equal(invited.json().student.email, inviteEmail);
  const relationshipId = invited.json().id as string;

  const newStudentToken = await login(app, inviteEmail);
  const accepted = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/accept`,
    headers: { authorization: `Bearer ${newStudentToken}` },
  });
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.json().status, "ACTIVE");
  assert.ok(accepted.json().startsAt);
  assert.equal(accepted.json().progressionProfile.currentLevel.number, 1);
  assert.equal(accepted.json().progressionProfile.targetLevel.number, 2);

  const retargeted = await app.inject({
    method: "PUT",
    url: `/teacher/students/${invited.json().student.id}/progression-profile`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { targetLevelNumber: 3 },
  });
  assert.equal(retargeted.statusCode, 200);
  assert.equal(retargeted.json().targetLevel.number, 3);

  const profile = await prisma.studentLevelProfile.findUniqueOrThrow({
    where: { studentId: invited.json().student.id },
    include: { currentLevel: true, targetLevel: true },
  });
  assert.equal(profile.currentLevel.number, 1);
  assert.equal(profile.targetLevel.number, 3);

  const list = await app.inject({
    method: "GET",
    url: "/relationships",
    headers: { authorization: `Bearer ${newStudentToken}` },
  });
  assert.equal(list.statusCode, 200);
  assert.ok(list.json().some((link: { id: string; status: string }) => link.id === relationshipId && link.status === "ACTIVE"));

  const ended = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/end`,
    headers: { authorization: `Bearer ${newStudentToken}` },
  });
  assert.equal(ended.statusCode, 200);
  assert.equal(ended.json().status, "ENDED");
  assert.ok(ended.json().endsAt);

  const audits = await prisma.auditEvent.findMany({
    where: { resource: "TeachingRelationship", resourceId: relationshipId },
    orderBy: { occurredAt: "asc" },
  });
  assert.deepEqual(audits.map((event) => event.action), [
    "relationship.invited",
    "relationship.accepted",
    "relationship.ended",
  ]);

  await prisma.studentLevelProfile.deleteMany({ where: { studentId: invited.json().student.id } });
  await prisma.teachingRelationship.delete({ where: { id: relationshipId } });
  await prisma.user.delete({ where: { email: inviteEmail } });
  await app.close();
  await prisma.$disconnect();
});

test("a student can only have one active teacher against a real database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();

  const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
    SELECT indexname FROM pg_indexes
    WHERE tablename = 'TeachingRelationship' AND indexname = 'TeachingRelationship_one_active_per_student'
  `;
  assert.equal(indexes.length, 1);

  const secondTeacherId = "f6666666-f666-4f66-8f66-f66666666666";
  const secondTeacherEmail = "teacher2@test.test";
  await prisma.user.upsert({
    where: { id: secondTeacherId },
    update: { email: secondTeacherEmail },
    create: { id: secondTeacherId, displayName: "Anden Testl\u00e6rer", email: secondTeacherEmail },
  });
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const secondTeacherToken = await login(app, secondTeacherEmail);

  const inviteEmail = `en-underviser-elev-${Date.now()}@test.test`;
  const invited = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail: inviteEmail },
  });
  assert.equal(invited.statusCode, 201);
  const firstId = invited.json().id as string;

  const studentToken = await login(app, inviteEmail);
  const accepted = await app.inject({
    method: "POST",
    url: `/relationships/${firstId}/accept`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(accepted.statusCode, 200);

  const blockedInvite = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${secondTeacherToken}` },
    payload: { studentEmail: inviteEmail },
  });
  assert.equal(blockedInvite.statusCode, 409);

  const ended = await app.inject({
    method: "POST",
    url: `/relationships/${firstId}/end`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(ended.statusCode, 200);

  const secondInvite = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${secondTeacherToken}` },
    payload: { studentEmail: inviteEmail },
  });
  assert.equal(secondInvite.statusCode, 201);
  const secondId = secondInvite.json().id as string;

  const reaccepted = await app.inject({
    method: "POST",
    url: `/relationships/${secondId}/accept`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(reaccepted.statusCode, 200);

  await prisma.studentLevelProfile.deleteMany({ where: { studentId: invited.json().student.id } });
  await prisma.teachingRelationship.deleteMany({ where: { id: { in: [firstId, secondId] } } });
  await prisma.user.delete({ where: { email: inviteEmail } });
  await app.close();
  await prisma.$disconnect();
});

test("piece creation and scoping work against a real database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  await prisma.user.upsert({
    where: { id: ids.teacher },
    update: { email: emails.teacher, role: "TEACHER" },
    create: { id: ids.teacher, displayName: "Testl\u00e6rer", email: emails.teacher, role: "TEACHER" },
  });
  await prisma.teachingRelationship.upsert({
    where: { id: ids.relationship },
    update: { status: "ACTIVE" },
    create: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
  });
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const studentCreate = await app.inject({
    method: "POST",
    url: "/pieces",
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: { title: "Elevens DB-stykke" },
  });
  assert.equal(studentCreate.statusCode, 403);

  const created = await app.inject({
    method: "POST",
    url: "/pieces",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { title: "DB-stykke", composer: "DB-komponist" },
  });
  assert.equal(created.statusCode, 201);
  const pieceId = created.json().id as string;
  assert.equal(created.json().versions[0].sourceKind, "MANUAL");

  const stored = await prisma.piece.findUniqueOrThrow({
    where: { id: pieceId },
    include: { versions: true },
  });
  assert.equal(stored.createdById, ids.teacher);
  assert.equal(stored.versions.length, 1);
  assert.equal(stored.versions[0].version, 1);

  const before = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${studentToken}` } });
  assert.ok(!before.json().some((row: { id: string }) => row.id === pieceId));

  const assignment = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: created.json().versions[0].id,
      title: "DB-stykke-lektie",
      steps: [{ title: "F\u00f8rste del" }],
    },
  });
  assert.equal(assignment.statusCode, 201);

  const after = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${studentToken}` } });
  assert.ok(after.json().some((row: { id: string }) => row.id === pieceId));

  await prisma.assignment.delete({ where: { id: assignment.json().id } });
  await prisma.piece.delete({ where: { id: pieceId } });
  await app.close();
  await prisma.$disconnect();
});

test("seeded level goals cover the goal catalog against a real database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  for (const [levelNumber, goals] of Object.entries(levelGoalsCatalog)) {
    const levelId = levelIdForNumber(Number(levelNumber));
    for (const seedGoal of goals) {
      const area = await prisma.levelArea.findUnique({
        where: { levelId_code: { levelId, code: seedGoal.area } },
      });
      assert.ok(area, `Manglende område ${seedGoal.area} på niveau ${levelNumber}`);
      const goal = await prisma.levelGoal.findUnique({
        where: { areaId_code: { areaId: area.id, code: seedGoal.code } },
      });
      assert.ok(goal, `Manglende seedet mål ${seedGoal.code} på niveau ${levelNumber}`);
      assert.equal(goal.title, seedGoal.title);
    }
  }
  await prisma.$disconnect();
});

test("assignments can be linked to a level goal against a real database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  await prisma.user.upsert({
    where: { id: ids.teacher },
    update: { email: emails.teacher, role: "TEACHER" },
    create: { id: ids.teacher, displayName: "Testl\u00e6rer", email: emails.teacher, role: "TEACHER" },
  });
  await prisma.teachingRelationship.upsert({
    where: { id: ids.relationship },
    update: { status: "ACTIVE" },
    create: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
  });
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);

  const level1Id = levelIdForNumber(1);
  const area = await prisma.levelArea.findFirstOrThrow({ where: { levelId: level1Id, code: "SCALES_TECHNIQUE" } });
  const goal = await prisma.levelGoal.upsert({
    where: { areaId_code: { areaId: area.id, code: "DB-SK1" } },
    update: { title: "DB-m\u00e5l: spille C-dur skala" },
    create: {
      areaId: area.id,
      code: "DB-SK1",
      title: "DB-m\u00e5l: spille C-dur skala",
      position: 901,
    },
  });
  await prisma.studentLevelProfile.upsert({
    where: { studentId: ids.student },
    update: { currentLevelId: level1Id, targetLevelId: levelIdForNumber(2) },
    create: { studentId: ids.student, currentLevelId: level1Id, targetLevelId: levelIdForNumber(2) },
  });

  const piece = await app.inject({
    method: "POST",
    url: "/pieces",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { title: "DB-skala-stykke" },
  });
  assert.equal(piece.statusCode, 201);
  const pieceId = piece.json().id as string;

  const unknownGoal = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: piece.json().versions[0].id,
      levelGoalId: "66666666-6666-4666-8666-666666666666",
      title: "Ukendt m\u00e5l",
      steps: [{ title: "Trin" }],
    },
  });
  assert.equal(unknownGoal.statusCode, 404);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: piece.json().versions[0].id,
      levelGoalId: goal.id,
      title: "DB-skala-lektie",
      steps: [{ title: "F\u00f8rste del" }],
    },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;
  assert.equal(created.json().levelGoal.title, "DB-m\u00e5l: spille C-dur skala");

  const stored = await prisma.assignment.findUniqueOrThrow({ where: { id: assignmentId } });
  assert.equal(stored.levelGoalId, goal.id);

  const cleared = await app.inject({
    method: "PATCH",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { levelGoalId: null },
  });
  assert.equal(cleared.statusCode, 200);
  assert.equal(cleared.json().levelGoal, null);
  assert.equal((await prisma.assignment.findUniqueOrThrow({ where: { id: assignmentId } })).levelGoalId, null);

  await prisma.assignment.delete({ where: { id: assignmentId } });
  await prisma.levelGoal.delete({ where: { id: goal.id } });
  await prisma.piece.delete({ where: { id: pieceId } });
  await app.close();
  await prisma.$disconnect();
});

test("muse bridge drives an analysis job against a real database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();

  await prisma.user.upsert({
    where: { id: ids.teacher },
    update: { email: emails.teacher, role: "TEACHER" },
    create: { id: ids.teacher, displayName: "Testl\u00e6rer", email: emails.teacher, role: "TEACHER" },
  });
  await prisma.user.upsert({
    where: { id: ids.student },
    update: { email: emails.student, role: "STUDENT" },
    create: { id: ids.student, displayName: "Testelev", email: emails.student, role: "STUDENT" },
  });
  await prisma.user.upsert({
    where: { id: ids.unrelatedTeacher },
    update: { email: emails.unrelatedTeacher, role: "TEACHER" },
    create: { id: ids.unrelatedTeacher, displayName: "Anden lærer", email: emails.unrelatedTeacher, role: "TEACHER" },
  });
  await prisma.user.upsert({
    where: { id: ids.unrelatedStudent },
    update: { email: emails.unrelatedStudent, role: "STUDENT" },
    create: { id: ids.unrelatedStudent, displayName: "Anden elev", email: emails.unrelatedStudent, role: "STUDENT" },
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

  const app = await buildServer({ prisma, museBridgeApiKey: "muse-db-test-key" });
  t.after(async () => {
    // This test ends the shared fixture relationship to verify revocation. Restore it
    // even when an assertion fails so later database tests keep their active fixture.
    await prisma.teachingRelationship.update({
      where: { id: ids.relationship },
      data: { status: "ACTIVE", endsAt: null },
    });
    await app.close();
    await prisma.$disconnect();
  });
  const bridgeHeaders = { "x-api-key": "muse-db-test-key" };
  const teacherToken = await login(app, emails.teacher);
  const unrelatedTeacherToken = await login(app, emails.unrelatedTeacher);
  const studentToken = await login(app, emails.student);
  const unrelatedStudentToken = await login(app, emails.unrelatedStudent);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Muse-bro-test" },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", durationSec: 45, sharingScope: "TEACHER" },
  });
  assert.equal(recording.statusCode, 201);
  const assetId = recording.json().id as string;
  const recordingUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("db-muse-audio-fixture"),
  });
  assert.equal(recordingUpload.statusCode, 200);

  // Direct object-ID access must not bypass tenant/relationship scoping.
  const unrelatedStudentFile = await app.inject({
    method: "GET",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${unrelatedStudentToken}` },
  });
  assert.equal(unrelatedStudentFile.statusCode, 403);
  const unrelatedTeacherFile = await app.inject({
    method: "GET",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${unrelatedTeacherToken}` },
  });
  assert.equal(unrelatedTeacherFile.statusCode, 403);

  const unrelatedStudentAssets = await app.inject({
    method: "GET",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${unrelatedStudentToken}` },
  });
  assert.equal(unrelatedStudentAssets.statusCode, 200);
  assert.ok(!unrelatedStudentAssets.json().some((item: { id: string }) => item.id === assetId));

  const job = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/analysis-jobs`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { engineName: "muse", engineVersion: "0.1" },
  });
  assert.equal(job.statusCode, 202);
  const jobId = job.json().id as string;

  const unrelatedStudentJob = await app.inject({
    method: "GET",
    url: `/analysis-jobs/${jobId}`,
    headers: { authorization: `Bearer ${unrelatedStudentToken}` },
  });
  assert.equal(unrelatedStudentJob.statusCode, 403);
  const unrelatedTeacherJob = await app.inject({
    method: "GET",
    url: `/analysis-jobs/${jobId}`,
    headers: { authorization: `Bearer ${unrelatedTeacherToken}` },
  });
  assert.equal(unrelatedTeacherJob.statusCode, 403);

  const unrelatedStudentJobs = await app.inject({
    method: "GET",
    url: "/student/analysis-jobs",
    headers: { authorization: `Bearer ${unrelatedStudentToken}` },
  });
  assert.equal(unrelatedStudentJobs.statusCode, 200);
  assert.deepEqual(unrelatedStudentJobs.json(), []);

  const unrelatedTeacherQueue = await app.inject({
    method: "GET",
    url: "/teacher/analysis-jobs",
    headers: { authorization: `Bearer ${unrelatedTeacherToken}` },
  });
  assert.equal(unrelatedTeacherQueue.statusCode, 200);
  assert.ok(!unrelatedTeacherQueue.json().some((item: { id: string }) => item.id === jobId));

  const queue = await app.inject({ method: "GET", url: "/bridge/analysis-jobs", headers: bridgeHeaders });
  assert.equal(queue.statusCode, 200);
  assert.ok(queue.json().some((item: { id: string }) => item.id === jobId));

  const claim = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(claim.statusCode, 200);
  assert.equal(claim.json().status, "RUNNING");
  const leaseToken = claim.json().leaseToken as string;
  const workerHeaders = { ...bridgeHeaders, "x-worker-lease-token": leaseToken };

  const observationPayload = { observations: [{ kind: "note_accuracy", confidence: 0.9, payload: { midi: 67 } }] };
  const observations = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/observations`,
    headers: { ...workerHeaders, "idempotency-key": "db-batch-1" },
    payload: observationPayload,
  });
  assert.equal(observations.statusCode, 201);
  const observationId = observations.json()[0].id as string;

  const replayed = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/observations`,
    headers: { ...workerHeaders, "idempotency-key": "db-batch-1" },
    payload: observationPayload,
  });
  assert.equal(replayed.statusCode, 200);
  assert.deepEqual(replayed.json().map((item: { id: string }) => item.id), [observationId]);
  assert.equal(await prisma.analysisObservation.count({ where: { jobId } }), 1);
  assert.equal(await prisma.analysisObservationRequest.count({ where: { jobId } }), 1);

  const interpretation = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/interpretations`,
    headers: workerHeaders,
    payload: {
      suggestion: "\u00d8v overgangen langsomt.",
      modelVersion: "mistral-small-latest",
      promptVersion: "pianist-feedback-v1",
      observationIds: [observationId],
    },
  });
  assert.equal(interpretation.statusCode, 201);
  const interpretationId = interpretation.json().id as string;

  const concurrentInterpretation = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/interpretations`,
    headers: workerHeaders,
    payload: { suggestion: "Forslag til samtidighedstest.", modelVersion: "mistral-small-latest", observationIds: [observationId] },
  });
  assert.equal(concurrentInterpretation.statusCode, 201);
  const concurrentId = concurrentInterpretation.json().id as string;

  const completed = await app.inject({
    method: "PATCH",
    url: `/bridge/analysis-jobs/${jobId}/status`,
    headers: workerHeaders,
    payload: { status: "COMPLETED" },
  });
  assert.equal(completed.statusCode, 200);

  const decision = await app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/${interpretationId}/decision`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { status: "ADJUSTED", expectedDecisionVersion: 0, adjustedText: "Øv overgangen i halv tempo med metronom." },
  });
  assert.equal(decision.statusCode, 200);
  assert.equal(decision.json().status, "ADJUSTED");
  assert.equal(decision.json().adjustedSuggestion, "Øv overgangen i halv tempo med metronom.");


  const concurrentDecisionUrl = `/analysis-jobs/${jobId}/interpretations/${concurrentId}/decision`;
  const unrelatedDecision = await app.inject({
    method: "POST",
    url: concurrentDecisionUrl,
    headers: { authorization: `Bearer ${unrelatedTeacherToken}` },
    payload: { status: "ACCEPTED", expectedDecisionVersion: 0 },
  });
  assert.equal(unrelatedDecision.statusCode, 403);

  const initialConcurrentAdjustment = await app.inject({
    method: "POST",
    url: concurrentDecisionUrl,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { status: "ADJUSTED", expectedDecisionVersion: 0, adjustedText: "Første lærerjustering." },
  });
  assert.equal(initialConcurrentAdjustment.statusCode, 200);

  const concurrentDecisions = await Promise.all([
    app.inject({
      method: "POST",
      url: concurrentDecisionUrl,
      headers: { authorization: `Bearer ${teacherToken}` },
      payload: { status: "ADJUSTED", expectedDecisionVersion: 1, adjustedText: "Samtidig justering A." },
    }),
    app.inject({
      method: "POST",
      url: concurrentDecisionUrl,
      headers: { authorization: `Bearer ${teacherToken}` },
      payload: { status: "ADJUSTED", expectedDecisionVersion: 1, adjustedText: "Forældet lærerjustering B." },
    }),
  ]);
  assert.deepEqual(concurrentDecisions.map((response) => response.statusCode).sort(), [200, 409]);
  const staleDecision = await app.inject({
    method: "POST",
    url: concurrentDecisionUrl,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { status: "ADJUSTED", expectedDecisionVersion: 0, adjustedText: "Beslutning fra en forældet lærervisning." },
  });
  assert.equal(staleDecision.statusCode, 409);
  const concurrentEvents = await prisma.empiricalEvent.findMany({ where: { interpretationId: concurrentId } });
  assert.equal(concurrentEvents.length, 2);

  const events = await prisma.empiricalEvent.findMany({ where: { interpretationId } });
  assert.equal(events.length, 1);
  assert.equal(events[0].action, "ai_interpretation.adjusted");
  assert.equal(events[0].studentRef, ids.student);

  const aiFeedback = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "AI-forslag justeret af l\u00e6reren.", interpretationId },
  });
  assert.equal(aiFeedback.statusCode, 201);
  assert.equal(aiFeedback.json().source, "AI_SUGGESTION");

  const studentDetail = await app.inject({
    method: "GET",
    url: `/analysis-jobs/${jobId}`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentDetail.statusCode, 403);

  const detail = await app.inject({
    method: "GET",
    url: `/analysis-jobs/${jobId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(detail.statusCode, 200);
  assert.equal(detail.json().status, "COMPLETED");
  assert.equal(detail.json().observations.length, 1);
  assert.equal(detail.json().interpretations.length, 2);
  const detailInterpretations = detail.json().interpretations as Array<{ id: string; status: string }>;
  assert.equal(detailInterpretations.find((item) => item.id === interpretationId)?.status, "ADJUSTED");
  assert.equal(detailInterpretations.find((item) => item.id === concurrentId)?.status, "ADJUSTED");

  const teacherFileBeforeEnd = await app.inject({
    method: "GET",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherFileBeforeEnd.statusCode, 200);

  const endedRelationship = await app.inject({
    method: "POST",
    url: `/relationships/${ids.relationship}/end`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(endedRelationship.statusCode, 200);
  assert.equal(endedRelationship.json().status, "ENDED");

  const formerTeacherLayers = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}/score-layers`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(formerTeacherLayers.statusCode, 403);

  const studentLayersAfterEnd = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}/score-layers`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentLayersAfterEnd.statusCode, 200);

  const formerTeacherWrite = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/score-layers/teacher/revisions`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      expectedRevision: 1,
      content: { schema: "pil.score-layer-content", version: 1, entries: [] },
    },
  });
  assert.equal(formerTeacherWrite.statusCode, 403);

  const teacherFileAfterEnd = await app.inject({
    method: "GET",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherFileAfterEnd.statusCode, 403);

  const teacherJobAfterEnd = await app.inject({
    method: "GET",
    url: `/analysis-jobs/${jobId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherJobAfterEnd.statusCode, 403);

  const studentOwnFileAfterEnd = await app.inject({
    method: "GET",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentOwnFileAfterEnd.statusCode, 200);

});

test("analysis jobs retry temporary failures with backoff against a real database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  const app = await buildServer({ prisma, museBridgeApiKey: "muse-db-test-key" });
  const bridgeHeaders = { "x-api-key": "muse-db-test-key" };
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Retry-backoff-test" },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", durationSec: 30, sharingScope: "TEACHER" },
  });
  assert.equal(recording.statusCode, 201);
  const assetId = recording.json().id as string;
  const recordingUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("db-retry-audio-fixture"),
  });
  assert.equal(recordingUpload.statusCode, 200);

  const job = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/analysis-jobs`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { engineName: "muse", engineVersion: "0.1" },
  });
  assert.equal(job.statusCode, 202);
  const jobId = job.json().id as string;

  const claim = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(claim.statusCode, 200);
  const workerHeaders = { ...bridgeHeaders, "x-worker-lease-token": claim.json().leaseToken as string };
  let row = await prisma.audioAnalysisJob.findUnique({ where: { id: jobId } });
  assert.equal(row?.attempts, 1);

  const retry = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/retry`,
    headers: workerHeaders,
    payload: { error: "Mistral API svarede 503." },
  });
  assert.equal(retry.statusCode, 200);
  assert.equal(retry.json().status, "PENDING");
  row = await prisma.audioAnalysisJob.findUnique({ where: { id: jobId } });
  assert.equal(row?.status, "PENDING");
  assert.equal(row?.phase, "QUEUED");
  assert.ok(row?.nextAttemptAt);
  assert.ok(row.nextAttemptAt! > new Date());

  const blockedClaim = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(blockedClaim.statusCode, 409);

  await prisma.audioAnalysisJob.update({
    where: { id: jobId },
    data: { nextAttemptAt: new Date(Date.now() - 1000) },
  });
  const reclamed = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(reclamed.statusCode, 200);
  row = await prisma.audioAnalysisJob.findUnique({ where: { id: jobId } });
  assert.equal(row?.attempts, 2);
  assert.equal(row?.nextAttemptAt, null);

  await prisma.audioAnalysisJob.update({ where: { id: jobId }, data: { attempts: 3 } });
  const exhausted = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/retry`,
    headers: { ...bridgeHeaders, "x-worker-lease-token": reclamed.json().leaseToken as string },
    payload: { error: "Transkun runtime svarede HTTP 503." },
  });
  assert.equal(exhausted.statusCode, 200);
  assert.equal(exhausted.json().status, "FAILED");
  row = await prisma.audioAnalysisJob.findUnique({ where: { id: jobId } });
  assert.equal(row?.status, "FAILED");
  assert.match(row?.error ?? "", /maks 3/);

  await app.close();
  await prisma.$disconnect();
});

test("analysis jobs recover from a crashed worker via lease and attempt limits", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  const app = await buildServer({ prisma, museBridgeApiKey: "muse-db-test-key" });
  const bridgeHeaders = { "x-api-key": "muse-db-test-key" };
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Lease-recovery-test" },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", durationSec: 30, sharingScope: "TEACHER" },
  });
  assert.equal(recording.statusCode, 201);
  const assetId = recording.json().id as string;
  const recordingUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("db-lease-audio-fixture"),
  });
  assert.equal(recordingUpload.statusCode, 200);

  const job = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/analysis-jobs`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { engineName: "muse", engineVersion: "0.1" },
  });
  assert.equal(job.statusCode, 202);
  const jobId = job.json().id as string;

  const claim = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(claim.statusCode, 200);
  const leaseToken = claim.json().leaseToken as string;
  const workerHeaders = { ...bridgeHeaders, "x-worker-lease-token": leaseToken };
  let row = await prisma.audioAnalysisJob.findUnique({ where: { id: jobId } });
  assert.equal(row?.attempts, 1);
  assert.ok(row?.leaseUntil);

  const observations = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/observations`,
    headers: workerHeaders,
    payload: { observations: [{ kind: "tempo", confidence: 0.8, payload: { observedBpm: 58 } }] },
  });
  assert.equal(observations.statusCode, 201);

  await prisma.audioAnalysisJob.update({
    where: { id: jobId },
    data: { leaseUntil: new Date(Date.now() - 1000) },
  });

  const queue = await app.inject({ method: "GET", url: "/bridge/analysis-jobs?status=PENDING", headers: bridgeHeaders });
  assert.equal(queue.statusCode, 200);
  assert.ok(queue.json().some((item: { id: string }) => item.id === jobId));

  const reclaim = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(reclaim.statusCode, 200);
  row = await prisma.audioAnalysisJob.findUnique({ where: { id: jobId } });
  assert.equal(row?.attempts, 2);
  const keptObservations = await prisma.analysisObservation.findMany({ where: { jobId } });
  assert.equal(keptObservations.length, 0);

  await prisma.audioAnalysisJob.update({
    where: { id: jobId },
    data: { leaseUntil: new Date(Date.now() - 1000), attempts: 3 },
  });

  const exhausted = await app.inject({ method: "GET", url: "/bridge/analysis-jobs", headers: bridgeHeaders });
  assert.equal(exhausted.statusCode, 200);
  const failedRow = exhausted.json().find((item: { id: string }) => item.id === jobId);
  assert.ok(!failedRow || failedRow.status !== "PENDING");

  const afterExhaustion = await prisma.audioAnalysisJob.findUnique({ where: { id: jobId } });
  assert.equal(afterExhaustion?.status, "FAILED");
  assert.match(afterExhaustion?.error ?? "", /Maksimalt antal forsøg/);
  const staleNotification = await prisma.notification.findFirst({
    where: { userId: ids.student, type: "ANALYSIS_FAILED", title: "Gennemgangen kunne ikke færdiggøres" },
  });
  assert.ok(staleNotification);
  assert.equal(staleNotification.body?.includes("Maksimalt antal forsøg"), false);

  const lateClaim = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(lateClaim.statusCode, 409);

  await app.close();
  await prisma.$disconnect();
});

test("audio file upload and playback work against a real database and storage", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const { rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const storageDir = path.join(os.tmpdir(), `pil-audio-test-${Date.now()}`);
  const prisma = new PrismaClient();

  await prisma.user.upsert({
    where: { id: ids.teacher },
    update: { email: emails.teacher, role: "TEACHER" },
    create: { id: ids.teacher, displayName: "Testl\u00e6rer", email: emails.teacher, role: "TEACHER" },
  });
  await prisma.user.upsert({
    where: { id: ids.student },
    update: { email: emails.student, role: "STUDENT" },
    create: { id: ids.student, displayName: "Testelev", email: emails.student, role: "STUDENT" },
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

  const app = await buildServer({
    prisma,
    audioStorage: createLocalSourceStorage(storageDir),
  });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Lydlagring-test" },
  });
  const assignmentId = created.json().id as string;

  const reference = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { kind: "REFERENCE", assignmentId, format: "audio/mpeg", sharingScope: "ASSIGNMENT" },
  });
  assert.equal(reference.statusCode, 201);
  const referenceId = reference.json().id as string;

  const referenceBytes = Buffer.from("fake-mp3-reference-bytes");
  const referenceUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${referenceId}/file`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/octet-stream" },
    payload: referenceBytes,
  });
  assert.equal(referenceUpload.statusCode, 200);

  const referenceDownload = await app.inject({
    method: "GET",
    url: `/audio-assets/${referenceId}/file`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(referenceDownload.statusCode, 200);
  assert.ok(referenceDownload.body.includes("fake-mp3-reference-bytes"));
  assert.equal(referenceDownload.headers["content-type"], "audio/mpeg");

  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", sharingScope: "TEACHER" },
  });
  assert.equal(recording.statusCode, 201);
  const recordingId = recording.json().id as string;

  const recordingBytes = Buffer.from("fake-webm-recording-bytes");
  const recordingUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${recordingId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: recordingBytes,
  });
  assert.equal(recordingUpload.statusCode, 200);

  const repeatedRecordingUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${recordingId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: recordingBytes,
  });
  assert.equal(repeatedRecordingUpload.statusCode, 200);
  assert.equal(repeatedRecordingUpload.json().checksum, recordingUpload.json().checksum);
  assert.equal(repeatedRecordingUpload.json().byteSize, recordingBytes.byteLength);

  const changedRecordingUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${recordingId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("changed-webm-recording-bytes"),
  });
  assert.equal(changedRecordingUpload.statusCode, 409);

  const stored = await prisma.audioAsset.findUniqueOrThrow({ where: { id: recordingId } });
  assert.ok(stored.storageKey);
  assert.ok(stored.checksum);

  const teacherDownload = await app.inject({
    method: "GET",
    url: `/audio-assets/${recordingId}/file`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherDownload.statusCode, 200);
  assert.ok(teacherDownload.body.includes("fake-webm-recording-bytes"));

  await app.close();
  await prisma.$disconnect();
  await rm(storageDir, { recursive: true, force: true });
});

test("audio sharing and deletion work against a real database and storage", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const { rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const storageDir = path.join(os.tmpdir(), `pil-audio-library-test-${Date.now()}`);
  const prisma = new PrismaClient();
  const libraryIds = {
    teacher: "a1111111-1111-4111-8111-111111111101",
    student: "b2222222-2222-4b22-8b22-b22222222201",
    outsider: "b2222222-2222-4b22-8b22-b22222222202",
    relationship: "c3333333-c333-4c33-8c33-c33333333301",
    piece: "d4444444-d444-4d44-8d44-d44444444401",
    pieceVersion: "e4545454-e545-4e45-8e45-e45454454501",
  };
  const libraryEmails = {
    teacher: "audio-library-teacher@test.test",
    student: "audio-library-student@test.test",
    outsider: "audio-library-outsider@test.test",
  };
  const storage = createLocalSourceStorage(storageDir);
  const cleanup = async () => {
    const userIds = [libraryIds.teacher, libraryIds.student, libraryIds.outsider];
    const assets = await prisma.audioAsset.findMany({ where: { uploaderId: { in: userIds } }, select: { id: true } });
    await prisma.audioAnalysisJob.deleteMany({ where: { audioAssetId: { in: assets.map((asset) => asset.id) } } });
    await prisma.audioAsset.deleteMany({ where: { uploaderId: { in: userIds } } });
    await prisma.feedback.deleteMany({ where: { studentId: { in: userIds } } });
    await prisma.assignment.deleteMany({ where: { relationshipId: libraryIds.relationship } });
    await prisma.musicStructure.deleteMany({ where: { pieceVersionId: libraryIds.pieceVersion } });
    await prisma.sourceAsset.deleteMany({ where: { pieceVersionId: libraryIds.pieceVersion } });
    await prisma.pieceVersion.deleteMany({ where: { id: libraryIds.pieceVersion } });
    await prisma.piece.deleteMany({ where: { id: libraryIds.piece } });
    await prisma.teachingRelationship.deleteMany({ where: { id: libraryIds.relationship } });
    await prisma.auditEvent.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  };

  try {
    await cleanup();
    for (const [role, id, email] of [
      ["TEACHER", libraryIds.teacher, libraryEmails.teacher],
      ["STUDENT", libraryIds.student, libraryEmails.student],
      ["STUDENT", libraryIds.outsider, libraryEmails.outsider],
    ] as const) {
      await prisma.user.create({ data: { id, email, role, displayName: email } });
    }
    await prisma.teachingRelationship.create({
      data: { id: libraryIds.relationship, teacherId: libraryIds.teacher, studentId: libraryIds.student, status: "ACTIVE" },
    });
    await prisma.piece.create({ data: { id: libraryIds.piece, title: "Audio library piece" } });
    await prisma.pieceVersion.create({
      data: { id: libraryIds.pieceVersion, pieceId: libraryIds.piece, version: 1, sourceKind: "MUSICXML" },
    });
    const app = await buildServer({ prisma, audioStorage: storage });
    const teacherToken = await login(app, libraryEmails.teacher);
    const studentToken = await login(app, libraryEmails.student);
    const outsiderToken = await login(app, libraryEmails.outsider);
    const assignment = await app.inject({
      method: "POST",
      url: "/assignments",
      headers: { authorization: `Bearer ${teacherToken}` },
      payload: { relationshipId: libraryIds.relationship, pieceVersionId: libraryIds.pieceVersion, title: "Audio library assignment" },
    });
    assert.equal(assignment.statusCode, 201);
    const assignmentId = assignment.json().id as string;
    const recording = await app.inject({
      method: "POST",
      url: "/audio-assets",
      headers: { authorization: `Bearer ${studentToken}` },
      payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", sharingScope: "PRIVATE" },
    });
    assert.equal(recording.statusCode, 201);
    const assetId = recording.json().id as string;
    const upload = await app.inject({
      method: "POST",
      url: `/audio-assets/${assetId}/file`,
      headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
      payload: Buffer.from("real-library-audio"),
    });
    assert.equal(upload.statusCode, 200);
    const storedBeforeDelete = await prisma.audioAsset.findUniqueOrThrow({ where: { id: assetId } });
    assert.ok(storedBeforeDelete.storageKey);

    const shared = await app.inject({
      method: "PATCH",
      url: `/audio-assets/${assetId}`,
      headers: { authorization: `Bearer ${studentToken}` },
      payload: { sharingScope: "TEACHER" },
    });
    assert.equal(shared.statusCode, 200);
    assert.equal(shared.json().sharingScope, "TEACHER");
    assert.equal("storageKey" in shared.json(), false);
    const teacherDownload = await app.inject({ method: "GET", url: `/audio-assets/${assetId}/file`, headers: { authorization: `Bearer ${teacherToken}` } });
    assert.equal(teacherDownload.statusCode, 200);
    const foreignPatch = await app.inject({
      method: "PATCH",
      url: `/audio-assets/${assetId}`,
      headers: { authorization: `Bearer ${outsiderToken}` },
      payload: { sharingScope: "PRIVATE" },
    });
    assert.equal(foreignPatch.statusCode, 403);

    const job = await app.inject({
      method: "POST",
      url: `/audio-assets/${assetId}/analysis-jobs`,
      headers: { authorization: `Bearer ${studentToken}` },
      payload: {},
    });
    assert.equal(job.statusCode, 202);
    const feedback = await app.inject({
      method: "POST",
      url: `/assignments/${assignmentId}/feedback`,
      headers: { authorization: `Bearer ${teacherToken}` },
      payload: { content: "Behold feedback", audioAssetId: assetId, positionSec: 1 },
    });
    assert.equal(feedback.statusCode, 201);
    const feedbackId = feedback.json().id as string;

    const deleted = await app.inject({ method: "DELETE", url: `/audio-assets/${assetId}`, headers: { authorization: `Bearer ${studentToken}` } });
    assert.equal(deleted.statusCode, 204);
    assert.equal(await prisma.audioAsset.count({ where: { id: assetId } }), 0);
    assert.equal(await prisma.audioAnalysisJob.count({ where: { audioAssetId: assetId } }), 0);
    assert.equal((await prisma.feedback.findUniqueOrThrow({ where: { id: feedbackId } })).audioAssetId, null);
    const queuedDeletion = await prisma.storageDeletionJob.findUnique({ where: { storageKey: storedBeforeDelete.storageKey! } });
    assert.equal(queuedDeletion?.status, "PENDING");
    await storage.get(storedBeforeDelete.storageKey!);
    const deletionResult = await processStorageDeletionJobs(prisma as never, storage, { workerId: "audio-delete-db-test" });
    assert.deepEqual(deletionResult, { completed: 1, retried: 0 });
    const completedDeletion = await prisma.storageDeletionJob.findUnique({ where: { storageKey: storedBeforeDelete.storageKey! } });
    assert.equal(completedDeletion?.status, "COMPLETED");
    await assert.rejects(() => storage.get(storedBeforeDelete.storageKey!));
    const audits = await prisma.auditEvent.findMany({ where: { resource: "AudioAsset", resourceId: assetId } });
    assert.ok(audits.some((event) => event.action === "audio_asset.sharing_updated"));
    assert.ok(audits.some((event) => event.action === "audio_asset.deleted"));

    await app.close();
  } finally {
    await cleanup();
    await prisma.$disconnect();
    await rm(storageDir, { recursive: true, force: true });
  }
});

test("sletning af konto og retention for lyd fungerer mod en rigtig database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const { rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const storageDir = path.join(os.tmpdir(), `pil-retention-test-${Date.now()}`);
  const storage = createLocalSourceStorage(storageDir);
  const prisma = new PrismaClient();

  const retentionIds = {
    teacher: "f1111111-1111-4111-8111-111111111111",
    student: "f2222222-2222-4222-8222-222222222222",
    relationship: "f3333333-3333-4333-8333-333333333333",
    piece: "f7777777-7777-4777-8777-777777777701",
    pieceVersion: "f7777777-7777-4777-8777-777777777702",
    assignment: "f7777777-7777-4777-8777-777777777703",
  };
  const journalIds = {
    expired: "f9999999-9999-4999-8999-999999999901",
    retained: "f9999999-9999-4999-8999-999999999902",
  };
  const retentionEmails = {
    teacher: "retention-teacher@test.test",
    student: "retention-student@test.test",
  };
  const purgeUserIds = {
    teacher: "f4444444-4444-4444-8444-444444444444",
    student: "f5555555-5555-4555-8555-555555555555",
    relationship: "f6666666-6666-4666-8666-666666666666",
    expiredAssignment: "f8888888-8888-4888-8888-888888888801",
    keptAssignment: "f8888888-8888-4888-8888-888888888802",
  };
  const purgeEmails = {
    teacher: "purge-teacher@test.test",
    student: "purge-student@test.test",
  };

  const cleanup = async () => {
    const allUsers = [retentionIds.teacher, retentionIds.student, purgeUserIds.teacher, purgeUserIds.student];
    const existingAssets = await prisma.audioAsset.findMany({
      where: { uploaderId: { in: allUsers } },
      select: { id: true },
    });
    await prisma.audioAnalysisJob.deleteMany({
      where: { audioAssetId: { in: existingAssets.map((asset) => asset.id) } },
    });
    await prisma.audioAsset.deleteMany({ where: { uploaderId: { in: allUsers } } });
    await prisma.assignment.deleteMany({ where: { pieceVersionId: retentionIds.pieceVersion } });
    await prisma.pieceVersion.deleteMany({ where: { id: retentionIds.pieceVersion } });
    await prisma.piece.deleteMany({ where: { id: retentionIds.piece } });
    await prisma.studentNote.deleteMany({ where: { studentId: { in: allUsers } } });
    await prisma.empiricalEvent.deleteMany({ where: { studentRef: { in: allUsers } } });
    await prisma.auditEvent.deleteMany({
      where: { OR: [{ actorId: { in: allUsers } }, { resourceId: { in: Object.values(journalIds) } }] },
    });
    await prisma.teacherLessonRecord.deleteMany({
      where: { relationshipId: { in: [retentionIds.relationship, purgeUserIds.relationship] } },
    });
    await prisma.teachingRelationship.deleteMany({ where: { id: { in: [retentionIds.relationship, purgeUserIds.relationship] } } });
    await prisma.user.deleteMany({ where: { id: { in: allUsers } } });
  };

  try {
    await cleanup();

    await prisma.user.create({ data: { id: retentionIds.teacher, displayName: "Retentionsl\u00e6rer", email: retentionEmails.teacher } });
    await prisma.user.create({ data: { id: retentionIds.student, displayName: "Retentionselev", email: retentionEmails.student } });
    await prisma.teachingRelationship.create({
      data: { id: retentionIds.relationship, teacherId: retentionIds.teacher, studentId: retentionIds.student, status: "ACTIVE" },
    });
    await prisma.studentNote.create({
      data: { studentId: retentionIds.student, content: "Elevens note f\u00f8r sletning" },
    });
    await prisma.empiricalEvent.create({
      data: { studentRef: retentionIds.student, action: "practice.session_started", occurredAt: new Date() },
    });

    const studentFile = await storage.put(Buffer.from("elevens-optagelse"));
    const studentAsset = await prisma.audioAsset.create({
      data: {
        kind: "STUDENT_RECORDING",
        uploaderId: retentionIds.student,
        format: "audio/webm",
        storageKey: studentFile.key,
        checksum: studentFile.checksum,
        retentionUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    // Elevlag med revision og analysejob, som sletningen skal omfatte (ADR 0007).
    await prisma.piece.create({ data: { id: retentionIds.piece, title: "Sletningsnoder", composer: "Test", createdById: retentionIds.teacher } });
    await prisma.pieceVersion.create({ data: { id: retentionIds.pieceVersion, pieceId: retentionIds.piece, version: 1, sourceKind: "MANUAL" } });
    await prisma.assignment.create({
      data: {
        id: retentionIds.assignment,
        relationshipId: retentionIds.relationship,
        pieceVersionId: retentionIds.pieceVersion,
        createdById: retentionIds.teacher,
        title: "Sletningslektie",
        scoreLayers: {
          create: (["TEACHER", "STUDENT"] as const).map((kind) => ({
            kind,
            basePieceVersionId: retentionIds.pieceVersion,
            currentRevision: 1,
            createdById: retentionIds.teacher,
            revisions: {
              create: {
                revision: 1,
                content: { schema: "pil.score-layer-content", version: 1, entries: [] },
                createdById: retentionIds.teacher,
              },
            },
          })),
        },
      },
    });
    const studentLayer = await prisma.scoreLayer.findFirstOrThrow({ where: { assignmentId: retentionIds.assignment, kind: "STUDENT" } });
    const studentRevision = await prisma.scoreLayerRevision.findFirstOrThrow({ where: { layerId: studentLayer.id, revision: 1 } });
    await prisma.audioAnalysisJob.create({
      data: {
        audioAssetId: studentAsset.id,
        basePieceVersionId: retentionIds.pieceVersion,
        studentScoreLayerRevisionId: studentRevision.id,
      },
    });

    await prisma.user.create({ data: { id: purgeUserIds.teacher, displayName: "Purge-l\u00e6rer", email: purgeEmails.teacher } });
    await prisma.user.create({ data: { id: purgeUserIds.student, displayName: "Purge-elev", email: purgeEmails.student } });
    await prisma.teachingRelationship.create({
      data: { id: purgeUserIds.relationship, teacherId: purgeUserIds.teacher, studentId: purgeUserIds.student, status: "ACTIVE" },
    });
    const expiredFile = await storage.put(Buffer.from("udloebet-optagelse"));
    const expiredAsset = await prisma.audioAsset.create({
      data: {
        kind: "STUDENT_RECORDING",
        uploaderId: purgeUserIds.student,
        format: "audio/webm",
        storageKey: expiredFile.key,
        checksum: expiredFile.checksum,
        retentionUntil: new Date(Date.now() - 24 * 60 * 60 * 1000),
      },
    });

    // To lektier til purge-scenariet: udløbet elevlag, beholdt elevlag og
    // udløbet lærerlag – kun det udløbne elevlag må slettes (ADR 0007).
    for (const assignmentId of [purgeUserIds.expiredAssignment, purgeUserIds.keptAssignment]) {
      await prisma.assignment.create({
        data: {
          id: assignmentId,
          relationshipId: purgeUserIds.relationship,
          pieceVersionId: retentionIds.pieceVersion,
          createdById: purgeUserIds.teacher,
          title: assignmentId === purgeUserIds.expiredAssignment ? "Udløbet lektie" : "Beholdt lektie",
          scoreLayers: {
            create: [
              {
                kind: "TEACHER" as const,
                basePieceVersionId: retentionIds.pieceVersion,
                currentRevision: 1,
                createdById: purgeUserIds.teacher,
                retentionUntil: new Date(Date.now() - 24 * 60 * 60 * 1000),
                revisions: {
                  create: {
                    revision: 1,
                    content: { schema: "pil.score-layer-content", version: 1, entries: [] },
                    createdById: purgeUserIds.teacher,
                  },
                },
              },
              {
                kind: "STUDENT" as const,
                basePieceVersionId: retentionIds.pieceVersion,
                currentRevision: 1,
                createdById: purgeUserIds.teacher,
                retentionUntil: assignmentId === purgeUserIds.expiredAssignment
                  ? new Date(Date.now() - 24 * 60 * 60 * 1000)
                  : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                revisions: {
                  create: {
                    revision: 1,
                    content: { schema: "pil.score-layer-content", version: 1, entries: [] },
                    createdById: purgeUserIds.teacher,
                  },
                },
              },
            ],
          },
        },
      });
    }

    const app = await buildServer({ prisma, audioStorage: storage });
    const studentToken = await login(app, retentionEmails.student);

    const deleted = await app.inject({ method: "DELETE", url: "/me", headers: { authorization: `Bearer ${studentToken}` } });
    assert.equal(deleted.statusCode, 200);
    assert.equal(deleted.json().status, "DELETED");

    const anonymized = await prisma.user.findUnique({ where: { id: retentionIds.student } });
    assert.equal(anonymized?.status, "DELETED");
    assert.equal(anonymized?.email, null);
    assert.equal(anonymized?.displayName, null);

    const ended = await prisma.teachingRelationship.findUniqueOrThrow({ where: { id: retentionIds.relationship } });
    assert.equal(ended.status, "ENDED");
    assert.ok(ended.endsAt);

    await prisma.teacherLessonRecord.create({
      data: {
        id: journalIds.expired,
        relationshipId: retentionIds.relationship,
        lessonDate: new Date("2025-01-15T12:00:00.000Z"),
        summary: "Privat journalpost som skal udløbe",
      },
    });
    await prisma.teacherLessonRecord.create({
      data: {
        id: journalIds.retained,
        relationshipId: purgeUserIds.relationship,
        lessonDate: new Date("2026-01-15T12:00:00.000Z"),
        summary: "Privat journalpost i aktiv relation",
      },
    });

    assert.equal(await prisma.studentNote.count({ where: { studentId: retentionIds.student } }), 0);
    assert.equal(await prisma.empiricalEvent.count({ where: { studentRef: retentionIds.student } }), 0);
    assert.equal(await prisma.audioAsset.count({ where: { uploaderId: retentionIds.student } }), 0);
    const queuedDeletion = await prisma.storageDeletionJob.findUnique({ where: { storageKey: studentFile.key } });
    assert.equal(queuedDeletion?.status, "PENDING");

    const deletionResult = await processStorageDeletionJobs(prisma as never, storage, {
      workerId: "account-deletion-db-test",
    });
    assert.deepEqual(deletionResult, { completed: 1, retried: 0 });
    const completedDeletion = await prisma.storageDeletionJob.findUnique({ where: { storageKey: studentFile.key } });
    assert.equal(completedDeletion?.status, "COMPLETED");
    assert.ok(completedDeletion?.completedAt);
    await assert.rejects(() => storage.get(studentFile.key));

    // Elevlaget (og dets revisioner/forslag) er slettet med kontoen;
    // underviserens lærerlag er bevaret (ADR 0007).
    assert.equal(await prisma.scoreLayer.count({ where: { assignmentId: retentionIds.assignment, kind: "STUDENT" } }), 0);
    assert.equal(await prisma.scoreLayer.count({ where: { assignmentId: retentionIds.assignment, kind: "TEACHER" } }), 1);
    assert.equal(await prisma.audioAnalysisJob.count({ where: { studentScoreLayerRevisionId: studentRevision.id } }), 0);

    const audit = await prisma.auditEvent.findFirst({ where: { actorId: retentionIds.student, action: "user.deleted" } });
    assert.ok(audit);

    const stale = await app.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${studentToken}` } });
    assert.equal(stale.statusCode, 401);
    const relogin = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: retentionEmails.student } });
    assert.equal(relogin.statusCode, 404);

    await app.close();

    const purged = await purgeExpiredAudioAssets(prisma, storage);
    assert.ok(purged >= 1);
    assert.equal(await prisma.audioAsset.count({ where: { id: expiredAsset.id } }), 0);
    await assert.rejects(() => storage.get(expiredFile.key));

    const purgedLayers = await purgeExpiredStudentScoreLayers(prisma);
    assert.ok(purgedLayers >= 1);
    assert.equal(await prisma.scoreLayer.count({ where: { assignmentId: purgeUserIds.expiredAssignment, kind: "STUDENT" } }), 0);
    assert.equal(await prisma.scoreLayer.count({ where: { assignmentId: purgeUserIds.expiredAssignment, kind: "TEACHER" } }), 1);
    assert.equal(await prisma.scoreLayer.count({ where: { assignmentId: purgeUserIds.keptAssignment, kind: "STUDENT" } }), 1);

    const purgedJournal = await purgeExpiredTeacherLessonRecords(
      prisma,
      365,
      new Date(Date.now() + 366 * 24 * 60 * 60 * 1000),
    );
    assert.ok(purgedJournal >= 1);
    assert.equal(await prisma.teacherLessonRecord.count({ where: { id: journalIds.expired } }), 0);
    assert.equal(await prisma.teacherLessonRecord.count({ where: { id: journalIds.retained } }), 1);
    const retentionAudit = await prisma.auditEvent.findFirst({
      where: { action: "teacher_lesson_record.retention_purged", resourceId: journalIds.expired },
    });
    assert.ok(retentionAudit);
    assert.deepEqual(retentionAudit.metadata, { relationshipId: retentionIds.relationship });
    assert.equal(JSON.stringify(retentionAudit.metadata).includes("Privat journalpost"), false);
  } finally {
    await cleanup();
    await prisma.$disconnect();
    await rm(storageDir, { recursive: true, force: true });
  }
});

test("kontosletning: verificeret nuværende adfærd for modeller uden explicit sletning", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  const ids = {
    teacher: "d1111111-1111-4111-8111-111111111111",
    student: "d2222222-2222-4222-8222-222222222222",
    organization: "d4444444-4444-4444-8444-444444444444",
    relationship: "d3333333-3333-4333-8333-333333333333",
    piece: "d5555555-5555-4555-8555-555555555501",
    pieceVersion: "d5555555-5555-4555-8555-555555555502",
    assignment: "d5555555-5555-4555-8555-555555555503",
    session: "d6666666-6666-4666-8666-666666666601",
    feedback: "d6666666-6666-4666-8666-666666666602",
    note: "d6666666-6666-4666-8666-666666666603",
    journal: "d6666666-6666-4666-8666-666666666604",
    thread: "d7777777-7777-4777-8777-777777777701",
    message: "d7777777-7777-4777-8777-777777777702",
    studentNote: "d6666666-6666-4666-8666-666666666605",
    step: "d6666666-6666-4666-8666-666666666606",
    profile: "d6666666-6666-4666-8666-666666666607",
    evidence: "d6666666-6666-4666-8666-666666666608",
    decision: "d6666666-6666-4666-8666-666666666609",
    assessment: "d6666666-6666-4666-8666-666666666610",
    area: "d6666666-6666-4666-8666-666666666611",
    goal: "d6666666-6666-4666-8666-666666666612",
    areaProgress: "d6666666-6666-4666-8666-666666666613",
    invitationSent: "d6666666-6666-4666-8666-666666666614",
    invitationReceived: "d6666666-6666-4666-8666-666666666615",
    externalIdentity: "d6666666-6666-4666-8666-666666666616",
  };
  const userIds = [ids.teacher, ids.student];
  const emails = { teacher: "lifecycle-teacher@test.test", student: "lifecycle-student@test.test" };

  const cleanup = async () => {
    await prisma.externalIdentity.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.organizationInvitationEmailOutbox.deleteMany({ where: { invitationId: { in: [ids.invitationSent, ids.invitationReceived] } } });
    await prisma.organizationInvitation.deleteMany({ where: { id: { in: [ids.invitationSent, ids.invitationReceived] } } });
    await prisma.studentAreaProgress.deleteMany({ where: { id: ids.areaProgress } });
    await prisma.teacherProgressDecision.deleteMany({ where: { id: ids.decision } });
    await prisma.aiProgressAssessment.deleteMany({ where: { id: ids.assessment } });
    await prisma.progressEvidence.deleteMany({ where: { id: ids.evidence } });
    await prisma.studentLevelProfile.deleteMany({ where: { id: ids.profile } });
    await prisma.levelGoal.deleteMany({ where: { id: ids.goal } });
    await prisma.levelArea.deleteMany({ where: { id: ids.area } });
    await prisma.stepProgress.deleteMany({ where: { sessionId: ids.session } });
    await prisma.practiceStep.deleteMany({ where: { id: ids.step } });
    await prisma.message.deleteMany({ where: { threadId: ids.thread } });
    await prisma.messageThread.deleteMany({ where: { id: ids.thread } });
    await prisma.feedback.deleteMany({ where: { id: ids.feedback } });
    await prisma.teacherNote.deleteMany({ where: { id: ids.note } });
    await prisma.teacherLessonRecord.deleteMany({ where: { id: ids.journal } });
    await prisma.practiceSession.deleteMany({ where: { id: ids.session } });
    await prisma.membership.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.organization.deleteMany({ where: { id: ids.organization } });
    await prisma.assignment.deleteMany({ where: { id: ids.assignment } });
    await prisma.pieceVersion.deleteMany({ where: { id: ids.pieceVersion } });
    await prisma.piece.deleteMany({ where: { id: ids.piece } });
    await prisma.studentNote.deleteMany({ where: { id: ids.studentNote } });
    await prisma.teachingRelationship.deleteMany({ where: { id: ids.relationship } });
    await prisma.auditEvent.deleteMany({
      where: { OR: [{ actorId: { in: userIds } }, { resourceId: { in: Object.values(ids) } }] },
    });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  };

  try {
    await cleanup();
    await prisma.user.create({ data: { id: ids.teacher, displayName: "Livscykluslærer", email: emails.teacher } });
    await prisma.user.create({ data: { id: ids.student, displayName: "Livscykluselev", email: emails.student } });
    await prisma.externalIdentity.create({
      data: { id: ids.externalIdentity, userId: ids.student, issuer: "lifecycle-issuer", subject: "lifecycle-subject" },
    });
    await prisma.organization.create({ data: { id: ids.organization, name: "Livscyklus Musikskole", kind: "MUSIC_SCHOOL" } });
    await prisma.membership.create({
      data: { userId: ids.student, organizationId: ids.organization, role: "STUDENT" },
    });
    const invitationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await prisma.organizationInvitation.create({
      data: { id: ids.invitationSent, organizationId: ids.organization, inviterId: ids.student, email: "invited-by-student@test.test", role: "STUDENT", tokenHash: "lifecycle-invitation-sent-hash", expiresAt: invitationExpiresAt },
    });
    await prisma.organizationInvitationEmailOutbox.create({
      data: { invitationId: ids.invitationSent, tokenCiphertext: "sent-token-ciphertext" },
    });
    await prisma.organizationInvitation.create({
      data: { id: ids.invitationReceived, organizationId: ids.organization, inviterId: ids.teacher, email: emails.student, role: "STUDENT", tokenHash: "lifecycle-invitation-received-hash", expiresAt: invitationExpiresAt },
    });
    await prisma.organizationInvitationEmailOutbox.create({
      data: { invitationId: ids.invitationReceived, tokenCiphertext: "received-token-ciphertext" },
    });
    await prisma.teachingRelationship.create({
      data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
    });
    await prisma.piece.create({ data: { id: ids.piece, title: "Livscyklusnoder", composer: "Test", createdById: ids.teacher } });
    await prisma.pieceVersion.create({ data: { id: ids.pieceVersion, pieceId: ids.piece, version: 1, sourceKind: "MANUAL" } });
    await prisma.assignment.create({
      data: { id: ids.assignment, relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, createdById: ids.teacher, title: "Livscykluslektie" },
    });
    await prisma.practiceSession.create({
      data: { id: ids.session, assignmentId: ids.assignment, studentId: ids.student, reflection: "Privat refleksion før sletning" },
    });
    await prisma.practiceStep.create({
      data: { id: ids.step, assignmentId: ids.assignment, position: 1, title: "Trin 1" },
    });
    await prisma.stepProgress.create({
      data: { sessionId: ids.session, stepId: ids.step, completed: true },
    });
    await prisma.feedback.create({
      data: {
        id: ids.feedback,
        studentId: ids.student,
        createdById: ids.teacher,
        assignmentId: ids.assignment,
        content: "Lærers feedback før sletning",
        source: "TEACHER",
        status: "SHARED",
      },
    });
    await prisma.teacherNote.create({ data: { id: ids.note, relationshipId: ids.relationship, content: "Privat undervisernote" } });
    await prisma.teacherLessonRecord.create({
      data: { id: ids.journal, relationshipId: ids.relationship, lessonDate: new Date(), summary: "Privat journalpost" },
    });
    await prisma.messageThread.create({ data: { id: ids.thread, teacherId: ids.teacher, studentId: ids.student } });
    await prisma.message.create({ data: { id: ids.message, threadId: ids.thread, senderId: ids.teacher, body: "Privat besked" } });
    await prisma.studentNote.create({ data: { id: ids.studentNote, studentId: ids.student, content: "Elevnote der skal slettes" } });
    await prisma.levelArea.create({
      data: { id: ids.area, levelId: levelIdForNumber(1), code: "LIFECYCLE_AREA", title: "Livscyklusområde", position: 900 },
    });
    await prisma.levelGoal.create({
      data: { id: ids.goal, areaId: ids.area, code: "LIFECYCLE_GOAL", title: "Livscyklusmål", position: 900 },
    });
    await prisma.studentLevelProfile.create({
      data: { id: ids.profile, studentId: ids.student, currentLevelId: levelIdForNumber(1), targetLevelId: levelIdForNumber(2) },
    });
    await prisma.studentAreaProgress.create({
      data: { id: ids.areaProgress, profileId: ids.profile, areaId: ids.area, goalId: ids.goal, status: "IN_PROGRESS" },
    });
    await prisma.progressEvidence.create({
      data: { id: ids.evidence, profileId: ids.profile, studentId: ids.student, goalId: ids.goal, type: "PRACTICE_SESSION", description: "Progressionsevidens før sletning" },
    });
    await prisma.aiProgressAssessment.create({
      data: { id: ids.assessment, profileId: ids.profile, goalId: ids.goal, actorId: ids.teacher, recommendation: "NEEDS_REVIEW", rationale: "Vurdering før sletning", provider: "test" },
    });
    await prisma.teacherProgressDecision.create({
      data: { id: ids.decision, profileId: ids.profile, goalId: ids.goal, assessmentId: ids.assessment, teacherId: ids.teacher, decision: "APPROVE_GOAL", approvedStatus: "ACHIEVED", reason: "Lærerafgørelse før sletning" },
    });

    const app = await buildServer({ prisma });
    const studentToken = await login(app, emails.student);
    const deleted = await app.inject({ method: "DELETE", url: "/me", headers: { authorization: `Bearer ${studentToken}` } });
    assert.equal(deleted.statusCode, 200);

    const anonymized = await prisma.user.findUnique({ where: { id: ids.student } });
    assert.equal(anonymized?.status, "DELETED");
    assert.equal(anonymized?.displayName, null);
    assert.equal(anonymized?.email, null);
    assert.equal(anonymized?.role, "STUDENT");
    assert.ok(anonymized?.createdAt);
    assert.ok(anonymized?.updatedAt);
    const endedRelationship = await prisma.teachingRelationship.findUniqueOrThrow({ where: { id: ids.relationship } });
    assert.equal(endedRelationship.status, "ENDED");
    assert.equal(endedRelationship.teacherId, ids.teacher);
    assert.equal(endedRelationship.studentId, ids.student);
    assert.equal(await prisma.studentNote.count({ where: { id: ids.studentNote } }), 0);
    // Eksterne identiteter slettes med kontoen (draft afventer godkendelse).
    assert.equal(await prisma.externalIdentity.count({ where: { id: ids.externalIdentity } }), 0);
    const deletionAudit = await prisma.auditEvent.findFirst({
      where: { action: "user.deleted", actorId: ids.student, resource: "User", resourceId: ids.student },
    });
    assert.ok(deletionAudit); // Nuværende adfærd: audit-id'er bevares; minimering afventer godkendelse.

    // Øvesessioner, refleksioner og trin-status slettes med kontoen (cascade på StepProgress).
    // Implementeringen er et draft, der afventer den dataansvarliges godkendelse
    // af sletningsmuligheden (se docs/gdpr/kontosletning-beslutningsoplaeg.md).
    assert.equal(await prisma.practiceSession.count({ where: { id: ids.session } }), 0);
    assert.equal(await prisma.stepProgress.count({ where: { sessionId: ids.session } }), 0);
    // Feedback slettes, hvor eleven eller forfatteren er den slettede bruger (draft afventer godkendelse).
    assert.equal(await prisma.feedback.count({ where: { id: ids.feedback } }), 0);
    // Undervisernoter slettes i relationer, hvor brugeren er lærer eller elev (draft afventer godkendelse).
    assert.equal(await prisma.teacherNote.count({ where: { id: ids.note } }), 0);
    // Aktive medlemskaber deaktiveres, mens organisationsrækken bevares (draft afventer godkendelse).
    assert.equal(await prisma.membership.count({ where: { userId: ids.student, active: true } }), 0);
    assert.equal(await prisma.membership.count({ where: { userId: ids.student } }), 1);
    // Invitationer sendt af eller adresseret til brugeren slettes med mail-outbox (draft afventer godkendelse).
    assert.equal(await prisma.organizationInvitation.count({ where: { id: ids.invitationSent } }), 0);
    assert.equal(await prisma.organizationInvitation.count({ where: { id: ids.invitationReceived } }), 0);
    assert.equal(await prisma.organizationInvitationEmailOutbox.count({ where: { invitationId: { in: [ids.invitationSent, ids.invitationReceived] } } }), 0);
    // Samtaler og beskeder slettes, når brugeren er lærer eller elev (draft afventer godkendelse).
    assert.equal(await prisma.messageThread.count({ where: { id: ids.thread } }), 0);
    assert.equal(await prisma.message.count({ where: { id: ids.message } }), 0);
    // Elevens profil og tilknyttet progression slettes via cascading (draft afventer godkendelse).
    assert.equal(await prisma.studentLevelProfile.count({ where: { id: ids.profile } }), 0);
    assert.equal(await prisma.studentAreaProgress.count({ where: { id: ids.areaProgress } }), 0);
    assert.equal(await prisma.progressEvidence.count({ where: { id: ids.evidence } }), 0);
    assert.equal(await prisma.aiProgressAssessment.count({ where: { id: ids.assessment } }), 0);
    assert.equal(await prisma.teacherProgressDecision.count({ where: { id: ids.decision } }), 0);

    // Verificeret nuværende adfærd for modeller uden explicit sletningsregel.
    // Hver række markerer et åbent spørgsmål til den dataansvarlige – ikke en
    // godkendt retentionpolitik (se docs/audits/account-deletion-data-lifecycle-matrix.md).
    assert.equal(await prisma.teacherLessonRecord.count({ where: { id: ids.journal } }), 1); // retention-worker: 365 dage efter relations ophør

    await app.close();
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
});

test("storage deletion outbox retries after storage failure against a real database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const { rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const storageDir = path.join(os.tmpdir(), `pil-outbox-retry-${Date.now()}`);
  const storage = createLocalSourceStorage(storageDir);
  const prisma = new PrismaClient();
  const userId = "d8888888-8888-4888-8888-888888888888";
  const email = "outbox-retry@test.test";

  const cleanup = async () => {
    const assets = await prisma.audioAsset.findMany({ where: { uploaderId: userId }, select: { id: true, storageKey: true } });
    await prisma.storageDeletionJob.deleteMany({ where: { storageKey: { in: assets.map((asset) => asset.storageKey).filter((key): key is string => key !== null) } } });
    await prisma.audioAsset.deleteMany({ where: { uploaderId: userId } });
    await prisma.auditEvent.deleteMany({ where: { actorId: userId } });
    await prisma.user.deleteMany({ where: { id: userId } });
  };

  try {
    await cleanup();
    await prisma.user.create({ data: { id: userId, displayName: "Outbox-elev", email } });
    const file = await storage.put(Buffer.from("outbox-retry-audio"));
    await prisma.audioAsset.create({
      data: {
        kind: "STUDENT_RECORDING",
        uploaderId: userId,
        format: "audio/webm",
        storageKey: file.key,
        checksum: file.checksum,
        retentionUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    const app = await buildServer({ prisma, audioStorage: storage });
    const token = await login(app, email);
    const deleted = await app.inject({ method: "DELETE", url: "/me", headers: { authorization: `Bearer ${token}` } });
    assert.equal(deleted.statusCode, 200);
    const queued = await prisma.storageDeletionJob.findUnique({ where: { storageKey: file.key } });
    assert.equal(queued?.status, "PENDING");
    await app.close();

    const failingStorage = {
      ...storage,
      remove: async () => {
        throw new Error("storage nedbrud");
      },
    };
    const failedRun = await processStorageDeletionJobs(prisma as never, failingStorage, { workerId: "outbox-retry-test" });
    assert.deepEqual(failedRun, { completed: 0, retried: 1 });
    const failedJob = await prisma.storageDeletionJob.findUniqueOrThrow({ where: { storageKey: file.key } });
    assert.equal(failedJob.status, "FAILED");
    assert.match(failedJob.lastError ?? "", /storage nedbrud/);
    assert.ok(failedJob.nextAttemptAt && failedJob.nextAttemptAt > new Date());
    await storage.get(file.key); // objektet er bevaret, så retry kan gennemføres

    // Næste kørsel efter backoff-genstand: fejlen er rettet, og objektet slettes.
    const retryRun = await processStorageDeletionJobs(prisma as never, storage, {
      workerId: "outbox-retry-test",
      now: new Date(Date.now() + 60_000),
    });
    assert.deepEqual(retryRun, { completed: 1, retried: 0 });
    const completedJob = await prisma.storageDeletionJob.findUniqueOrThrow({ where: { storageKey: file.key } });
    assert.equal(completedJob.status, "COMPLETED");
    assert.ok(completedJob.completedAt);
    await assert.rejects(() => storage.get(file.key));
  } finally {
    await cleanup();
    await prisma.$disconnect();
    await rm(storageDir, { recursive: true, force: true });
  }
});

test("nodeupload, struktur og passageankre fungerer mod en rigtig database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const { rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const storageDir = path.join(os.tmpdir(), `pil-score-test-${Date.now()}`);
  const storage = createLocalSourceStorage(storageDir);
  const prisma = new PrismaClient();

  const scoreIds = {
    teacher: "e1111111-1111-4111-8111-111111111111",
    student: "e2222222-2222-4222-8222-222222222222",
    relationship: "e3333333-3333-4333-8333-333333333333",
    piece: "e4444444-4444-4444-8444-444444444444",
    pieceVersion: "e4545454-e545-4e45-8e45-e45454545454",
  };
  const scoreEmails = {
    teacher: "score-teacher@test.test",
    student: "score-student@test.test",
  };

  const cleanup = async () => {
    await prisma.auditEvent.deleteMany({ where: { actorId: { in: [scoreIds.teacher, scoreIds.student] } } });
    const assignments = await prisma.assignment.findMany({
      where: { pieceVersionId: scoreIds.pieceVersion },
      select: { id: true },
    });
    const assignmentIds = assignments.map((assignment) => assignment.id);
    if (assignmentIds.length > 0) {
      const audioAssets = await prisma.audioAsset.findMany({
        where: { assignmentId: { in: assignmentIds } },
        select: { id: true },
      });
      await prisma.audioAnalysisJob.deleteMany({
        where: { audioAssetId: { in: audioAssets.map((asset) => asset.id) } },
      });
      await prisma.audioAsset.deleteMany({ where: { id: { in: audioAssets.map((asset) => asset.id) } } });
    }
    await prisma.assignment.deleteMany({ where: { pieceVersionId: scoreIds.pieceVersion } });
    await prisma.musicStructure.deleteMany({ where: { pieceVersionId: scoreIds.pieceVersion } });
    await prisma.sourceAsset.deleteMany({ where: { pieceVersionId: scoreIds.pieceVersion } });
    await prisma.pieceVersion.deleteMany({ where: { id: scoreIds.pieceVersion } });
    await prisma.piece.deleteMany({ where: { id: scoreIds.piece } });
    await prisma.teachingRelationship.deleteMany({ where: { id: scoreIds.relationship } });
    await prisma.user.deleteMany({ where: { id: { in: [scoreIds.teacher, scoreIds.student] } } });
  };

  try {
    await cleanup();

    await prisma.user.create({ data: { id: scoreIds.teacher, displayName: "Node l\u00e6rer", email: scoreEmails.teacher } });
    await prisma.user.create({ data: { id: scoreIds.student, displayName: "Node elev", email: scoreEmails.student } });
    await prisma.teachingRelationship.create({
      data: { id: scoreIds.relationship, teacherId: scoreIds.teacher, studentId: scoreIds.student, status: "ACTIVE" },
    });
    await prisma.piece.create({ data: { id: scoreIds.piece, title: "Nodescore", composer: "Test", createdById: scoreIds.teacher } });
    await prisma.pieceVersion.create({
      data: { id: scoreIds.pieceVersion, pieceId: scoreIds.piece, version: 1, sourceKind: "MANUAL" },
    });

    const app = await buildServer({ prisma, sourceStorage: storage });
    const teacherToken = await login(app, scoreEmails.teacher);

    const scoreXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1"><attributes><divisions>1</divisions></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice></note>
    </measure>
    <measure number="2">
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`;

    const upload = await app.inject({
      method: "POST",
      url: `/piece-versions/${scoreIds.pieceVersion}/score`,
      headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/octet-stream" },
      payload: Buffer.from(scoreXml, "utf-8"),
    });
    assert.equal(upload.statusCode, 201);
    assert.equal(upload.json().sourceKind, "MUSICXML");
    assert.equal(upload.json().measures, 2);

    const sourceAssets = await prisma.sourceAsset.findMany({ where: { pieceVersionId: scoreIds.pieceVersion } });
    assert.equal(sourceAssets.length, 1);
    assert.equal(sourceAssets[0].kind, "MUSICXML");
    assert.ok(sourceAssets[0].storageKey);
    const structureRow = await prisma.musicStructure.findUniqueOrThrow({ where: { pieceVersionId: scoreIds.pieceVersion } });
    const structureMeasures = structureRow.measures as { id: string }[];
    assert.equal(structureMeasures.length, 2);

    const download = await app.inject({
      method: "GET",
      url: `/piece-versions/${scoreIds.pieceVersion}/score`,
      headers: { authorization: `Bearer ${teacherToken}` },
    });
    assert.equal(download.statusCode, 200);
    assert.ok(download.body.includes("score-partwise"));

    const anchorFor = (start: string, end?: string) => ({
      schema: "pil.musical-anchor",
      version: 1,
      pieceVersionId: scoreIds.pieceVersion,
      selection: end
        ? { type: "range", start: { measureId: start }, end: { measureId: end } }
        : { type: "point", start: { measureId: start } },
    });

    const created = await app.inject({
      method: "POST",
      url: "/assignments",
      headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
      payload: {
        relationshipId: scoreIds.relationship,
        pieceVersionId: scoreIds.pieceVersion,
        title: "Nodelektie med anker",
        passages: [{ anchor: anchorFor(structureMeasures[0].id, structureMeasures[1].id) }],
        steps: [{ title: "\u00d8v begge takter", anchor: anchorFor(structureMeasures[0].id) }],
      },
    });
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().passages.length, 1);

    const rejected = await app.inject({
      method: "POST",
      url: "/assignments",
      headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
      payload: {
        relationshipId: scoreIds.relationship,
        pieceVersionId: scoreIds.pieceVersion,
        title: "Ugyldigt anker",
        passages: [{ anchor: { measure: 1 } }],
      },
    });
    assert.equal(rejected.statusCode, 400);

    await app.close();
  } finally {
    await cleanup();
    await prisma.$disconnect();
    await rm(storageDir, { recursive: true, force: true });
  }
});

test("magic link-login fungerer mod en rigtig database", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();

  const magicIds = {
    teacher: "90909090-9090-4909-8909-909090909090",
  };
  const magicEmail = "magic-teacher@test.test";

  const cleanup = async () => {
    await prisma.loginToken.deleteMany({ where: { userId: magicIds.teacher } });
    await prisma.user.deleteMany({ where: { id: magicIds.teacher } });
  };

  try {
    await cleanup();

    await prisma.user.create({ data: { id: magicIds.teacher, displayName: "Magisk lærer", email: magicEmail } });
    const delivered: string[] = [];
    const app = await buildServer({
      prisma,
      mailer: { async sendMail(input) { delivered.push(input.text); return true; } },
    });

    const request = await app.inject({ method: "POST", url: "/auth/magic-link", payload: { email: magicEmail } });
    assert.equal(request.statusCode, 202);
    assert.deepEqual(request.json(), { status: "accepted" });
    const link = delivered[0].split(/\s+/).find((part) => part.includes("/login/magisk?token="));
    assert.ok(link);
    const token = new URL(link).searchParams.get("token") as string;

    const tokenRow = await prisma.loginToken.findFirst({ where: { userId: magicIds.teacher } });
    assert.ok(tokenRow);
    assert.notEqual(tokenRow.tokenHash, token);
    assert.equal(tokenRow.usedAt, null);

    const verify = await app.inject({ method: "POST", url: "/auth/magic-link/verify", payload: { token } });
    assert.equal(verify.statusCode, 200);
    assert.equal(verify.json().user.email, magicEmail);
    const cookie = (verify.headers["set-cookie"] as string).split(";")[0];

    const me = await app.inject({ method: "GET", url: "/me", headers: { cookie } });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().user.id, magicIds.teacher);

    const reuse = await app.inject({ method: "POST", url: "/auth/magic-link/verify", payload: { token } });
    assert.equal(reuse.statusCode, 401);

    await cleanup();
    await app.close();
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
});

test("et underviserskifte nulstiller ikke elevens progression", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  const app = await buildServer({ prisma });

  // Ryd rester fra tidligere fejlede kørsler i en delt database.
  await prisma.studentAreaProgress.deleteMany({ where: { goal: { code: { startsWith: "SKIFTE-SK-" } } } });
  await prisma.levelGoal.deleteMany({ where: { code: { startsWith: "SKIFTE-SK-" } } });
  await prisma.teachingRelationship.deleteMany({
    where: {
      OR: [
        { student: { email: { startsWith: "skifte-elev-" } } },
        { teacher: { email: { startsWith: "laerer-b-" } } },
      ],
    },
  });
  await prisma.studentLevelProfile.deleteMany({ where: { student: { email: { startsWith: "skifte-elev-" } } } });
  await prisma.user.deleteMany({
    where: {
      OR: [{ email: { startsWith: "skifte-elev-" } }, { email: { startsWith: "laerer-b-" } }],
    },
  });

  const levelOneId = levelIdForNumber(1);
  for (const number of [1, 2, 3]) {
    await prisma.pianoLevel.upsert({
      where: { number },
      update: {},
      create: { id: levelIdForNumber(number), number, title: `Niveau ${number}`, description: "Test" },
    });
  }

  const stamp = Date.now();
  const teacherBId = "87777777-7777-4777-8777-777777777777";
  const teacherBEmail = `laerer-b-${stamp}@test.test`;
  await prisma.user.upsert({
    where: { id: teacherBId },
    update: { email: teacherBEmail },
    create: { id: teacherBId, displayName: "Anden Underviser", email: teacherBEmail },
  });

  const teacherAToken = await login(app, emails.teacher);
  const teacherBToken = await login(app, teacherBEmail);

  const studentEmail = `skifte-elev-${stamp}@test.test`;
  const invite = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherAToken}` },
    payload: { studentEmail, studentName: "Skifteelev" },
  });
  assert.equal(invite.statusCode, 201);
  const studentId = invite.json().student.id as string;
  const firstRelationshipId = invite.json().id as string;
  const studentToken = await login(app, studentEmail);

  const accepted = await app.inject({
    method: "POST",
    url: `/relationships/${firstRelationshipId}/accept`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.json().progressionProfile.currentLevel.number, 1);

  const retargeted = await app.inject({
    method: "PUT",
    url: `/teacher/students/${studentId}/progression-profile`,
    headers: { authorization: `Bearer ${teacherAToken}` },
    payload: { targetLevelNumber: 3 },
  });
  assert.equal(retargeted.statusCode, 200);

  const area = await prisma.levelArea.findFirstOrThrow({ where: { levelId: levelOneId, code: "SCALES_TECHNIQUE" } });
  const goal = await prisma.levelGoal.upsert({
    where: { areaId_code: { areaId: area.id, code: `SKIFTE-SK-${stamp}` } },
    update: {},
    create: { areaId: area.id, code: `SKIFTE-SK-${stamp}`, title: "Skiftemål: spille C-dur skala", position: 980 },
  });
  const approved = await app.inject({
    method: "POST",
    url: `/teacher/students/${studentId}/progression-decisions`,
    headers: { authorization: `Bearer ${teacherAToken}` },
    payload: { decision: "APPROVE_GOAL", goalId: goal.id, approvedStatus: "ACHIEVED" },
  });
  assert.equal(approved.statusCode, 201);

  const ended = await app.inject({
    method: "POST",
    url: `/relationships/${firstRelationshipId}/end`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(ended.statusCode, 200);

  const secondInvite = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherBToken}` },
    payload: { studentEmail },
  });
  assert.equal(secondInvite.statusCode, 201);
  const secondRelationshipId = secondInvite.json().id as string;
  const reaccepted = await app.inject({
    method: "POST",
    url: `/relationships/${secondRelationshipId}/accept`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(reaccepted.statusCode, 200);
  assert.equal(reaccepted.json().progressionProfile.currentLevel.number, 1);
  assert.equal(reaccepted.json().progressionProfile.targetLevel.number, 3);

  const profile = await prisma.studentLevelProfile.findUniqueOrThrow({
    where: { studentId },
    include: { currentLevel: true, targetLevel: true },
  });
  assert.equal(profile.currentLevel.number, 1);
  assert.equal(profile.targetLevel.number, 3);
  const progress = await prisma.studentAreaProgress.findFirst({
    where: { profileId: profile.id, goalId: goal.id },
  });
  assert.equal(progress?.status, "ACHIEVED");

  const studentView = await app.inject({
    method: "GET",
    url: `/students/${studentId}/progression`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentView.statusCode, 200);
  assert.equal(studentView.json().progression.currentLevel.number, 1);

  const oldTeacherView = await app.inject({
    method: "GET",
    url: `/teacher/students/${studentId}/progression`,
    headers: { authorization: `Bearer ${teacherAToken}` },
  });
  assert.equal(oldTeacherView.statusCode, 403);

  const newTeacherView = await app.inject({
    method: "GET",
    url: `/teacher/students/${studentId}/progression`,
    headers: { authorization: `Bearer ${teacherBToken}` },
  });
  assert.equal(newTeacherView.statusCode, 200);

  await prisma.studentAreaProgress.deleteMany({ where: { profileId: profile.id } });
  await prisma.progressEvidence.deleteMany({ where: { profileId: profile.id } });
  await prisma.teacherProgressDecision.deleteMany({ where: { profileId: profile.id } });
  await prisma.levelGoal.delete({ where: { id: goal.id } });
  await prisma.studentLevelProfile.deleteMany({ where: { studentId } });
  await prisma.teachingRelationship.deleteMany({ where: { id: { in: [firstRelationshipId, secondRelationshipId] } } });
  await prisma.user.delete({ where: { id: teacherBId } });
  await prisma.user.delete({ where: { id: studentId } });

  await app.close();
  await prisma.$disconnect();
});

test("elevens lektie- og øvehistorik overlever en afsluttet relation", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  const app = await buildServer({ prisma });

  // Ryd rester fra tidligere kørsler i en delt database.
  await prisma.practiceSession.deleteMany({ where: { student: { email: { startsWith: "historik-elev-" } } } });
  await prisma.assignment.deleteMany({ where: { relationship: { student: { email: { startsWith: "historik-elev-" } } } } });
  await prisma.teachingRelationship.deleteMany({ where: { student: { email: { startsWith: "historik-elev-" } } } });
  await prisma.studentLevelProfile.deleteMany({ where: { student: { email: { startsWith: "historik-elev-" } } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: "historik-elev-" } } });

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

  const teacherToken = await login(app, emails.teacher);

  const stamp = Date.now();
  const studentEmail = `historik-elev-${stamp}@test.test`;
  const invite = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail, studentName: "Historikelev" },
  });
  assert.equal(invite.statusCode, 201);
  const relationshipId = invite.json().id as string;
  const studentId = invite.json().student.id as string;
  const studentToken = await login(app, studentEmail);

  const accepted = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/accept`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(accepted.statusCode, 200);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId,
      pieceVersionId: ids.pieceVersion,
      title: "Historik-lektie",
      steps: [{ title: "Trin 1" }],
    },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const session = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId },
  });
  assert.equal(session.statusCode, 201);
  const sessionId = session.json().id as string;

  const ended = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/end`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(ended.statusCode, 200);

  const assignmentList = await app.inject({
    method: "GET",
    url: "/assignments",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(assignmentList.statusCode, 200);
  assert.ok(assignmentList.json().some((item: { id: string }) => item.id === assignmentId));

  const assignmentDetail = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(assignmentDetail.statusCode, 200);

  const teacherDetailView = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherDetailView.statusCode, 404);

  const teacherListView = await app.inject({
    method: "GET",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.ok(!teacherListView.json().some((item: { id: string }) => item.id === assignmentId));

  const sessionList = await app.inject({
    method: "GET",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(sessionList.statusCode, 200);
  assert.ok(sessionList.json().some((item: { id: string }) => item.id === sessionId));

  const teacherSessionList = await app.inject({
    method: "GET",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.ok(!teacherSessionList.json().some((item: { id: string }) => item.id === sessionId));

  const sessionUpdate = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { reflection: "Refleksion efter relationens afslutning" },
  });
  assert.equal(sessionUpdate.statusCode, 409);

  await prisma.practiceSession.deleteMany({ where: { studentId } });
  await prisma.assignment.deleteMany({ where: { relationshipId } });
  await prisma.studentLevelProfile.deleteMany({ where: { studentId } });
  await prisma.teachingRelationship.deleteMany({ where: { id: relationshipId } });
  await prisma.user.delete({ where: { id: studentId } });

  await app.close();
  await prisma.$disconnect();
});

test("elevgodkendt historikadgang: anmodning, godkendelse og tilbagekaldelse", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();
  const app = await buildServer({ prisma });

  // Ryd rester fra tidligere kørsler i en delt database.
  const preCleanup = async () => {
    await prisma.accessGrant.deleteMany({
      where: {
        OR: [
          { student: { email: { startsWith: "adgang-elev-" } } },
          { teacher: { email: { startsWith: "laerer-c-" } } },
        ],
      },
    });
    await prisma.practiceSession.deleteMany({ where: { student: { email: { startsWith: "adgang-elev-" } } } });
    await prisma.assignment.deleteMany({ where: { relationship: { student: { email: { startsWith: "adgang-elev-" } } } } });
    await prisma.teachingRelationship.deleteMany({
      where: {
        OR: [
          { student: { email: { startsWith: "adgang-elev-" } } },
          { teacher: { email: { startsWith: "laerer-c-" } } },
        ],
      },
    });
    await prisma.studentLevelProfile.deleteMany({ where: { student: { email: { startsWith: "adgang-elev-" } } } });
    await prisma.user.deleteMany({
      where: {
        OR: [{ email: { startsWith: "adgang-elev-" } }, { email: { startsWith: "laerer-c-" } }],
      },
    });
  };
  await preCleanup();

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

  const teacherToken = await login(app, emails.teacher);

  const stamp = Date.now();
  const teacherBId = "87888888-8888-4788-8788-888888888888";
  const teacherBEmail = `laerer-c-${stamp}@test.test`;
  await prisma.user.upsert({
    where: { id: teacherBId },
    update: { email: teacherBEmail },
    create: { id: teacherBId, displayName: "Tredje Underviser", email: teacherBEmail },
  });
  const teacherBToken = await login(app, teacherBEmail);

  const studentEmail = `adgang-elev-${stamp}@test.test`;
  const invite = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail, studentName: "Adgangselev" },
  });
  assert.equal(invite.statusCode, 201);
  const firstRelationshipId = invite.json().id as string;
  const studentId = invite.json().student.id as string;
  const studentToken = await login(app, studentEmail);

  const accepted = await app.inject({
    method: "POST",
    url: `/relationships/${firstRelationshipId}/accept`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(accepted.statusCode, 200);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: firstRelationshipId,
      pieceVersionId: ids.pieceVersion,
      title: "Adgang-lektie",
      steps: [{ title: "Trin 1" }],
    },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const session = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId },
  });
  assert.equal(session.statusCode, 201);
  const sessionId = session.json().id as string;

  const ended = await app.inject({
    method: "POST",
    url: `/relationships/${firstRelationshipId}/end`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(ended.statusCode, 200);

  const secondInvite = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherBToken}` },
    payload: { studentEmail },
  });
  assert.equal(secondInvite.statusCode, 201);
  const secondRelationshipId = secondInvite.json().id as string;
  const reaccepted = await app.inject({
    method: "POST",
    url: `/relationships/${secondRelationshipId}/accept`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(reaccepted.statusCode, 200);

  // Relationens aktivering opretter automatisk en PENDING-adgangsanmodning.
  const grants = await app.inject({
    method: "GET",
    url: "/access-grants",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(grants.statusCode, 200);
  const pendingGrant = grants.json().find(
    (grant: { teacher: { id: string }; status: string }) => grant.teacher.id === teacherBId && grant.status === "PENDING",
  );
  assert.ok(pendingGrant);

  // Uden godkendelse kan den nye underviser ikke se den gamle lektie.
  const listBefore = await app.inject({
    method: "GET",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherBToken}` },
  });
  assert.equal(listBefore.statusCode, 200);
  assert.ok(!listBefore.json().some((item: { id: string }) => item.id === assignmentId));
  const detailBefore = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherBToken}` },
  });
  // Underviser B er ikke deltager i den gamle relation og nægtes adgang.
  assert.equal(detailBefore.statusCode, 403);

  // Kun eleven kan godkende; en anden bruger får 404.
  const wrongApprove = await app.inject({
    method: "POST",
    url: `/access-grants/${pendingGrant.id}/approve`,
    headers: { authorization: `Bearer ${teacherBToken}` },
  });
  assert.equal(wrongApprove.statusCode, 404);

  const approve = await app.inject({
    method: "POST",
    url: `/access-grants/${pendingGrant.id}/approve`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(approve.statusCode, 200);
  assert.equal(approve.json().status, "GRANTED");

  // Efter godkendelse kan underviser B se lektien og øvesessionen.
  const listAfter = await app.inject({
    method: "GET",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherBToken}` },
  });
  assert.ok(listAfter.json().some((item: { id: string }) => item.id === assignmentId));
  const detailAfter = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherBToken}` },
  });
  assert.equal(detailAfter.statusCode, 200);
  const sessionListAfter = await app.inject({
    method: "GET",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${teacherBToken}` },
  });
  assert.ok(sessionListAfter.json().some((item: { id: string }) => item.id === sessionId));

  const grantedAudit = await prisma.auditEvent.findFirst({
    where: { action: "history_access.granted", resourceId: pendingGrant.id },
  });
  assert.ok(grantedAudit);

  // Eleven kan tilbagekalde adgangen, hvorefter underviseren mister adgang igen.
  const revoke = await app.inject({
    method: "POST",
    url: `/access-grants/${pendingGrant.id}/revoke`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(revoke.statusCode, 200);
  assert.equal(revoke.json().status, "REVOKED");

  const doubleApprove = await app.inject({
    method: "POST",
    url: `/access-grants/${pendingGrant.id}/approve`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(doubleApprove.statusCode, 409);

  const listRevoked = await app.inject({
    method: "GET",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherBToken}` },
  });
  assert.ok(!listRevoked.json().some((item: { id: string }) => item.id === assignmentId));
  const detailRevoked = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherBToken}` },
  });
  assert.equal(detailRevoked.statusCode, 403);

  const revokedAudit = await prisma.auditEvent.findFirst({
    where: { action: "history_access.revoked", resourceId: pendingGrant.id },
  });
  assert.ok(revokedAudit);

  await prisma.auditEvent.deleteMany({ where: { resourceId: pendingGrant.id } });
  await prisma.accessGrant.deleteMany({ where: { id: pendingGrant.id } });
  await prisma.practiceSession.deleteMany({ where: { studentId } });
  await prisma.assignment.deleteMany({ where: { relationshipId: { in: [firstRelationshipId, secondRelationshipId] } } });
  await prisma.studentLevelProfile.deleteMany({ where: { studentId } });
  await prisma.teachingRelationship.deleteMany({ where: { id: { in: [firstRelationshipId, secondRelationshipId] } } });
  await prisma.user.delete({ where: { id: teacherBId } });
  await prisma.user.delete({ where: { id: studentId } });

  await app.close();
  await prisma.$disconnect();
});

test("afsluttet underviser mister nodeadgang, elevgodkendt historikadgang gendanner den", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const { rm } = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const storageDir = path.join(os.tmpdir(), `pil-nodehist-test-${Date.now()}`);
  const storage = createLocalSourceStorage(storageDir);
  const prisma = new PrismaClient();

  const nodeHistIds = {
    teacherA: "f1111111-1111-4111-8111-111111111111",
    teacherB: "f2222222-2222-4222-8222-222222222222",
    piece: "f4444444-4444-4444-8444-444444444444",
    pieceVersion: "f4545454-e545-4e45-8e45-f45454545454",
  };
  const nodeHistEmails = {
    teacherA: `nodehist-laerer-a-${Date.now()}@test.test`,
    teacherB: `nodehist-laerer-b-${Date.now()}@test.test`,
  };

  const preCleanup = async () => {
    await prisma.accessGrant.deleteMany({
      where: {
        OR: [
          { student: { email: { startsWith: "nodehist-elev-" } } },
          { teacher: { email: { startsWith: "nodehist-laerer-" } } },
        ],
      },
    });
    await prisma.assignment.deleteMany({ where: { relationship: { student: { email: { startsWith: "nodehist-elev-" } } } } });
    await prisma.teachingRelationship.deleteMany({
      where: {
        OR: [
          { student: { email: { startsWith: "nodehist-elev-" } } },
          { teacher: { email: { startsWith: "nodehist-laerer-" } } },
        ],
      },
    });
    await prisma.studentLevelProfile.deleteMany({ where: { student: { email: { startsWith: "nodehist-elev-" } } } });
    await prisma.user.deleteMany({
      where: {
        OR: [{ email: { startsWith: "nodehist-elev-" } }, { email: { startsWith: "nodehist-laerer-" } }],
      },
    });
    await prisma.pieceVersion.deleteMany({ where: { id: nodeHistIds.pieceVersion } });
    await prisma.piece.deleteMany({ where: { id: nodeHistIds.piece } });
  };
  await preCleanup();

  try {
    await prisma.user.create({ data: { id: nodeHistIds.teacherA, displayName: "Nodehistorik A", email: nodeHistEmails.teacherA } });
    await prisma.user.create({ data: { id: nodeHistIds.teacherB, displayName: "Nodehistorik B", email: nodeHistEmails.teacherB } });
    await prisma.piece.create({
      data: { id: nodeHistIds.piece, title: "Nodehist-stykke", composer: "Test", createdById: nodeHistIds.teacherB },
    });
    await prisma.pieceVersion.create({
      data: { id: nodeHistIds.pieceVersion, pieceId: nodeHistIds.piece, version: 1, sourceKind: "MANUAL" },
    });

    const app = await buildServer({ prisma, sourceStorage: storage });
    const teacherAToken = await login(app, nodeHistEmails.teacherA);
    const teacherBToken = await login(app, nodeHistEmails.teacherB);

    const scoreXml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1"><attributes><divisions>1</divisions></attributes>
      <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice></note>
    </measure>
  </part>
</score-partwise>`;
    const upload = await app.inject({
      method: "POST",
      url: `/piece-versions/${nodeHistIds.pieceVersion}/score`,
      headers: { authorization: `Bearer ${teacherBToken}`, "content-type": "application/octet-stream" },
      payload: Buffer.from(scoreXml, "utf-8"),
    });
    assert.equal(upload.statusCode, 201);

    // Lærer A inviterer eleven og afslutter senere relationen.
    const stamp = Date.now();
    const studentEmail = `nodehist-elev-${stamp}@test.test`;
    const firstInvite = await app.inject({
      method: "POST",
      url: "/relationships",
      headers: { authorization: `Bearer ${teacherAToken}` },
      payload: { studentEmail, studentName: "Nodehist elev" },
    });
    assert.equal(firstInvite.statusCode, 201);
    const firstRelationshipId = firstInvite.json().id as string;
    const studentId = firstInvite.json().student.id as string;
    const studentToken = await login(app, studentEmail);
    const firstAccept = await app.inject({
      method: "POST",
      url: `/relationships/${firstRelationshipId}/accept`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(firstAccept.statusCode, 200);
    const endedA = await app.inject({
      method: "POST",
      url: `/relationships/${firstRelationshipId}/end`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(endedA.statusCode, 200);

    // Lærer B opretter stykket, uploader noderne og kobler dem til en aktiv lektie.
    const secondInvite = await app.inject({
      method: "POST",
      url: "/relationships",
      headers: { authorization: `Bearer ${teacherBToken}` },
      payload: { studentEmail },
    });
    assert.equal(secondInvite.statusCode, 201);
    const secondRelationshipId = secondInvite.json().id as string;
    const secondAccept = await app.inject({
      method: "POST",
      url: `/relationships/${secondRelationshipId}/accept`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(secondAccept.statusCode, 200);
    const assignment = await app.inject({
      method: "POST",
      url: "/assignments",
      headers: { authorization: `Bearer ${teacherBToken}` },
      payload: {
        relationshipId: secondRelationshipId,
        pieceVersionId: nodeHistIds.pieceVersion,
        title: "Nodehist-lektie",
        steps: [{ title: "Trin 1" }],
      },
    });
    assert.equal(assignment.statusCode, 201);

    // Lærer A er hverken ophavsmand eller aktiv underviser og kan ikke se stykket eller noderne.
    const teacherAList = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${teacherAToken}` } });
    assert.ok(!teacherAList.json().some((item: { id: string }) => item.id === nodeHistIds.piece));
    const teacherAScore = await app.inject({
      method: "GET",
      url: `/piece-versions/${nodeHistIds.pieceVersion}/score`,
      headers: { authorization: `Bearer ${teacherAToken}` },
    });
    assert.equal(teacherAScore.statusCode, 404);

    // Eleven ser stykket og kan hente noderne.
    const studentList = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${studentToken}` } });
    assert.ok(studentList.json().some((item: { id: string }) => item.id === nodeHistIds.piece));
    const studentScore = await app.inject({
      method: "GET",
      url: `/piece-versions/${nodeHistIds.pieceVersion}/score`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(studentScore.statusCode, 200);

    // Lærer B (ophavsmand og aktiv underviser) kan hente noderne.
    const teacherBScore = await app.inject({
      method: "GET",
      url: `/piece-versions/${nodeHistIds.pieceVersion}/score`,
      headers: { authorization: `Bearer ${teacherBToken}` },
    });
    assert.equal(teacherBScore.statusCode, 200);

    // Efter elevens godkendte historikadgang får lærer A adgang til stykket igen.
    const grants = await app.inject({
      method: "GET",
      url: "/access-grants",
      headers: { authorization: `Bearer ${studentToken}` },
    });
    const pendingGrant = grants.json().find(
      (grant: { teacher: { id: string }; status: string }) => grant.teacher.id === nodeHistIds.teacherA && grant.status === "PENDING",
    );
    assert.ok(pendingGrant);
    const approve = await app.inject({
      method: "POST",
      url: `/access-grants/${pendingGrant.id}/approve`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(approve.statusCode, 200);

    const teacherAListGranted = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${teacherAToken}` } });
    assert.ok(teacherAListGranted.json().some((item: { id: string }) => item.id === nodeHistIds.piece));
    const teacherAScoreGranted = await app.inject({
      method: "GET",
      url: `/piece-versions/${nodeHistIds.pieceVersion}/score`,
      headers: { authorization: `Bearer ${teacherAToken}` },
    });
    assert.equal(teacherAScoreGranted.statusCode, 200);

    // Tilbagekaldelse lukker adgangen igen.
    const revoke = await app.inject({
      method: "POST",
      url: `/access-grants/${pendingGrant.id}/revoke`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(revoke.statusCode, 200);
    const teacherAListRevoked = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${teacherAToken}` } });
    assert.ok(!teacherAListRevoked.json().some((item: { id: string }) => item.id === nodeHistIds.piece));
    const teacherAScoreRevoked = await app.inject({
      method: "GET",
      url: `/piece-versions/${nodeHistIds.pieceVersion}/score`,
      headers: { authorization: `Bearer ${teacherAToken}` },
    });
    assert.equal(teacherAScoreRevoked.statusCode, 404);

    await prisma.auditEvent.deleteMany({ where: { resourceId: pendingGrant.id } });
    await prisma.accessGrant.deleteMany({ where: { id: pendingGrant.id } });
    await prisma.assignment.deleteMany({ where: { relationshipId: { in: [firstRelationshipId, secondRelationshipId] } } });
    await prisma.studentLevelProfile.deleteMany({ where: { studentId } });
    await prisma.teachingRelationship.deleteMany({ where: { id: { in: [firstRelationshipId, secondRelationshipId] } } });
    await prisma.pieceVersion.deleteMany({ where: { id: nodeHistIds.pieceVersion } });
    await prisma.piece.deleteMany({ where: { id: nodeHistIds.piece } });
    await prisma.user.deleteMany({ where: { id: { in: [nodeHistIds.teacherA, nodeHistIds.teacherB, studentId] } } });

    await app.close();
  } finally {
    await rm(storageDir, { recursive: true, force: true });
    await prisma.$disconnect();
  }
});

test("hele forløbet: invitation, øveuge, underviserskifte og godkendt historikadgang", async (t) => {
  if (!(await canConnect())) {
    t.skip("DATABASE_URL is not set or the database is unreachable.");
    return;
  }
  const prisma = new PrismaClient();

  const loopIds = {
    teacherA: "a9999999-9999-4999-8999-999999999999",
    teacherB: "a8888888-8888-4888-8888-888888888888",
  };

  const preCleanup = async () => {
    await prisma.accessGrant.deleteMany({
      where: {
        OR: [
          { student: { email: { startsWith: "loop-elev-" } } },
          { teacher: { email: { startsWith: "loop-laerer-" } } },
        ],
      },
    });
    await prisma.practiceSession.deleteMany({ where: { student: { email: { startsWith: "loop-elev-" } } } });
    await prisma.assignment.deleteMany({ where: { relationship: { student: { email: { startsWith: "loop-elev-" } } } } });
    await prisma.teachingRelationship.deleteMany({
      where: {
        OR: [
          { student: { email: { startsWith: "loop-elev-" } } },
          { teacher: { email: { startsWith: "loop-laerer-" } } },
        ],
      },
    });
    await prisma.feedback.deleteMany({
      where: {
        OR: [
          { student: { email: { startsWith: "loop-elev-" } } },
          { createdBy: { email: { startsWith: "loop-laerer-" } } },
        ],
      },
    });
    await prisma.studentLevelProfile.deleteMany({ where: { student: { email: { startsWith: "loop-elev-" } } } });
    await prisma.user.deleteMany({
      where: {
        OR: [{ email: { startsWith: "loop-elev-" } }, { email: { startsWith: "loop-laerer-" } }],
      },
    });
  };
  await preCleanup();

  try {
    await prisma.user.create({
      data: { id: loopIds.teacherA, displayName: "Loop Lærer A", email: `loop-laerer-a-${Date.now()}@test.test`, role: "TEACHER" },
    });
    await prisma.user.create({
      data: { id: loopIds.teacherB, displayName: "Loop Lærer B", email: `loop-laerer-b-${Date.now()}@test.test`, role: "TEACHER" },
    });
    const teacherAEmail = (await prisma.user.findUniqueOrThrow({ where: { id: loopIds.teacherA } })).email as string;
    const teacherBEmail = (await prisma.user.findUniqueOrThrow({ where: { id: loopIds.teacherB } })).email as string;

    const sent: { to: string; subject: string }[] = [];
    const mailer = { sendMail: async (input: { to: string; subject: string }) => { sent.push({ to: input.to, subject: input.subject }); return true; } };
    const app = await buildServer({ prisma, mailer });

    const teacherAToken = await login(app, teacherAEmail);
    const teacherBToken = await login(app, teacherBEmail);

    // Rollen følger brugeren: en underviser er underviser uden aktuelle elever.
    const meA = await app.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${teacherAToken}` } });
    assert.equal(meA.json().user.role, "TEACHER");

    // 1) Invitation og mailopgave oprettes atomisk; eleven får rollen STUDENT.
    const stamp = Date.now();
    const studentEmail = `loop-elev-${stamp}@test.test`;
    const invite = await app.inject({
      method: "POST",
      url: "/relationships",
      headers: { authorization: `Bearer ${teacherAToken}` },
      payload: { studentEmail, studentName: "Loop Elev" },
    });
    assert.equal(invite.statusCode, 201);
    const relationshipAId = invite.json().id as string;
    const studentId = invite.json().student.id as string;
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: studentId } })).role, "STUDENT");
    assert.equal(sent.some((mail) => mail.to === studentEmail && mail.subject.includes("inviteret")), false);
    const outbox = await prisma.invitationEmailOutbox.findUnique({ where: { relationshipId: relationshipAId } });
    assert.equal(outbox?.status, "PENDING");
    assert.equal(outbox?.templateVersion, 1, "invitation must pin the active template version at enqueue time");
    const studentToken = await login(app, studentEmail);

    // 2) Eleven accepterer; progressionen starter på niveau 1.
    const accepted = await app.inject({
      method: "POST",
      url: `/relationships/${relationshipAId}/accept`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(accepted.statusCode, 200);
    assert.equal(accepted.json().progressionProfile.currentLevel.number, 1);

    // 3) Lektie med trin.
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
    const created = await app.inject({
      method: "POST",
      url: "/assignments",
      headers: { authorization: `Bearer ${teacherAToken}` },
      payload: {
        relationshipId: relationshipAId,
        pieceVersionId: ids.pieceVersion,
        title: "Loop-lektie",
        steps: [{ title: "Trin 1" }, { title: "Trin 2" }],
      },
    });
    assert.equal(created.statusCode, 201);
    const assignmentId = created.json().id as string;
    const stepId = created.json().steps[0].id as string;

    // 4) Øveuge: session, flueben og refleksion.
    const session = await app.inject({
      method: "POST",
      url: "/practice-sessions",
      headers: { authorization: `Bearer ${studentToken}` },
      payload: { assignmentId },
    });
    assert.equal(session.statusCode, 201);
    const sessionId = session.json().id as string;
    const progress = await app.inject({
      method: "PUT",
      url: `/practice-sessions/${sessionId}/progress`,
      headers: { authorization: `Bearer ${studentToken}` },
      payload: { stepId, completed: true },
    });
    assert.equal(progress.statusCode, 200);
    const reflection = await app.inject({
      method: "PATCH",
      url: `/practice-sessions/${sessionId}`,
      headers: { authorization: `Bearer ${studentToken}` },
      payload: { reflection: "Skalaen siger rent på langs." },
    });
    assert.equal(reflection.statusCode, 200);

    // 5) Lærerens feedback.
    const feedback = await app.inject({
      method: "POST",
      url: `/assignments/${assignmentId}/feedback`,
      headers: { authorization: `Bearer ${teacherAToken}` },
      payload: { content: "Flot arbejde denne uge.", status: "SHARED" },
    });
    assert.equal(feedback.statusCode, 201);

    // 6) Underviserskifte.
    const ended = await app.inject({
      method: "POST",
      url: `/relationships/${relationshipAId}/end`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(ended.statusCode, 200);
    const inviteB = await app.inject({
      method: "POST",
      url: "/relationships",
      headers: { authorization: `Bearer ${teacherBToken}` },
      payload: { studentEmail },
    });
    assert.equal(inviteB.statusCode, 201);
    const relationshipBId = inviteB.json().id as string;
    const acceptedB = await app.inject({
      method: "POST",
      url: `/relationships/${relationshipBId}/accept`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(acceptedB.statusCode, 200);

    // 7) Uden godkendelse ser lærer B ikke den gamle lektie.
    const listBefore = await app.inject({
      method: "GET",
      url: "/assignments",
      headers: { authorization: `Bearer ${teacherBToken}` },
    });
    assert.ok(!listBefore.json().some((item: { id: string }) => item.id === assignmentId));

    // 8) Elevens godkendelse giver adgang til historikken, og progressionen er uændret.
    const grants = await app.inject({
      method: "GET",
      url: "/access-grants",
      headers: { authorization: `Bearer ${studentToken}` },
    });
    const grant = grants.json().find(
      (item: { teacher: { id: string }; status: string }) => item.teacher.id === loopIds.teacherB && item.status === "PENDING",
    );
    assert.ok(grant);
    const approve = await app.inject({
      method: "POST",
      url: `/access-grants/${grant.id}/approve`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(approve.statusCode, 200);

    const listAfter = await app.inject({
      method: "GET",
      url: "/assignments",
      headers: { authorization: `Bearer ${teacherBToken}` },
    });
    assert.ok(listAfter.json().some((item: { id: string }) => item.id === assignmentId));

    const studentProgression = await app.inject({
      method: "GET",
      url: `/students/${studentId}/progression`,
      headers: { authorization: `Bearer ${studentToken}` },
    });
    assert.equal(studentProgression.statusCode, 200);
    assert.equal(studentProgression.json().progression.currentLevel.number, 1);

    await prisma.accessGrant.deleteMany({ where: { id: grant.id } });
    await prisma.practiceSession.deleteMany({ where: { studentId } });
    await prisma.assignment.deleteMany({ where: { relationshipId: { in: [relationshipAId, relationshipBId] } } });
    await prisma.feedback.deleteMany({ where: { studentId } });
    await prisma.studentLevelProfile.deleteMany({ where: { studentId } });
    await prisma.teachingRelationship.deleteMany({ where: { id: { in: [relationshipAId, relationshipBId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [loopIds.teacherA, loopIds.teacherB, studentId] } } });

    await app.close();
  } finally {
    await preCleanup();
    await prisma.$disconnect();
  }
});
