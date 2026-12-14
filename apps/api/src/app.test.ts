import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const ids = {
  teacher: "11111111-1111-4111-8111-111111111111",
  student: "22222222-2222-4222-8222-222222222222",
  outsider: "88888888-8884-4888-8888-888888888888",
  relationship: "33333333-3333-4333-8333-333333333333",
  piece: "44444444-4444-4444-8444-444444444444",
  pieceVersion: "45454545-4545-4545-8545-454545454545",
};

const emails = {
  teacher: "maria@example.test",
  student: "alma@example.test",
  outsider: "outsider@example.test",
};

function setupFake() {
  const { prisma, state } = createFakePrisma();
  state.users[ids.teacher] = { id: ids.teacher, displayName: "Maria Lorenzen", email: emails.teacher };
  state.users[ids.student] = { id: ids.student, displayName: "Alma Jensen", email: emails.student };
  state.users[ids.outsider] = { id: ids.outsider, displayName: "Udefra", email: emails.outsider };
  state.relationships[ids.relationship] = {
    id: ids.relationship,
    status: "ACTIVE",
    teacherId: ids.teacher,
    studentId: ids.student,
  };
  state.pieces[ids.piece] = {
    id: ids.piece,
    title: "Menuet i G",
    composer: "Christian Petzold",
    versions: [{ id: ids.pieceVersion, pieceId: ids.piece, version: 1 }],
  };
  state.pieceVersions[ids.pieceVersion] = { id: ids.pieceVersion, pieceId: ids.piece, version: 1 };
  return { prisma, state };
}

type App = Awaited<ReturnType<typeof buildServer>>;

async function login(app: App, email: string) {
  const response = await app.inject({
    method: "POST",
    url: "/auth/dev-login",
    payload: { email },
  });
  assert.equal(response.statusCode, 200);
  return response.json().token as string;
}

test("health and level endpoints are public", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const health = await app.inject({ method: "GET", url: "/health" });
  assert.equal(health.statusCode, 200);
  const levels = await app.inject({ method: "GET", url: "/levels" });
  assert.equal(levels.statusCode, 200);
  assert.equal(levels.json().levels.length, 8);
  const level = await app.inject({ method: "GET", url: "/levels/4" });
  assert.equal(level.json().title, "Udvidelse");
  const invalid = await app.inject({ method: "GET", url: "/levels/9" });
  assert.equal(invalid.statusCode, 400);
  await app.close();
});

test("dev-login issues a token for seeded users and rejects unknown emails", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const known = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: emails.teacher } });
  assert.equal(known.statusCode, 200);
  assert.ok(known.json().token);
  const unknown = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: "nobody@example.test" } });
  assert.equal(unknown.statusCode, 404);
  await app.close();
});

test("protected endpoints reject requests without a token", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  for (const url of ["/me", "/pieces", "/assignments", "/practice-sessions"]) {
    const response = await app.inject({ method: "GET", url });
    assert.equal(response.statusCode, 401, url);
  }
  const create = await app.inject({
    method: "POST",
    url: "/assignments",
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "x" },
  });
  assert.equal(create.statusCode, 401);
  await app.close();
});

test("/me returns active relationships for teacher and student", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const teacherMe = await app.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.equal(teacherMe.statusCode, 200);
  assert.equal(teacherMe.json().teacherOf.length, 1);
  assert.equal(teacherMe.json().teacherOf[0].student.displayName, "Alma Jensen");

  const studentMe = await app.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${studentToken}` } });
  assert.equal(studentMe.statusCode, 200);
  assert.equal(studentMe.json().studentOf.length, 1);
  assert.equal(studentMe.json().studentOf[0].teacher.displayName, "Maria Lorenzen");
  await app.close();
});

test("pieces endpoint lists pieces with versions", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const token = await login(app, emails.teacher);
  const response = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${token}` } });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().length, 1);
  assert.equal(response.json()[0].versions.length, 1);
  await app.close();
});

test("only the relationship's teacher can create assignments", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const asStudent = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Skala" },
  });
  assert.equal(asStudent.statusCode, 403);

  const asTeacher = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "G-dur skala",
      steps: [{ title: "Skala opad" }, { title: "Skala nedad" }],
      passages: [{ anchor: { measure: 1 }, tempoBpm: 60 }],
    },
  });
  assert.equal(asTeacher.statusCode, 201);
  const payload = asTeacher.json();
  assert.deepEqual(payload.steps.map((step: { position: number }) => step.position), [1, 2]);
  await app.close();
});

test("assignment creation validates relationship and piece version", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const token = await login(app, emails.teacher);

  const missingRelationship = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${token}` },
    payload: {
      relationshipId: "99999999-9999-4999-8999-999999999999",
      pieceVersionId: ids.pieceVersion,
      title: "Skala",
    },
  });
  assert.equal(missingRelationship.statusCode, 404);

  const missingPiece = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${token}` },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: "77777777-7777-4777-8777-777777777777",
      title: "Skala",
    },
  });
  assert.equal(missingPiece.statusCode, 404);

  const invalidBody = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${token}` },
    payload: { title: "Mangler id'er" },
  });
  assert.equal(invalidBody.statusCode, 400);
  await app.close();
});

test("assignment lists and details are scoped to participants", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const outsiderToken = await login(app, emails.outsider);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "Skala",
      steps: [{ title: "Trin 1" }],
    },
  });
  const assignmentId = created.json().id as string;

  const list = await app.inject({ method: "GET", url: "/assignments", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.equal(list.statusCode, 200);
  assert.equal(list.json().length, 1);

  const outsiderList = await app.inject({
    method: "GET",
    url: "/assignments",
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderList.statusCode, 200);
  assert.equal(outsiderList.json().length, 0);

  const outsiderDetail = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderDetail.statusCode, 403);

  const detail = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(detail.statusCode, 200);
  assert.equal(detail.json().steps.length, 1);
  await app.close();
});

test("only the assigned student can run practice sessions", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const outsiderToken = await login(app, emails.outsider);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "Skala",
      steps: [{ title: "Trin 1" }],
    },
  });
  const assignmentId = created.json().id as string;

  const asOutsider = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${outsiderToken}` },
    payload: { assignmentId },
  });
  assert.equal(asOutsider.statusCode, 403);

  const asTeacher = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { assignmentId },
  });
  assert.equal(asTeacher.statusCode, 403);

  const session = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId },
  });
  assert.equal(session.statusCode, 201);
  const sessionId = session.json().id as string;

  const sessionList = await app.inject({
    method: "GET",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(sessionList.statusCode, 200);
  assert.equal(sessionList.json().length, 1);

  const stepId = state.steps[0].id;
  const progress = await app.inject({
    method: "PUT",
    url: `/practice-sessions/${sessionId}/progress`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { stepId, completed: true },
  });
  assert.equal(progress.statusCode, 200);

  const progressAsOutsider = await app.inject({
    method: "PUT",
    url: `/practice-sessions/${sessionId}/progress`,
    headers: { authorization: `Bearer ${outsiderToken}` },
    payload: { stepId },
  });
  assert.equal(progressAsOutsider.statusCode, 403);

  const updated = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { reflection: "Skalaen f\u00f8les sikkerere i dag." },
  });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().reflection, "Skalaen f\u00f8les sikkerere i dag.");

  const updateAsTeacher = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { reflection: "l\u00e6reren m\u00e5 ikke \u00e6ndre elevens session" },
  });
  assert.equal(updateAsTeacher.statusCode, 403);
  await app.close();
});

test("progress rejects steps from other assignments", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const first = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "F\u00f8rste lektie",
      steps: [{ title: "Trin 1" }],
    },
  });
  const second = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "Anden lektie",
      steps: [{ title: "Andet trin" }],
    },
  });

  const session = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId: first.json().id },
  });
  const sessionId = session.json().id as string;
  const otherStepId = state.steps.find((step) => step.assignmentId === second.json().id)!.id;

  const response = await app.inject({
    method: "PUT",
    url: `/practice-sessions/${sessionId}/progress`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { stepId: otherStepId },
  });
  assert.equal(response.statusCode, 400);
  await app.close();
});

test("updating a missing practice session returns 404", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const token = await login(app, emails.student);
  const response = await app.inject({
    method: "PATCH",
    url: "/practice-sessions/77777777-7777-4777-8777-777777777777",
    headers: { authorization: `Bearer ${token}` },
    payload: { reflection: "finnes ikke" },
  });
  assert.equal(response.statusCode, 404);
  await app.close();
});

test("students manage their own notes", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const outsiderToken = await login(app, emails.outsider);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Skala" },
  });
  const assignmentId = created.json().id as string;

  const anonymous = await app.inject({ method: "GET", url: "/notes" });
  assert.equal(anonymous.statusCode, 401);

  const note = await app.inject({
    method: "POST",
    url: "/notes",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId, content: "H\u00f8jre h\u00e5nd skal v\u00e6re rolig.", anchor: { measure: 4 } },
  });
  assert.equal(note.statusCode, 201);

  const list = await app.inject({ method: "GET", url: "/notes", headers: { authorization: `Bearer ${studentToken}` } });
  assert.equal(list.statusCode, 200);
  assert.equal(list.json().length, 1);
  assert.equal(list.json()[0].assignment.title, "Skala");

  const outsiderList = await app.inject({ method: "GET", url: "/notes", headers: { authorization: `Bearer ${outsiderToken}` } });
  assert.equal(outsiderList.statusCode, 200);
  assert.equal(outsiderList.json().length, 0);

  const foreignAssignmentNote = await app.inject({
    method: "POST",
    url: "/notes",
    headers: { authorization: `Bearer ${outsiderToken}` },
    payload: { assignmentId, content: "Elevfremmed note" },
  });
  assert.equal(foreignAssignmentNote.statusCode, 403);

  const invalid = await app.inject({
    method: "POST",
    url: "/notes",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: {},
  });
  assert.equal(invalid.statusCode, 400);
  await app.close();
});

test("audio assets and analysis jobs follow ownership and relationship rules", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const outsiderToken = await login(app, emails.outsider);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Skala" },
  });
  const assignmentId = created.json().id as string;

  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: {
      kind: "STUDENT_RECORDING",
      assignmentId,
      pieceVersionId: ids.pieceVersion,
      format: "audio/webm",
      durationSec: 95,
      sharingScope: "TEACHER",
    },
  });
  assert.equal(recording.statusCode, 201);

  const foreignAsset = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${outsiderToken}` },
    payload: { kind: "REFERENCE", assignmentId, format: "audio/mpeg" },
  });
  assert.equal(foreignAsset.statusCode, 403);

  const invalid = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "REFERENCE", format: "audio/mpeg", durationSec: 99999 },
  });
  assert.equal(invalid.statusCode, 400);

  const studentList = await app.inject({
    method: "GET",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentList.statusCode, 200);
  assert.equal(studentList.json().length, 1);

  const teacherList = await app.inject({
    method: "GET",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherList.statusCode, 200);
  assert.equal(teacherList.json().length, 1);

  const outsiderList = await app.inject({
    method: "GET",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderList.statusCode, 200);
  assert.equal(outsiderList.json().length, 0);

  const assetId = recording.json().id as string;

  const foreignJob = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/analysis-jobs`,
    headers: { authorization: `Bearer ${outsiderToken}` },
    payload: {},
  });
  assert.equal(foreignJob.statusCode, 403);

  const job = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/analysis-jobs`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { engineName: "muse", engineVersion: "0.1" },
  });
  assert.equal(job.statusCode, 202);
  assert.equal(job.json().status, "PENDING");
  const jobId = job.json().id as string;

  const jobDetail = await app.inject({
    method: "GET",
    url: `/analysis-jobs/${jobId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(jobDetail.statusCode, 200);
  assert.equal(jobDetail.json().audioAsset.id, assetId);

  const outsiderJobDetail = await app.inject({
    method: "GET",
    url: `/analysis-jobs/${jobId}`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderJobDetail.statusCode, 403);

  const missingJob = await app.inject({
    method: "GET",
    url: "/analysis-jobs/77777777-7777-4777-8777-777777777777",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(missingJob.statusCode, 404);
  await app.close();
});

test("reference audio cannot be analyzed", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);

  const reference = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { kind: "REFERENCE", pieceVersionId: ids.pieceVersion, format: "audio/mpeg", provenance: "MIDI-genereret" },
  });
  assert.equal(reference.statusCode, 201);

  const job = await app.inject({
    method: "POST",
    url: `/audio-assets/${reference.json().id}/analysis-jobs`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {},
  });
  assert.equal(job.statusCode, 409);
  await app.close();
});

test("teacher feedback is visible to the student only", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const outsiderToken = await login(app, emails.outsider);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Skala" },
  });
  const assignmentId = created.json().id as string;

  const asStudent = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { content: "Elev kan ikke give l\u00e6rerfeedback" },
  });
  assert.equal(asStudent.statusCode, 403);

  const missing = await app.inject({
    method: "POST",
    url: "/assignments/77777777-7777-4777-8777-777777777777/feedback",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "Uden lektie" },
  });
  assert.equal(missing.statusCode, 404);

  const feedback = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "Godt fremskridt p\u00e5 skalaen i dag." },
  });
  assert.equal(feedback.statusCode, 201);
  assert.equal(feedback.json().source, "TEACHER");

  const studentList = await app.inject({
    method: "GET",
    url: "/feedback",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentList.statusCode, 200);
  assert.equal(studentList.json().length, 1);
  assert.equal(studentList.json()[0].createdBy.displayName, "Maria Lorenzen");

  const teacherList = await app.inject({
    method: "GET",
    url: "/feedback",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherList.statusCode, 200);
  assert.equal(teacherList.json().length, 1);

  const outsiderList = await app.inject({
    method: "GET",
    url: "/feedback",
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderList.statusCode, 200);
  assert.equal(outsiderList.json().length, 0);
  await app.close();
});


test("audio sharing scope is enforced for lists and analysis details", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const assignment = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Skala" },
  });
  const assignmentId = assignment.json().id as string;

  const privateRecording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", sharingScope: "PRIVATE" },
  });
  assert.equal(privateRecording.statusCode, 201);
  const teacherPrivateList = await app.inject({
    method: "GET",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherPrivateList.statusCode, 200);
  assert.equal(teacherPrivateList.json().length, 0);

  const privateJob = await app.inject({
    method: "POST",
    url: `/audio-assets/${privateRecording.json().id}/analysis-jobs`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: {},
  });
  assert.equal(privateJob.statusCode, 202);
  const deniedPrivateJob = await app.inject({
    method: "GET",
    url: `/analysis-jobs/${privateJob.json().id}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(deniedPrivateJob.statusCode, 403);

  const sharedRecording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", sharingScope: "TEACHER" },
  });
  assert.equal(sharedRecording.statusCode, 201);
  const teacherSharedList = await app.inject({
    method: "GET",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherSharedList.statusCode, 200);
  assert.equal(teacherSharedList.json().length, 1);

  const sharedJob = await app.inject({
    method: "POST",
    url: `/audio-assets/${sharedRecording.json().id}/analysis-jobs`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: {},
  });
  const teacherJob = await app.inject({
    method: "GET",
    url: `/analysis-jobs/${sharedJob.json().id}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherJob.statusCode, 200);
  assert.equal("storageKey" in teacherJob.json().audioAsset, false);
  await app.close();
});

test("audio assets must match the assignment role and piece version", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const assignment = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Skala" },
  });
  const assignmentId = assignment.json().id as string;

  const studentReference = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "REFERENCE", assignmentId, format: "audio/mpeg" },
  });
  assert.equal(studentReference.statusCode, 403);

  const mismatch = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      kind: "REFERENCE",
      assignmentId,
      pieceVersionId: "99999999-9999-4999-8999-999999999999",
      format: "audio/mpeg",
    },
  });
  assert.equal(mismatch.statusCode, 400);
  await app.close();
});

test("draft feedback is hidden from the student until shared", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const assignment = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Skala" },
  });
  const assignmentId = assignment.json().id as string;

  const draft = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "Intern kladde", status: "DRAFT" },
  });
  assert.equal(draft.statusCode, 201);

  const studentList = await app.inject({
    method: "GET",
    url: "/feedback",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentList.statusCode, 200);
  assert.equal(studentList.json().length, 0);

  const teacherList = await app.inject({
    method: "GET",
    url: "/feedback",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherList.statusCode, 200);
  assert.equal(teacherList.json().length, 1);
  await app.close();
});
