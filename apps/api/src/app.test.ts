process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";
import type { SourceStorage } from "./source-storage.js";

function memoryStorage() {
  const files = new Map<string, Buffer>();
  let counter = 0;
  const storage: SourceStorage = {
    async put(bytes, requestedKey) {
      counter += 1;
      const key = requestedKey ?? `00000000-0000-4000-8000-${String(counter).padStart(12, "0")}`;
      files.set(key, bytes);
      return { key, checksum: `sha256-${counter}`, byteSize: bytes.byteLength };
    },
    async get(key) {
      const bytes = files.get(key);
      if (!bytes) throw new Error("Missing file.");
      return bytes;
    },
    async remove(key) {
      files.delete(key);
    },
  };
  return { storage, files };
}

const ids = {
  teacher: "11111111-1111-4111-8111-111111111111",
  student: "22222222-2222-4222-8222-222222222222",
  outsider: "88888888-8884-4888-8888-888888888888",
  relationship: "33333333-3333-4333-8333-333333333333",
  piece: "44444444-4444-4444-8444-444444444444",
  pieceVersion: "45454545-4545-4545-8545-454545454545",
  organizationAdmin: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  organization: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  otherOrganization: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  pendingRelationship: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  invitedStudent: "abababab-abab-4aba-8aba-abababababab",
  unassignedAdmin: "acacacac-acac-4aca-8aca-acacacacacac",
  pilAdmin: "adadadad-adad-4ada-8ada-adadadadadad",
};

const emails = {
  teacher: "maria@example.test",
  student: "alma@example.test",
  outsider: "outsider@example.test",
  organizationAdmin: "admin@example.test",
  unassignedAdmin: "unassigned-admin@example.test",
  pilAdmin: "platform-admin@example.test",
};

function setupFake() {
  const { prisma, state } = createFakePrisma();
  state.users[ids.teacher] = { id: ids.teacher, displayName: "Maria Lorenzen", email: emails.teacher, role: "TEACHER", status: "ACTIVE" };
  state.users[ids.student] = { id: ids.student, displayName: "Alma Jensen", email: emails.student, role: "STUDENT", status: "ACTIVE" };
  state.users[ids.outsider] = { id: ids.outsider, displayName: "Udefra", email: emails.outsider, role: "STUDENT", status: "ACTIVE" };
  state.users[ids.organizationAdmin] = { id: ids.organizationAdmin, displayName: "Organisationsadmin", email: emails.organizationAdmin, role: "ORGANIZATION_ADMIN" };
  state.users[ids.invitedStudent] = { id: ids.invitedStudent, displayName: "Inviteret elev", email: "invited@example.test", role: "STUDENT" };
  state.users[ids.unassignedAdmin] = { id: ids.unassignedAdmin, displayName: "Uden organisation", email: emails.unassignedAdmin, role: "ORGANIZATION_ADMIN" };
  state.users[ids.pilAdmin] = { id: ids.pilAdmin, displayName: "PIL Admin", email: emails.pilAdmin, role: "PIL_ADMIN" };
  state.relationships[ids.relationship] = {
    id: ids.relationship,
    status: "ACTIVE",
    teacherId: ids.teacher,
    studentId: ids.student,
    organizationId: null,
    startsAt: null,
    endsAt: null,
    invitationEmailStatus: "NOT_SENT",
    invitationEmailAttempts: 0,
    invitationEmailLastError: null,
    invitationEmailSentAt: null,
  };
  state.pieces[ids.piece] = {
    id: ids.piece,
    title: "Menuet i G",
    composer: "Christian Petzold",
    createdById: ids.teacher,
    createdAt: new Date("2026-12-01T08:00:00Z"),
    versions: [{ id: ids.pieceVersion, pieceId: ids.piece, version: 1, sourceKind: "MUSICXML" }],
  };
  state.pieceVersions[ids.pieceVersion] = { id: ids.pieceVersion, pieceId: ids.piece, version: 1, sourceKind: "MUSICXML" };
  state.musicStructures[ids.pieceVersion] = {
    id: "66666666-6666-4666-8666-666666666666",
    pieceVersionId: ids.pieceVersion,
    version: 1,
    measures: [
      { id: "measure-1", partId: "P1", index: 0, sourceNumber: "1", duration: { numerator: 1, denominator: 1 }, staffIds: ["staff-1"], voiceIds: ["voice-1"], noteCount: 4 },
      { id: "measure-2", partId: "P1", index: 1, sourceNumber: "2", duration: { numerator: 1, denominator: 1 }, staffIds: ["staff-1"], voiceIds: ["voice-1"], noteCount: 4 },
    ],
    events: [{
      id: "event-1", partId: "P1", measureId: "measure-1", staffId: "staff-1", voiceId: "voice-1",
      onset: { numerator: 0, denominator: 1 }, duration: { numerator: 1, denominator: 4 },
      pitch: { step: "C", alter: 0, octave: 4 }, isRest: false, isGrace: false, isChordTone: false, tieStart: false, tieStop: false,
    }],
  };
  return { prisma, state };
}

type App = Awaited<ReturnType<typeof buildServer>>;

function anchorFor(pieceVersionId: string, start = "measure-1", end?: string) {
  return {
    schema: "pil.musical-anchor",
    version: 1,
    pieceVersionId,
    selection: end
      ? { type: "range", start: { measureId: start }, end: { measureId: end } }
      : { type: "point", start: { measureId: start } },
  };
}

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
const containerXml = `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="scores/piece.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>`;

function makeMxlArchive(): Buffer {
  const crc32 = (bytes: Buffer) => {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const entries = [
    { name: "META-INF/container.xml", content: Buffer.from(containerXml) },
    { name: "scores/piece.musicxml", content: Buffer.from(scoreXml) },
  ];
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const compressed = deflateRawSync(entry.content);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(entry.content), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.content.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    locals.push(local, compressed);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(entry.content), 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length + compressed.length;
  }
  const centralBytes = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBytes, end]);
}

async function login(app: App, email: string) {
  const response = await app.inject({
    method: "POST",
    url: "/auth/dev-login",
    payload: { email },
  });
  assert.equal(response.statusCode, 200);
  return response.json().token as string;
}

test("PIL operations snapshot is restricted to PIL admins and reports queue pressure", async () => {
  const { prisma } = setupFake();
  const models = prisma as unknown as {
    audioAnalysisJob: {
      count: (args: { where: { status: string; leaseUntil?: unknown } }) => Promise<number>;
      findFirst: (args: { where: { status: string } }) => Promise<{ createdAt?: Date; updatedAt?: Date; attempts?: number } | null>;
    };
    invitationEmailOutbox: {
      count: (args: { where: { status: string; nextAttemptAt?: unknown; leaseUntil?: unknown } }) => Promise<number>;
      findFirst: (args: { where: { status: string } }) => Promise<{ createdAt: Date } | null>;
    };
    organizationInvitationEmailOutbox: {
      count: (args: { where: { status: string; nextAttemptAt?: unknown; leaseUntil?: unknown } }) => Promise<number>;
      findFirst: (args: { where: { status: string } }) => Promise<{ createdAt: Date } | null>;
    };
  };
  Object.assign(models.audioAnalysisJob, {
    count: async ({ where }: { where: { status: string; leaseUntil?: unknown } }) =>
      where.status === "PENDING" ? 2 : where.status === "RUNNING" ? (where.leaseUntil ? 1 : 3) : where.status === "FAILED" ? 4 : 9,
    findFirst: async ({ where }: { where: { status: string } }) => where.status === "PENDING"
      ? { createdAt: new Date(Date.now() - 15_000) }
      : { updatedAt: new Date("2026-12-15T20:00:00Z"), attempts: 3 },
  });
  const outboxCount = async ({ where }: { where: { status: string; nextAttemptAt?: unknown; leaseUntil?: unknown } }) =>
    where.status === "PENDING" ? 2 : where.status === "PROCESSING" ? (where.leaseUntil ? 1 : 3)
      : where.status === "FAILED" ? (where.nextAttemptAt ? 1 : 2) : 5;
  Object.assign(models.invitationEmailOutbox, {
    count: outboxCount,
    findFirst: async () => ({ createdAt: new Date(Date.now() - 7_000) }),
  });
  Object.assign(models.organizationInvitationEmailOutbox, {
    count: outboxCount,
    findFirst: async () => ({ createdAt: new Date(Date.now() - 9_000) }),
  });

  delete process.env.MUSE_WORKER_HEALTH_URL;
  delete process.env.RETENTION_WORKER_HEALTH_URL;
  delete process.env.INVITATION_MAILER_HEALTH_URL;
  delete process.env.ORGANIZATION_INVITATION_MAILER_HEALTH_URL;
  const app = await buildServer({ prisma });
  const adminToken = await login(app, emails.pilAdmin);
  const adminResponse = await app.inject({
    method: "GET",
    url: "/admin/operations",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminResponse.statusCode, 200);
  const snapshot = adminResponse.json();
  assert.equal(snapshot.workers.length, 4);
  assert.equal(snapshot.workers.every((worker: { status: string }) => worker.status === "not-configured"), true);
  assert.equal(snapshot.analysis.pending, 2);
  assert.equal(snapshot.analysis.expiredLeases, 1);
  assert.equal(snapshot.analysis.oldestPendingAgeSeconds >= 5, true);
  assert.equal(snapshot.invitationMail.deadLetters, 2);
  assert.equal(snapshot.invitationMail.retryScheduled, 1);
  assert.equal(snapshot.organizationInvitationMail.expiredLeases, 1);
  assert.equal(JSON.stringify(snapshot).includes("recipient@example.test"), false);

  const teacherToken = await login(app, emails.teacher);
  const denied = await app.inject({
    method: "GET",
    url: "/admin/operations",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(denied.statusCode, 403);
  await app.close();
});

test("PIL operations snapshot is restricted to PIL admins and reports queue pressure", async () => {
  const { prisma } = setupFake();
  const models = prisma as unknown as {
    audioAnalysisJob: {
      count: (args: { where: { status: string; leaseUntil?: unknown } }) => Promise<number>;
      findFirst: (args: { where: { status: string } }) => Promise<{ createdAt?: Date; updatedAt?: Date; attempts?: number } | null>;
    };
    invitationEmailOutbox: {
      count: (args: { where: { status: string; nextAttemptAt?: unknown; leaseUntil?: unknown } }) => Promise<number>;
      findFirst: (args: { where: { status: string } }) => Promise<{ createdAt: Date } | null>;
    };
    organizationInvitationEmailOutbox: {
      count: (args: { where: { status: string; nextAttemptAt?: unknown; leaseUntil?: unknown } }) => Promise<number>;
      findFirst: (args: { where: { status: string } }) => Promise<{ createdAt: Date } | null>;
    };
  };
  Object.assign(models.audioAnalysisJob, {
    count: async ({ where }: { where: { status: string; leaseUntil?: unknown } }) =>
      where.status === "PENDING" ? 2 : where.status === "RUNNING" ? (where.leaseUntil ? 1 : 3) : where.status === "FAILED" ? 4 : 9,
    findFirst: async ({ where }: { where: { status: string } }) => where.status === "PENDING"
      ? { createdAt: new Date(Date.now() - 15_000) }
      : { updatedAt: new Date("2026-12-15T20:00:00Z"), attempts: 3 },
  });
  const outboxCount = async ({ where }: { where: { status: string; nextAttemptAt?: unknown; leaseUntil?: unknown } }) =>
    where.status === "PENDING" ? 2 : where.status === "PROCESSING" ? (where.leaseUntil ? 1 : 3)
      : where.status === "FAILED" ? (where.nextAttemptAt ? 1 : 2) : 5;
  Object.assign(models.invitationEmailOutbox, {
    count: outboxCount,
    findFirst: async () => ({ createdAt: new Date(Date.now() - 7_000) }),
  });
  Object.assign(models.organizationInvitationEmailOutbox, {
    count: outboxCount,
    findFirst: async () => ({ createdAt: new Date(Date.now() - 9_000) }),
  });

  const app = await buildServer({ prisma });
  const adminToken = await login(app, emails.pilAdmin);
  const adminResponse = await app.inject({
    method: "GET",
    url: "/admin/operations",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminResponse.statusCode, 200);
  const snapshot = adminResponse.json();
  assert.equal(snapshot.analysis.pending, 2);
  assert.equal(snapshot.analysis.expiredLeases, 1);
  assert.equal(snapshot.analysis.oldestPendingAgeSeconds >= 5, true);
  assert.equal(snapshot.invitationMail.deadLetters, 2);
  assert.equal(snapshot.invitationMail.retryScheduled, 1);
  assert.equal(snapshot.organizationInvitationMail.expiredLeases, 1);
  assert.equal(JSON.stringify(snapshot).includes("recipient@example.test"), false);

  const teacherToken = await login(app, emails.teacher);
  const denied = await app.inject({
    method: "GET",
    url: "/admin/operations",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(denied.statusCode, 403);
  await app.close();
});

test("health and level endpoints are public", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const health = await app.inject({ method: "GET", url: "/health" });
  assert.equal(health.statusCode, 200);
  const ready = await app.inject({ method: "GET", url: "/ready" });
  assert.equal(ready.statusCode, 200);
  const levels = await app.inject({ method: "GET", url: "/levels" });
  assert.equal(levels.statusCode, 200);
  assert.equal(levels.json().levels.length, 8);
  const level = await app.inject({ method: "GET", url: "/levels/4" });
  assert.equal(level.json().title, "Udvidelse");
  const invalid = await app.inject({ method: "GET", url: "/levels/9" });
  assert.equal(invalid.statusCode, 400);
  assert.equal(health.headers["x-frame-options"], "SAMEORIGIN");
  assert.equal(health.headers["x-powered-by"], undefined);
  await app.close();
});

test("/ready returnerer 503, når databasen ikke svarer", async () => {
  const fake = createFakePrisma();
  const failing = Object.assign(Object.create(Object.getPrototypeOf(fake.prisma)), fake.prisma, {
    $queryRaw: async () => {
      throw new Error("Databasen er nede.");
    },
  });
  const app = await buildServer({ prisma: failing });
  const ready = await app.inject({ method: "GET", url: "/ready" });
  assert.equal(ready.statusCode, 503);
  await app.close();
});

test("private teacher notes are limited to the author and active teaching relationship", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: `/teacher/students/${ids.student}/notes`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "Fokus på håndstilling næste gang." },
  });
  assert.equal(created.statusCode, 201);
  const note = created.json() as { id: string; relationshipId: string };
  assert.equal(note.relationshipId, ids.relationship);

  const listed = await app.inject({
    method: "GET",
    url: `/teacher/students/${ids.student}/notes`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(listed.statusCode, 200);
  assert.equal(listed.json().length, 1);

  const studentRead = await app.inject({
    method: "GET",
    url: `/teacher/students/${ids.student}/notes`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentRead.statusCode, 403);

  state.users[ids.outsider].role = "TEACHER";
  const outsiderToken = await login(app, emails.outsider);
  const outsiderList = await app.inject({
    method: "GET",
    url: `/teacher/students/${ids.student}/notes`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderList.statusCode, 404);

  const outsiderEdit = await app.inject({
    method: "PATCH",
    url: `/teacher/notes/${note.id}`,
    headers: { authorization: `Bearer ${outsiderToken}` },
    payload: { content: "Uautoriseret ændring" },
  });
  assert.equal(outsiderEdit.statusCode, 403);

  const teacherEdit = await app.inject({
    method: "PATCH",
    url: `/teacher/notes/${note.id}`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "Opdateret privat note." },
  });
  assert.equal(teacherEdit.statusCode, 200);
  assert.equal(teacherEdit.json().content, "Opdateret privat note.");

  const outsiderDelete = await app.inject({
    method: "DELETE",
    url: `/teacher/notes/${note.id}`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderDelete.statusCode, 403);

  const teacherDelete = await app.inject({
    method: "DELETE",
    url: `/teacher/notes/${note.id}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherDelete.statusCode, 204);
  await app.close();
});

test("teacher lesson journal is scoped to the active teacher relationship and audited", async () => {
  const { prisma, state } = setupFake();
  state.scheduledLessons.push({ id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", relationshipId: ids.relationship, startsAt: new Date("2026-12-16T23:30:00.000Z"), endsAt: new Date("2026-12-17T00:30:00.000Z"), timeZone: "Europe/Copenhagen", status: "COMPLETED", title: "Klaverlektion", createdAt: new Date(), updatedAt: new Date() });
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const missingLesson = await app.inject({
    method: "POST",
    url: "/teacher/students/" + ids.student + "/journal",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { summary: "Må ikke gemmes uden en lektion." },
  });
  assert.equal(missingLesson.statusCode, 400, "New journal entries must reference a completed scheduled lesson.");

  const created = await app.inject({
    method: "POST",
    url: `/teacher/students/${ids.student}/journal`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      scheduledLessonId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      summary: "Arbejdede med frasering i Menuet.",
      observations: "Eleven holder tempoet stabilt.",
      agreements: "Øv langsomt med metronom.",
      nextSteps: "Følg op på frasering næste lektion.",
    },
  });
  assert.equal(created.statusCode, 201);
  const entry = created.json() as { id: string; relationshipId: string; lessonDate: string; summary: string; scheduledLessonId: string };
  assert.equal(entry.relationshipId, ids.relationship);
  assert.equal(entry.summary, "Arbejdede med frasering i Menuet.");
  assert.equal(entry.lessonDate, "2026-12-17T12:00:00.000Z", "Journal date must be derived in the scheduled lesson timezone.");
  assert.equal(entry.scheduledLessonId, "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee");

  const listed = await app.inject({
    method: "GET",
    url: `/teacher/students/${ids.student}/journal`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(listed.statusCode, 200);
  assert.equal(listed.json().length, 1);

  const duplicate = await app.inject({
    method: "POST",
    url: `/teacher/students/${ids.student}/journal`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { scheduledLessonId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", summary: "Dublet må ikke gemmes." },
  });
  assert.equal(duplicate.statusCode, 409);
  assert.equal(state.teacherLessonRecords.length, 1);
  assert.equal(state.auditEvents.filter((event) => event.action === "teacher_lesson_record.created").length, 1);

  const studentRead = await app.inject({
    method: "GET",
    url: `/teacher/students/${ids.student}/journal`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentRead.statusCode, 403);

  const studentWrite = await app.inject({
    method: "POST",
    url: `/teacher/students/${ids.student}/journal`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { scheduledLessonId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", summary: "Eleven må ikke skrive i lærerjournalen." },
  });
  assert.equal(studentWrite.statusCode, 403);

  state.users[ids.outsider].role = "TEACHER";
  const outsiderToken = await login(app, emails.outsider);
  const outsiderRead = await app.inject({
    method: "GET",
    url: `/teacher/students/${ids.student}/journal`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderRead.statusCode, 404);

  const outsiderWrite = await app.inject({
    method: "POST",
    url: `/teacher/students/${ids.student}/journal`,
    headers: { authorization: `Bearer ${outsiderToken}` },
    payload: { scheduledLessonId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", summary: "Uden relation må ikke journalføres." },
  });
  assert.equal(outsiderWrite.statusCode, 404);

  state.scheduledLessons.push({ id: "ffffffff-ffff-4fff-8fff-ffffffffffff", relationshipId: "99999999-9999-4999-8999-999999999999", startsAt: new Date("2026-12-18T10:00:00.000Z"), endsAt: new Date("2026-12-18T11:00:00.000Z"), timeZone: "Europe/Copenhagen", status: "COMPLETED", title: "Anden relation", createdAt: new Date(), updatedAt: new Date() });
  const crossRelationshipLesson = await app.inject({
    method: "POST",
    url: `/teacher/students/${ids.student}/journal`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { scheduledLessonId: "ffffffff-ffff-4fff-8fff-ffffffffffff", summary: "Forkert relation." },
  });
  assert.equal(crossRelationshipLesson.statusCode, 404);

  const emptySummary = await app.inject({
    method: "POST",
    url: `/teacher/students/${ids.student}/journal`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { scheduledLessonId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", summary: "   " },
  });
  assert.equal(emptySummary.statusCode, 400);
  assert.equal(state.teacherLessonRecords.length, 1);
  assert.equal(state.auditEvents.filter((event) => event.action === "teacher_lesson_record.created").length, 1);

  state.relationships[ids.relationship].status = "ENDED";
  const formerTeacherRead = await app.inject({
    method: "GET",
    url: `/teacher/students/${ids.student}/journal`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(formerTeacherRead.statusCode, 404);
  const formerTeacherWrite = await app.inject({
    method: "POST",
    url: `/teacher/students/${ids.student}/journal`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { scheduledLessonId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", summary: "Tidligere lærer må ikke skrive." },
  });
  assert.equal(formerTeacherWrite.statusCode, 404);
  await app.close();
});

test("dev-login er rate limited", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  let last: Awaited<ReturnType<typeof app.inject>> | undefined;
  for (let attempt = 0; attempt < 11; attempt += 1) {
    last = await app.inject({
      method: "POST",
      url: "/auth/dev-login",
      payload: { email: emails.teacher },
    });
  }
  assert.equal(last?.statusCode, 429);
  await app.close();
});

test("buildServer kræver JWT_SECRET i produktion", async () => {
  const previous = process.env.NODE_ENV;
  const previousSecret = process.env.JWT_SECRET;
  process.env.NODE_ENV = "production";
  delete process.env.JWT_SECRET;
  try {
    await assert.rejects(
      () => buildServer({ prisma: setupFake().prisma }),
      /JWT_SECRET/,
    );
  } finally {
    if (previous === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = previous;
    }
    if (previousSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = previousSecret;
    }
  }
});

test("ugyldige id'er afvises med 400", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const token = await login(app, emails.teacher);
  const detail = await app.inject({
    method: "GET",
    url: "/assignments/not-a-uuid",
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(detail.statusCode, 400);
  const sessions = await app.inject({
    method: "PATCH",
    url: "/practice-sessions/123",
    headers: { authorization: `Bearer ${token}` },
    payload: { reflection: "x" },
  });
  assert.equal(sessions.statusCode, 400);
  const bridge = await app.inject({
    method: "PATCH",
    url: "/bridge/analysis-jobs/not-a-uuid/status",
    headers: { "x-api-key": "no-op" },
    payload: { status: "RUNNING" },
  });
  assert.equal(bridge.statusCode, 400);
  await app.close();
});

test("dev-login issues a token for seeded users and rejects unknown emails", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const known = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: emails.teacher } });
  assert.equal(known.statusCode, 200);
  assert.ok(known.json().token);
  assert.ok((known.headers["set-cookie"] as string).includes("pil.token="));
  assert.ok((known.headers["set-cookie"] as string).includes("HttpOnly"));
  const unknown = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: "nobody@example.test" } });
  assert.equal(unknown.statusCode, 404);
  await app.close();
});

test("magic links are never disclosed in API responses outside explicit email delivery", async () => {
  const { prisma, state } = setupFake();
  const delivered: string[] = [];
  const previousNodeEnv = process.env.NODE_ENV;
  const app = await buildServer({
    prisma,
    mailer: {
      async sendMail(input) {
        delivered.push(input.text);
        return true;
      },
    },
  });

  try {
    const unknown = await app.inject({ method: "POST", url: "/auth/magic-link", payload: { email: "nobody@example.test" } });
    assert.equal(unknown.statusCode, 202);
    assert.equal(unknown.json().status, "accepted");
    assert.equal(unknown.json().devLink, undefined);
    assert.equal(delivered.length, 0);

    process.env.NODE_ENV = "staging";
    const staging = await app.inject({ method: "POST", url: "/auth/magic-link", payload: { email: emails.teacher } });
    assert.equal(staging.statusCode, 202);
    assert.deepEqual(staging.json(), { status: "accepted" });
    assert.equal(delivered.length, 1);

    const stagingLink = delivered[0].split(/\s+/).find((part) => part.includes("/login/magisk?token="));
    assert.ok(stagingLink, "magic link must be delivered by email");
    const token = new URL(stagingLink).searchParams.get("token");
    assert.ok(token && token.length > 20);

    const verify = await app.inject({ method: "POST", url: "/auth/magic-link/verify", payload: { token } });
    assert.equal(verify.statusCode, 200);
    assert.equal(verify.json().user.email, emails.teacher);
    const setCookie = verify.headers["set-cookie"] as string;
    assert.ok(setCookie.includes("pil.token="));
    assert.ok(setCookie.includes("HttpOnly"));
    assert.ok(setCookie.includes("SameSite=Lax"));

    const cookie = setCookie.split(";")[0];
    const me = await app.inject({ method: "GET", url: "/me", headers: { cookie } });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().user.id, ids.teacher);

    const reuse = await app.inject({ method: "POST", url: "/auth/magic-link/verify", payload: { token } });
    assert.equal(reuse.statusCode, 401);
    assert.equal(reuse.json().error, "Login-linket er ugyldigt eller udløbet.");

    const forged = await app.inject({ method: "POST", url: "/auth/magic-link/verify", payload: { token: "a".repeat(43) } });
    assert.equal(forged.statusCode, 401);

    const logout = await app.inject({ method: "POST", url: "/auth/logout", headers: { cookie } });
    assert.equal(logout.statusCode, 204);
    assert.ok((logout.headers["set-cookie"] as string).includes("pil.token="));

    const noCookie = await app.inject({ method: "GET", url: "/me" });
    assert.equal(noCookie.statusCode, 401);
    assert.equal(state.loginTokens.filter((row) => row.userId === ids.teacher).length, 1);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    await app.close();
  }
});

test("teacher self-registration is disabled by default and requires explicit non-production opt-in", async () => {
  const previousFlag = process.env.TEACHER_REGISTRATION_ENABLED;
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "test";
  delete process.env.TEACHER_REGISTRATION_ENABLED;
  try {
    const disabled = await buildServer({ prisma: setupFake().prisma });
    const blocked = await disabled.inject({
      method: "POST",
      url: "/auth/register-teacher",
      payload: { email: "ny@example.test", displayName: "Birte Holm" },
    });
    assert.equal(blocked.statusCode, 404);
    await disabled.close();

    process.env.TEACHER_REGISTRATION_ENABLED = "true";
    const { prisma, state } = setupFake();
    const delivered: string[] = [];
    const app = await buildServer({
      prisma,
      mailer: { async sendMail(input) { delivered.push(input.text); return true; } },
    });

    const taken = await app.inject({
      method: "POST",
      url: "/auth/register-teacher",
      payload: { email: emails.teacher, displayName: "Dublet" },
    });
    assert.equal(taken.statusCode, 409);

    const missing = await app.inject({
      method: "POST",
      url: "/auth/register-teacher",
      payload: { email: "ny@example.test" },
    });
    assert.equal(missing.statusCode, 400);

    const registered = await app.inject({
      method: "POST",
      url: "/auth/register-teacher",
      payload: { email: "Ny@Example.test", displayName: "  Birte Holm  " },
    });
    assert.equal(registered.statusCode, 202);
    assert.deepEqual(registered.json(), { status: "accepted" });
    const registrationLink = delivered[0].split(/\s+/).find((part) => part.includes("/login/magisk?token="));
    assert.ok(registrationLink);
    const token = new URL(registrationLink).searchParams.get("token") as string;
    const verify = await app.inject({ method: "POST", url: "/auth/magic-link/verify", payload: { token } });
    assert.equal(verify.statusCode, 200);
    assert.equal(verify.json().user.email, "ny@example.test");
    assert.equal(verify.json().user.displayName, "Birte Holm");

    const cookie = (verify.headers["set-cookie"] as string).split(";")[0];
    const me = await app.inject({ method: "GET", url: "/me", headers: { cookie } });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().user.role, "TEACHER");
    assert.ok(state.loginTokens.length >= 1);
    await app.close();
  } finally {
    if (previousFlag === undefined) delete process.env.TEACHER_REGISTRATION_ENABLED;
    else process.env.TEACHER_REGISTRATION_ENABLED = previousFlag;
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});

test("magic link indløses atomisk – to samtidige verify giver kun én session", async () => {
  const { prisma } = setupFake();
  const delivered: string[] = [];
  const app = await buildServer({
    prisma,
    mailer: { async sendMail(input) { delivered.push(input.text); return true; } },
  });

  const known = await app.inject({ method: "POST", url: "/auth/magic-link", payload: { email: emails.teacher } });
  assert.deepEqual(known.json(), { status: "accepted" });
  const link = delivered[0].split(/\s+/).find((part) => part.includes("/login/magisk?token="));
  assert.ok(link);
  const token = new URL(link).searchParams.get("token") as string;

  const [first, second] = await Promise.all([
    app.inject({ method: "POST", url: "/auth/magic-link/verify", payload: { token } }),
    app.inject({ method: "POST", url: "/auth/magic-link/verify", payload: { token } }),
  ]);
  assert.deepEqual([first.statusCode, second.statusCode].sort(), [200, 401]);
  await app.close();
});

test("magic link returneres aldrig i svaret eller loggen i produktion", async () => {
  const { prisma, state } = setupFake();
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const app = await buildServer({ prisma });
    const known = await app.inject({ method: "POST", url: "/auth/magic-link", payload: { email: emails.teacher } });
    assert.equal(known.statusCode, 202);
    assert.equal(known.json().devLink, undefined);
    assert.equal(state.loginTokens.length, 1);
    await app.close();
  } finally {
    process.env.NODE_ENV = previous;
  }
});

test("magic link requests are rate limited per email address", async () => {
  const { prisma } = setupFake();
  const app = await buildServer({ prisma });
  for (let index = 0; index < 5; index += 1) {
    const accepted = await app.inject({
      method: "POST",
      url: "/auth/magic-link",
      payload: { email: emails.teacher },
      remoteAddress: `10.0.0.${index + 1}`,
    });
    assert.equal(accepted.statusCode, 202);
  }
  const blocked = await app.inject({
    method: "POST",
    url: "/auth/magic-link",
    payload: { email: emails.teacher },
    remoteAddress: "10.0.0.99",
  });
  assert.equal(blocked.statusCode, 429);
  const otherEmail = await app.inject({
    method: "POST",
    url: "/auth/magic-link",
    payload: { email: "other@example.test" },
    remoteAddress: "10.0.0.99",
  });
  assert.equal(otherEmail.statusCode, 202);
  await app.close();
});

test("requesting a new magic link preserves earlier unused tokens", async () => {
  const { prisma, state } = setupFake();
  const delivered: string[] = [];
  const app = await buildServer({
    prisma,
    mailer: { async sendMail(input) { delivered.push(input.text); return true; } },
  });

  const first = await app.inject({ method: "POST", url: "/auth/magic-link", payload: { email: emails.teacher } });
  assert.equal(first.statusCode, 202);
  const second = await app.inject({ method: "POST", url: "/auth/magic-link", payload: { email: emails.teacher } });
  assert.equal(second.statusCode, 202);
  assert.equal(state.loginTokens.filter((row) => row.userId === ids.teacher && row.usedAt === null).length, 2);

  const tokenFrom = (index: number) => {
    const link = delivered[index].split(/\s+/).find((part) => part.includes("/login/magisk?token="));
    assert.ok(link);
    return new URL(link).searchParams.get("token") as string;
  };
  const firstVerify = await app.inject({ method: "POST", url: "/auth/magic-link/verify", payload: { token: tokenFrom(0) } });
  assert.equal(firstVerify.statusCode, 200);
  const secondVerify = await app.inject({ method: "POST", url: "/auth/magic-link/verify", payload: { token: tokenFrom(1) } });
  assert.equal(secondVerify.statusCode, 200);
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

test("/me profile update changes only the authenticated user's display name and audits the change", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);

  const unauthenticated = await app.inject({ method: "PATCH", url: "/me", payload: { displayName: "Nyt navn" } });
  assert.equal(unauthenticated.statusCode, 401);

  const empty = await app.inject({
    method: "PATCH", url: "/me",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { displayName: "   " },
  });
  assert.equal(empty.statusCode, 400);

  const updated = await app.inject({
    method: "PATCH", url: "/me",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { displayName: "Maria Ny" },
  });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().user.displayName, "Maria Ny");
  assert.equal(updated.json().user.email, emails.teacher);
  assert.equal(state.users[ids.teacher]?.displayName, "Maria Ny");
  assert.equal(state.users[ids.student]?.displayName, "Alma Jensen");
  assert.ok(state.auditEvents.some((event) => event.actorId === ids.teacher && event.action === "user.profile.updated"));
  await app.close();
});

test("teachers invite students and the relationship lifecycle is enforced", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const outsiderToken = await login(app, emails.outsider);

  const unauthenticated = await app.inject({ method: "GET", url: "/relationships" });
  assert.equal(unauthenticated.statusCode, 401);

  const invited = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail: "Ny.Elev@Example.test", studentName: "Ny Elev" },
  });
  assert.equal(invited.statusCode, 201);
  assert.equal(invited.json().status, "PENDING");
  assert.equal(invited.json().student.email, "ny.elev@example.test");
  const relationshipId = invited.json().id as string;

  const duplicate = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail: "ny.elev@example.test" },
  });
  assert.equal(duplicate.statusCode, 409);

  const selfInvite = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail: emails.teacher },
  });
  assert.equal(selfInvite.statusCode, 400);

  const invalidEmail = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail: "ikke-en-mail" },
  });
  assert.equal(invalidEmail.statusCode, 400);

  const acceptAsTeacher = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/accept`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(acceptAsTeacher.statusCode, 403);

  const acceptAsOutsider = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/accept`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(acceptAsOutsider.statusCode, 403);

  const teacherList = await app.inject({ method: "GET", url: "/relationships", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.equal(teacherList.statusCode, 200);
  assert.equal(teacherList.json().length, 2);
  assert.ok(teacherList.json().some((link: { id: string; status: string }) => link.id === relationshipId && link.status === "PENDING"));

  const newStudentToken = await login(app, "ny.elev@example.test");

  const accepted = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/accept`,
    headers: { authorization: `Bearer ${newStudentToken}` },
  });
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.json().status, "ACTIVE");
  assert.ok(accepted.json().startsAt);

  const acceptAgain = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/accept`,
    headers: { authorization: `Bearer ${newStudentToken}` },
  });
  assert.equal(acceptAgain.statusCode, 409);

  const declineInvite = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail: "decline@example.test", studentName: "Afvisende elev" },
  });
  assert.equal(declineInvite.statusCode, 201);
  const declineId = declineInvite.json().id as string;
  const declineStudentToken = await login(app, "decline@example.test");

  const declineAsTeacher = await app.inject({
    method: "POST",
    url: `/relationships/${declineId}/decline`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(declineAsTeacher.statusCode, 403);

  const declineAsOutsider = await app.inject({
    method: "POST",
    url: `/relationships/${declineId}/decline`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(declineAsOutsider.statusCode, 403);

  const declined = await app.inject({
    method: "POST",
    url: `/relationships/${declineId}/decline`,
    headers: { authorization: `Bearer ${declineStudentToken}` },
  });
  assert.equal(declined.statusCode, 200);
  assert.equal(declined.json().status, "DECLINED");
  assert.ok(declined.json().endsAt);

  const declineAgain = await app.inject({
    method: "POST",
    url: `/relationships/${declineId}/decline`,
    headers: { authorization: `Bearer ${declineStudentToken}` },
  });
  assert.equal(declineAgain.statusCode, 409);

  const revoke = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail: emails.outsider },
  });
  assert.equal(revoke.statusCode, 201);
  const pendingId = revoke.json().id as string;
  const revokeAsStudent = await app.inject({
    method: "POST",
    url: `/relationships/${pendingId}/end`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(revokeAsStudent.statusCode, 403);
  const revoked = await app.inject({
    method: "POST",
    url: `/relationships/${pendingId}/end`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(revoked.statusCode, 200);
  assert.equal(revoked.json().status, "REVOKED");

  const ended = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/end`,
    headers: { authorization: `Bearer ${newStudentToken}` },
  });
  assert.equal(ended.statusCode, 200);
  assert.equal(ended.json().status, "ENDED");

  const endAgain = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/end`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(endAgain.statusCode, 409);

  const studentList = await app.inject({ method: "GET", url: "/relationships", headers: { authorization: `Bearer ${newStudentToken}` } });
  assert.equal(studentList.statusCode, 200);
  assert.equal(studentList.json().length, 1);
  assert.equal(studentList.json()[0].status, "ENDED");

  const actions = state.auditEvents.map((event) => event.action);
  assert.ok(actions.includes("relationship.invited"));
  assert.ok(actions.includes("relationship.accepted"));
  assert.ok(actions.includes("relationship.declined"));
  assert.ok(actions.includes("relationship.revoked"));
  assert.ok(actions.includes("relationship.ended"));
  await app.close();
});

test("a student can only have one active teacher", async () => {
  const { prisma } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const secondTeacherToken = await login(app, emails.outsider);
  const studentToken = await login(app, emails.student);

  const blockedInvite = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${secondTeacherToken}` },
    payload: { studentEmail: emails.student },
  });
  assert.equal(blockedInvite.statusCode, 409);

  const ended = await app.inject({
    method: "POST",
    url: `/relationships/${ids.relationship}/end`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(ended.statusCode, 200);

  const invited = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${secondTeacherToken}` },
    payload: { studentEmail: emails.student },
  });
  assert.equal(invited.statusCode, 201);
  const secondRelationshipId = invited.json().id as string;

  const accepted = await app.inject({
    method: "POST",
    url: `/relationships/${secondRelationshipId}/accept`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.json().status, "ACTIVE");

  const blockedAgain = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail: emails.student },
  });
  assert.equal(blockedAgain.statusCode, 409);

  await app.close();
});

test("accepting an invitation creates a progression profile the teacher can retarget", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);

  const invited = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail: "profile-elev@example.test" },
  });
  assert.equal(invited.statusCode, 201);
  const studentId = invited.json().student.id as string;
  const relationshipId = invited.json().id as string;

  const newStudentToken = await login(app, "profile-elev@example.test");
  const accepted = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/accept`,
    headers: { authorization: `Bearer ${newStudentToken}` },
  });
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.json().progressionProfile.currentLevel.number, 1);
  assert.equal(accepted.json().progressionProfile.targetLevel.number, 2);
  assert.equal(Object.keys(state.profiles).length, 1);

  const unauthenticated = await app.inject({
    method: "PUT",
    url: `/teacher/students/${studentId}/progression-profile`,
    payload: { targetLevelNumber: 3 },
  });
  assert.equal(unauthenticated.statusCode, 401);

  const asStudent = await app.inject({
    method: "PUT",
    url: `/teacher/students/${studentId}/progression-profile`,
    headers: { authorization: `Bearer ${newStudentToken}` },
    payload: { targetLevelNumber: 3 },
  });
  assert.equal(asStudent.statusCode, 404);

  const outsiderId = ids.outsider;
  const unknownStudent = await app.inject({
    method: "PUT",
    url: `/teacher/students/${outsiderId}/progression-profile`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { targetLevelNumber: 3 },
  });
  assert.equal(unknownStudent.statusCode, 404);

  const tooLow = await app.inject({
    method: "PUT",
    url: `/teacher/students/${studentId}/progression-profile`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { targetLevelNumber: 1 },
  });
  assert.equal(tooLow.statusCode, 409);

  const invalid = await app.inject({
    method: "PUT",
    url: `/teacher/students/${studentId}/progression-profile`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { targetLevelNumber: 9 },
  });
  assert.equal(invalid.statusCode, 400);

  const retargeted = await app.inject({
    method: "PUT",
    url: `/teacher/students/${studentId}/progression-profile`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { targetLevelNumber: 4 },
  });
  assert.equal(retargeted.statusCode, 200);
  assert.equal(retargeted.json().currentLevel.number, 1);
  assert.equal(retargeted.json().targetLevel.number, 4);

  const actions = state.auditEvents.map((event) => event.action);
  assert.ok(actions.includes("progression_profile.target_set"));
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
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const asStudent = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Skala" },
  });
  assert.equal(asStudent.statusCode, 403);
  assert.equal(state.notifications.filter((notification) => notification.type === "ASSIGNMENT_CREATED").length, 0);

  const asTeacher = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "G-dur skala",
      steps: [{ title: "Skala opad" }, { title: "Skala nedad" }],
      passages: [{ anchor: anchorFor(ids.pieceVersion, "measure-1", "measure-2"), tempoBpm: 60 }],
    },
  });
  assert.equal(asTeacher.statusCode, 201);
  const payload = asTeacher.json();
  assert.deepEqual(payload.steps.map((step: { position: number }) => step.position), [1, 2]);
  const assignmentNotifications = state.notifications.filter((notification) => notification.type === "ASSIGNMENT_CREATED");
  assert.equal(assignmentNotifications.length, 1);
  assert.equal(assignmentNotifications[0]?.userId, ids.student);
  assert.equal(assignmentNotifications[0]?.href, "/student#mine-lektier");
  await app.close();
});

test("assignments initialize immutable base-linked teacher and student score layers", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const outsiderToken = await login(app, emails.outsider);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Lagtest" },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const teacherView = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}/score-layers`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherView.statusCode, 200);
  const result = teacherView.json();
  assert.equal(result.basePieceVersionId, ids.pieceVersion);
  assert.deepEqual(result.layers.map((layer: { kind: string }) => layer.kind).sort(), ["STUDENT", "TEACHER"]);
  for (const layer of result.layers as { basePieceVersionId: string; currentRevision: number; revisions: { revision: number; content: unknown }[] }[]) {
    assert.equal(layer.basePieceVersionId, ids.pieceVersion);
    assert.equal(layer.currentRevision, 1);
    assert.equal(layer.revisions.length, 1);
    assert.equal(layer.revisions[0].revision, 1);
    assert.deepEqual(layer.revisions[0].content, { schema: "pil.score-layer-content", version: 1, entries: [] });
  }

  const studentView = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}/score-layers`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentView.statusCode, 200);

  const outsiderView = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}/score-layers`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderView.statusCode, 403);
  assert.equal(state.scoreLayers.length, 2);
  assert.equal(state.scoreLayerRevisions.length, 2);
  await app.close();
});


test("score-layer event anchors must resolve to the exact immutable score event", async () => {
  const { prisma } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const created = await app.inject({
    method: "POST", url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Eventankre" },
  });
  const assignmentId = created.json().id as string;
  const anchor = {
    type: "event", pieceVersionId: ids.pieceVersion, partId: "P1", measureId: "measure-1",
    staffId: "staff-1", voiceId: "voice-1", eventId: "event-1",
  };
  const content = {
    schema: "pil.score-layer-content", version: 1,
    entries: [{ id: "valid-event", type: "correction", operation: "set_pitch", target: anchor, pitch: { step: "D", alter: 0, octave: 4 } }],
  };
  const valid = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/revisions`,
    headers: { authorization: `Bearer ${studentToken}` }, payload: { expectedRevision: 1, content },
  });
  assert.equal(valid.statusCode, 201);

  const invalidProposal = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/proposals`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      expectedRevision: 2,
      proposal: {
        schema: "pil.score-layer-proposal", version: 1, targetEntryId: "valid-event",
        changes: [{ id: "invalid-proposal-event", type: "correction", operation: "set_pitch",
          target: { ...anchor, eventId: "not-in-the-base-score" }, pitch: { step: "E", alter: 0, octave: 4 } }],
      },
    },
  });
  assert.equal(invalidProposal.statusCode, 400);
  assert.match(invalidProposal.json().error, /does not match an event/);

  const mismatched = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/revisions`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { expectedRevision: 2, content: { ...content, entries: [{ ...content.entries[0], target: { ...anchor, eventId: "event-does-not-exist" } }] } },
  });
  assert.equal(mismatched.statusCode, 400);
  assert.match(mismatched.json().error, /does not match an event/);

  const forgedMetadata = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/revisions`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { expectedRevision: 2, content: { ...content, entries: [{ ...content.entries[0], target: { ...anchor, voiceId: "voice-2" } }] } },
  });
  assert.equal(forgedMetadata.statusCode, 400);
  await app.close();
});

test("score layers preserve ownership and teacher proposals require student approval", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Laglivscyklus" },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;
  const eventAnchor = {
    type: "event", pieceVersionId: ids.pieceVersion, partId: "P1",
    measureId: "measure-1", staffId: "staff-1", voiceId: "voice-1", eventId: "event-1",
  };
  const initialStudentContent = {
    schema: "pil.score-layer-content", version: 1,
    entries: [{
      id: "student-correction-1", type: "correction", operation: "set_pitch",
      target: eventAnchor, pitch: { step: "C", alter: 0, octave: 4 },
    }],
  };
  const studentWrite = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/revisions`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { expectedRevision: 1, content: initialStudentContent },
  });
  assert.equal(studentWrite.statusCode, 201);
  assert.equal(studentWrite.json().revision, 2);

  const forbiddenTeacherWrite = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/revisions`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedRevision: 2, content: initialStudentContent },
  });
  assert.equal(forbiddenTeacherWrite.statusCode, 403);

  const proposal = {
    schema: "pil.score-layer-proposal", version: 1, targetEntryId: "student-correction-1",
    changes: [{
      id: "teacher-proposed-correction-1", type: "correction", operation: "set_pitch",
      target: eventAnchor, pitch: { step: "D", alter: 0, octave: 4 },
    }],
  };
  const proposed = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/proposals`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedRevision: 2, proposal, reason: "Ret denne tone" },
  });
  assert.equal(proposed.statusCode, 201);
  assert.equal(proposed.json().status, "PENDING");

  const beforeApproval = state.scoreLayers.find((layer) => layer.kind === "STUDENT");
  assert.equal(beforeApproval?.currentRevision, 2);
  assert.equal(state.scoreLayerRevisions.filter((revision) => revision.layerId === beforeApproval?.id).length, 2);

  const teacherDecision = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/proposals/${proposed.json().id}/decision`,
    headers: { authorization: `Bearer ${teacherToken}` }, payload: { decision: "accept" },
  });
  assert.equal(teacherDecision.statusCode, 403);

  const accepted = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/proposals/${proposed.json().id}/decision`,
    headers: { authorization: `Bearer ${studentToken}` }, payload: { decision: "accept" },
  });
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.json().revision.revision, 3);
  assert.equal(accepted.json().proposal.status, "ACCEPTED");
  assert.equal(accepted.json().proposal.acceptedRevisionId, accepted.json().revision.id);
  const finalContent = accepted.json().revision.content;
  assert.equal(finalContent.entries.length, 1);
  assert.equal(finalContent.entries[0].id, "teacher-proposed-correction-1");
  assert.equal(finalContent.entries[0].pitch.step, "D");

  const staleWrite = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/revisions`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { expectedRevision: 2, content: initialStudentContent },
  });
  assert.equal(staleWrite.statusCode, 409);
  await app.close();
});

test("ended relationships block teacher score-layer writes but preserve student edits", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const created = await app.inject({
    method: "POST", url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Afsluttet relation" },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;
  const target = {
    type: "event", pieceVersionId: ids.pieceVersion, partId: "P1",
    measureId: "measure-1", staffId: "staff-1", voiceId: "voice-1", eventId: "event-1",
  };
  const studentContent = {
    schema: "pil.score-layer-content", version: 1,
    entries: [{ id: "student-correction", type: "correction", operation: "set_pitch", target, pitch: { step: "C", alter: 0, octave: 4 } }],
  };
  const firstStudentWrite = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/revisions`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { expectedRevision: 1, content: studentContent },
  });
  assert.equal(firstStudentWrite.statusCode, 201);

  const ended = await app.inject({
    method: "POST", url: `/relationships/${ids.relationship}/end`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(ended.statusCode, 200);
  assert.equal(state.relationships[ids.relationship].status, "ENDED");

  const teacherRevision = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/teacher/revisions`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedRevision: 1, content: { schema: "pil.score-layer-content", version: 1, entries: [] } },
  });
  assert.equal(teacherRevision.statusCode, 403);

  const teacherProposal = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/proposals`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      expectedRevision: 2,
      proposal: {
        schema: "pil.score-layer-proposal", version: 1, targetEntryId: "student-correction",
        changes: [{ id: "teacher-change", type: "correction", operation: "set_pitch", target, pitch: { step: "D", alter: 0, octave: 4 } }],
      },
    },
  });
  assert.equal(teacherProposal.statusCode, 403);

  const studentRevision = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/revisions`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { expectedRevision: 2, content: studentContent },
  });
  assert.equal(studentRevision.statusCode, 201);
  assert.equal(studentRevision.json().revision, 3);
  await app.close();
});

test("rejecting a teacher score proposal records the decision without changing student revision", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const created = await app.inject({
    method: "POST", url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Afvisningstest" },
  });
  const assignmentId = created.json().id as string;
  const target = {
    type: "event", pieceVersionId: ids.pieceVersion, partId: "P1",
    measureId: "measure-1", staffId: "staff-1", voiceId: "voice-1", eventId: "event-1",
  };
  const content = {
    schema: "pil.score-layer-content", version: 1,
    entries: [{ id: "student-correction", type: "correction", operation: "set_pitch", target, pitch: { step: "C", alter: 0, octave: 4 } }],
  };
  const write = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/revisions`,
    headers: { authorization: `Bearer ${studentToken}` }, payload: { expectedRevision: 1, content },
  });
  assert.equal(write.statusCode, 201);
  const proposal = {
    schema: "pil.score-layer-proposal", version: 1, targetEntryId: "student-correction",
    changes: [{ id: "teacher-change", type: "correction", operation: "set_pitch", target, pitch: { step: "D", alter: 0, octave: 4 } }],
  };
  const proposed = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/proposals`,
    headers: { authorization: `Bearer ${teacherToken}` }, payload: { expectedRevision: 2, proposal },
  });
  assert.equal(proposed.statusCode, 201);
  const rejected = await app.inject({
    method: "POST", url: `/assignments/${assignmentId}/score-layers/student/proposals/${proposed.json().id}/decision`,
    headers: { authorization: `Bearer ${studentToken}` }, payload: { decision: "reject" },
  });
  assert.equal(rejected.statusCode, 200);
  assert.equal(rejected.json().proposal.status, "REJECTED");
  const studentLayer = state.scoreLayers.find((layer) => layer.kind === "STUDENT");
  assert.equal(studentLayer?.currentRevision, 2);
  assert.equal(state.scoreLayerRevisions.filter((revision) => revision.layerId === studentLayer?.id).length, 2);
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

test("practice sessions enforce one open session and server-validated endedAt", async () => {
  const { prisma } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Sessionlivscyklus" },
  });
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

  const atStart = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { endedAt: new Date(startedAt).toISOString() },
  });
  assert.equal(atStart.statusCode, 400);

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
  assert.ok(validEnd.json().endedAt);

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
});

test("reflection sharing targets the relationship attached to the session assignment", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const primaryTeacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const secondTeacherId = "99999999-9999-4999-8999-999999999999";
  const secondRelationshipId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab";
  const secondTeacherEmail = "second-teacher@example.test";
  state.users[secondTeacherId] = {
    id: secondTeacherId,
    displayName: "Anden underviser",
    email: secondTeacherEmail,
    role: "TEACHER",
    status: "ACTIVE",
  };
  state.relationships[secondRelationshipId] = {
    id: secondRelationshipId,
    status: "ACTIVE",
    teacherId: secondTeacherId,
    studentId: ids.student,
    organizationId: null,
    startsAt: null,
    endsAt: null,
    invitationEmailStatus: "NOT_SENT",
    invitationEmailAttempts: 0,
    invitationEmailLastError: null,
    invitationEmailSentAt: null,
  };
  const secondTeacherToken = await login(app, secondTeacherEmail);
  const assignment = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${secondTeacherToken}` },
    payload: {
      relationshipId: secondRelationshipId,
      pieceVersionId: ids.pieceVersion,
      title: "Lektie hos anden underviser",
      steps: [{ title: "Gentag passagen" }],
    },
  });
  assert.equal(assignment.statusCode, 201);
  const assignmentId = assignment.json().id as string;
  const session = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId },
  });
  assert.equal(session.statusCode, 201);
  const sessionId = session.json().id as string;
  const savedAndShared = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { reflection: "Jeg skal øve venstre hånd langsommere.", reflectionShared: true },
  });
  assert.equal(savedAndShared.statusCode, 200);

  const firstTeacherSessions = await app.inject({
    method: "GET",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${primaryTeacherToken}` },
  });
  assert.equal(firstTeacherSessions.statusCode, 200);
  assert.equal(firstTeacherSessions.json().some((item: { id: string }) => item.id === sessionId), false);

  const secondTeacherSessions = await app.inject({
    method: "GET",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${secondTeacherToken}` },
  });
  assert.equal(secondTeacherSessions.statusCode, 200);
  const visible = secondTeacherSessions.json().find((item: { id: string }) => item.id === sessionId);
  assert.ok(visible);
  assert.equal(visible.reflection, "Jeg skal øve venstre hånd langsommere.");
  assert.equal(visible.reflectionShared, true);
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

test("afsluttet relation blokerer skrivninger, men eleven beholder sin historik", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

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
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const asset = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, pieceVersionId: ids.pieceVersion, format: "audio/webm", sharingScope: "ASSIGNMENT" },
  });
  assert.equal(asset.statusCode, 201);
  const assetId = asset.json().id as string;

  const sessionBefore = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId },
  });
  assert.equal(sessionBefore.statusCode, 201);
  const sessionId = sessionBefore.json().id as string;

  state.relationships[ids.relationship].status = "ENDED";

  const list = await app.inject({ method: "GET", url: "/assignments", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.equal(list.statusCode, 200);
  assert.equal(list.json().length, 0);

  const detail = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(detail.statusCode, 404);

  // Elevens egen lektie- og øvehistorik forbliver synlig efter afslutning (ADR 0007).
  const studentList = await app.inject({ method: "GET", url: "/assignments", headers: { authorization: `Bearer ${studentToken}` } });
  assert.equal(studentList.statusCode, 200);
  assert.equal(studentList.json().length, 1);

  const studentDetail = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentDetail.statusCode, 200);

  const session = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId },
  });
  assert.equal(session.statusCode, 409);

  const sessionList = await app.inject({
    method: "GET",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(sessionList.statusCode, 200);
  assert.equal(sessionList.json().length, 1);

  const patchSession = await app.inject({
    method: "PATCH",
    url: `/practice-sessions/${sessionId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { reflection: "efter afslutning" },
  });
  assert.equal(patchSession.statusCode, 409);

  const progressUpdate = await app.inject({
    method: "PUT",
    url: `/practice-sessions/${sessionId}/progress`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { stepId: state.steps[0].id },
  });
  assert.equal(progressUpdate.statusCode, 409);

  const feedback = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "efter afslutning" },
  });
  assert.equal(feedback.statusCode, 409);

  const upload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("optagelse"),
  });
  assert.equal(upload.statusCode, 409);
  await app.close();
});

test("students manage their own notes", async () => {
  const { storage } = memoryStorage();
  const app = await buildServer({ prisma: setupFake().prisma, sourceStorage: storage });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const outsiderToken = await login(app, emails.outsider);

  const anonymous = await app.inject({ method: "GET", url: "/notes" });
  assert.equal(anonymous.statusCode, 401);

  const scoreUpload = await app.inject({
    method: "POST",
    url: `/piece-versions/${ids.pieceVersion}/score`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/octet-stream" },
    payload: makeMxlArchive(),
  });
  assert.equal(scoreUpload.statusCode, 201);
  const uploadedStructure = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/structure`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(uploadedStructure.statusCode, 200);
  assert.ok(uploadedStructure.json().events.length > 0);
  assert.equal(uploadedStructure.json().events[0].partId, "P1");

  // The source score must exist before an assignment locks its base PieceVersion.
  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Skala" },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const structure = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/structure`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  const firstMeasureId = (structure.json().measures as { id: string }[])[0].id;

  const note = await app.inject({
    method: "POST",
    url: "/notes",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { assignmentId, content: "H\u00f8jre h\u00e5nd skal v\u00e6re rolig.", anchor: anchorFor(ids.pieceVersion, firstMeasureId) },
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
  const recordingUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("analysis-pipeline-fixture"),
  });
  assert.equal(recordingUpload.statusCode, 200);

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

  const studentJobDetail = await app.inject({
    method: "GET",
    url: `/analysis-jobs/${jobId}`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentJobDetail.statusCode, 403);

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

test("audio asset sharing and deletion enforce ownership, active relations, storage deletion outbox and audit", async () => {
  const { storage, files } = memoryStorage();
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma, audioStorage: storage });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const outsiderToken = await login(app, emails.outsider);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Bibliotekstest" },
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
  const assetId = recording.json().id as string;
  const upload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("library-audio"),
  });
  assert.equal(upload.statusCode, 200);
  assert.equal(files.size, 1);
  const [storedKey] = [...files.keys()];

  const foreignPatch = await app.inject({
    method: "PATCH",
    url: `/audio-assets/${assetId}`,
    headers: { authorization: `Bearer ${outsiderToken}` },
    payload: { sharingScope: "TEACHER" },
  });
  assert.equal(foreignPatch.statusCode, 403);
  const teacherPatch = await app.inject({
    method: "PATCH",
    url: `/audio-assets/${assetId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { sharingScope: "TEACHER" },
  });
  assert.equal(teacherPatch.statusCode, 403);
  const invalidPatch = await app.inject({
    method: "PATCH",
    url: `/audio-assets/${assetId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { sharingScope: "PUBLIC" },
  });
  assert.equal(invalidPatch.statusCode, 400);

  const shared = await app.inject({
    method: "PATCH",
    url: `/audio-assets/${assetId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { sharingScope: "TEACHER" },
  });
  assert.equal(shared.statusCode, 200);
  assert.equal(shared.json().sharingScope, "TEACHER");
  assert.equal("storageKey" in shared.json(), false);
  const teacherList = await app.inject({ method: "GET", url: "/audio-assets", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.ok(teacherList.json().some((item: { id: string }) => item.id === assetId));

  const revoked = await app.inject({
    method: "PATCH",
    url: `/audio-assets/${assetId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { sharingScope: "PRIVATE" },
  });
  assert.equal(revoked.statusCode, 200);
  const teacherListAfterRevoke = await app.inject({ method: "GET", url: "/audio-assets", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.equal(teacherListAfterRevoke.json().some((item: { id: string }) => item.id === assetId), false);

  state.relationships[ids.relationship].status = "ENDED";
  const shareAfterEnd = await app.inject({
    method: "PATCH",
    url: `/audio-assets/${assetId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { sharingScope: "TEACHER" },
  });
  assert.equal(shareAfterEnd.statusCode, 409);
  const revokeAfterEnd = await app.inject({
    method: "PATCH",
    url: `/audio-assets/${assetId}`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { sharingScope: "PRIVATE" },
  });
  assert.equal(revokeAfterEnd.statusCode, 200);

  const foreignDelete = await app.inject({ method: "DELETE", url: `/audio-assets/${assetId}`, headers: { authorization: `Bearer ${outsiderToken}` } });
  assert.equal(foreignDelete.statusCode, 403);
  assert.equal(files.size, 1);
  const deleted = await app.inject({ method: "DELETE", url: `/audio-assets/${assetId}`, headers: { authorization: `Bearer ${studentToken}` } });
  assert.equal(deleted.statusCode, 204);
  assert.equal(files.size, 1);
  assert.equal(state.audioAssets.some((item) => item.id === assetId), false);
  assert.equal(state.storageDeletionJobs.length, 1);
  assert.equal(state.storageDeletionJobs[0]?.storageKey, storedKey);
  assert.equal(state.storageDeletionJobs[0]?.status, "PENDING");
  const actions = state.auditEvents.map((event) => event.action);
  assert.ok(actions.includes("audio_asset.sharing_updated"));
  assert.ok(actions.includes("audio_asset.deleted"));

  const missing = await app.inject({ method: "DELETE", url: `/audio-assets/${assetId}`, headers: { authorization: `Bearer ${studentToken}` } });
  assert.equal(missing.statusCode, 404);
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

test("feedback can point to a place in the score via a musical anchor", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Menuet" },
  });
  const assignmentId = created.json().id as string;

  const invalid = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "Forkert nodeversion", anchor: anchorFor("99999999-9999-4999-8999-999999999999") },
  });
  assert.equal(invalid.statusCode, 400);

  const anchored = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "Lyt til takt 1 igen.", anchor: anchorFor(ids.pieceVersion) },
  });
  assert.equal(anchored.statusCode, 201);
  assert.ok(anchored.json().anchor);
  assert.equal(anchored.json().anchor.selection.start.measureId, "measure-1");

  const studentList = await app.inject({
    method: "GET",
    url: "/feedback",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentList.statusCode, 200);
  assert.equal(studentList.json().length, 1);
  assert.ok(studentList.json()[0].anchor);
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
  const privateUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${privateRecording.json().id}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("private-analysis-fixture"),
  });
  assert.equal(privateUpload.statusCode, 200);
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
  const sharedUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${sharedRecording.json().id}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("shared-analysis-fixture"),
  });
  assert.equal(sharedUpload.statusCode, 200);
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

test("muse bridge observation posts are idempotent with Idempotency-Key", async () => {
  const { prisma, state } = setupFake();
  const { storage } = memoryStorage();
  const app = await buildServer({ prisma, audioStorage: storage, museBridgeApiKey: "muse-test-key" });
  const bridgeHeaders = { "x-api-key": "muse-test-key" };
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Idempotens" },
  });
  const assignmentId = created.json().id as string;
  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", sharingScope: "PRIVATE" },
  });
  const assetId = recording.json().id as string;
  const upload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("idempotency-fixture"),
  });
  assert.equal(upload.statusCode, 200);
  const job = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/analysis-jobs`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: {},
  });
  assert.equal(job.statusCode, 202);
  const jobId = job.json().id as string;
  const claim = await app.inject({ method: "POST", url: `/bridge/analysis-jobs/${jobId}/claim`, headers: bridgeHeaders });
  assert.equal(claim.statusCode, 200);
  const workerHeaders = { ...bridgeHeaders, "x-worker-lease-token": claim.json().leaseToken as string };

  const payload = { observations: [{ kind: "tempo", confidence: 0.8 }] };
  const post = (key: string) => app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/observations`,
    headers: { ...workerHeaders, "idempotency-key": key },
    payload,
  });

  const first = await post("batch-1");
  assert.equal(first.statusCode, 201);
  assert.equal(first.json().length, 1);
  const firstIds = first.json().map((item: { id: string }) => item.id);

  const replay = await post("batch-1");
  assert.equal(replay.statusCode, 200);
  assert.deepEqual(replay.json().map((item: { id: string }) => item.id), firstIds);
  assert.equal(state.observations.length, 1);
  assert.equal(state.observationRequests.length, 1);

  const newBatch = await post("batch-2");
  assert.equal(newBatch.statusCode, 201);
  assert.equal(newBatch.json().length, 1, "A new idempotency key returns only its own observation batch.");
  assert.equal(state.observations.length, 2);
  assert.equal(state.observationRequests.length, 2);

  const replayFirstAfterSecondBatch = await post("batch-1");
  assert.equal(replayFirstAfterSecondBatch.statusCode, 200);
  assert.deepEqual(replayFirstAfterSecondBatch.json().map((item: { id: string }) => item.id), firstIds);

  const keyReuseWithDifferentPayload = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/observations`,
    headers: { ...workerHeaders, "idempotency-key": "batch-1" },
    payload: { observations: [{ kind: "tempo", confidence: 0.9 }] },
  });
  assert.equal(keyReuseWithDifferentPayload.statusCode, 409);
  assert.equal(state.observations.length, 2, "Reusing a key with a different payload must not write observations.");

  const invalidKey = await post("x".repeat(201));
  assert.equal(invalidKey.statusCode, 400);
  await app.close();
});

test("muse bridge retry endpoint requeues temporary failures with backoff and fails at max attempts", async () => {
  const { prisma, state } = setupFake();
  const { storage } = memoryStorage();
  const app = await buildServer({ prisma, audioStorage: storage, museBridgeApiKey: "muse-test-key" });
  const bridgeHeaders = { "x-api-key": "muse-test-key" };
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Retry" },
  });
  const assignmentId = created.json().id as string;
  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", sharingScope: "PRIVATE" },
  });
  const assetId = recording.json().id as string;
  const upload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("retry-fixture"),
  });
  assert.equal(upload.statusCode, 200);
  const job = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/analysis-jobs`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: {},
  });
  assert.equal(job.statusCode, 202);
  const jobId = job.json().id as string;
  const claim = await app.inject({ method: "POST", url: `/bridge/analysis-jobs/${jobId}/claim`, headers: bridgeHeaders });
  assert.equal(claim.statusCode, 200);
  const workerHeaders = { ...bridgeHeaders, "x-worker-lease-token": claim.json().leaseToken as string };

  const first = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/retry`,
    headers: workerHeaders,
    payload: { error: "Mistral API svarede 503." },
  });
  assert.equal(first.statusCode, 200);
  assert.equal(first.json().status, "PENDING");
  assert.ok(first.json().nextAttemptAt);
  const queuedJob = state.analysisJobs.find((item) => item.id === jobId);
  assert.equal(queuedJob?.status, "PENDING");
  assert.ok(queuedJob?.nextAttemptAt);

  const blockedClaim = await app.inject({ method: "POST", url: `/bridge/analysis-jobs/${jobId}/claim`, headers: bridgeHeaders });
  assert.equal(blockedClaim.statusCode, 409);

  if (queuedJob) queuedJob.nextAttemptAt = new Date(Date.now() - 1000);
  const reclamed = await app.inject({ method: "POST", url: `/bridge/analysis-jobs/${jobId}/claim`, headers: bridgeHeaders });
  assert.equal(reclamed.statusCode, 200);
  const secondWorkerHeaders = { ...bridgeHeaders, "x-worker-lease-token": reclamed.json().leaseToken as string };

  const exhaustedJob = state.analysisJobs.find((item) => item.id === jobId);
  if (exhaustedJob) exhaustedJob.attempts = 3;
  const exhausted = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/retry`,
    headers: secondWorkerHeaders,
    payload: { error: "Transkun runtime svarede HTTP 503." },
  });
  assert.equal(exhausted.statusCode, 200);
  assert.equal(exhausted.json().status, "FAILED");
  assert.equal(exhaustedJob?.status, "FAILED");
  assert.match(exhaustedJob?.error ?? "", /maks 3/);
  const retryNotifications = state.notifications.filter((notification) => notification.type === "ANALYSIS_FAILED");
  assert.equal(retryNotifications.length, 1);
  assert.equal(retryNotifications[0]?.userId, ids.student);
  assert.equal(retryNotifications[0]?.body?.includes("Transkun"), false);
  await app.close();
});

test("muse bridge requires a configured API key", async () => {
  const unconfigured = await buildServer({ prisma: setupFake().prisma });
  const withoutKey = await unconfigured.inject({ method: "GET", url: "/bridge/analysis-jobs" });
  assert.equal(withoutKey.statusCode, 503);
  const withWrongKey = await unconfigured.inject({
    method: "GET",
    url: "/bridge/analysis-jobs",
    headers: { "x-api-key": "forkert" },
  });
  assert.equal(withWrongKey.statusCode, 503);
  await unconfigured.close();

  const configured = await buildServer({ prisma: setupFake().prisma, museBridgeApiKey: "korrekt" });
  const rejected = await configured.inject({
    method: "GET",
    url: "/bridge/analysis-jobs",
    headers: { "x-api-key": "forkert" },
  });
  assert.equal(rejected.statusCode, 401);
  await configured.close();
});

test("muse bridge drives the analysis pipeline from job to accepted interpretation", async () => {
  const { prisma, state } = setupFake();
  const { storage } = memoryStorage();
  const app = await buildServer({ prisma, audioStorage: storage, museBridgeApiKey: "muse-test-key" });
  const bridgeHeaders = { "x-api-key": "muse-test-key" };
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const outsiderToken = await login(app, emails.outsider);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Menuet, første del" },
  });
  const assignmentId = created.json().id as string;
  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", durationSec: 60, sharingScope: "TEACHER" },
  });
  const assetId = recording.json().id as string;
  const audioBytes = Buffer.from("muse-analysis-pipeline-fixture");
  const upload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: audioBytes,
  });
  assert.equal(upload.statusCode, 200);
  const job = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/analysis-jobs`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { engineName: "muse", engineVersion: "0.1" },
  });
  assert.equal(job.statusCode, 202);
  const jobId = job.json().id as string;
  const studentLayer = state.scoreLayers.find((layer) => layer.assignmentId === assignmentId && layer.kind === "STUDENT");
  const studentRevision = state.scoreLayerRevisions.find((revision) => revision.layerId === studentLayer?.id && revision.revision === studentLayer?.currentRevision);
  assert.equal(job.json().basePieceVersionId, ids.pieceVersion);
  assert.equal(job.json().studentScoreLayerRevisionId, studentRevision?.id);
  assert.ok(studentRevision, "analysis job must pin the current student score revision");

  // A later student edit must not change the score snapshot already attached to this job.
  const laterStudentEdit = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/score-layers/student/revisions`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { expectedRevision: 1, content: { schema: "pil.score-layer-content", version: 1, entries: [] } },
  });
  assert.equal(laterStudentEdit.statusCode, 201);
  assert.equal(laterStudentEdit.json().revision, 2);

  const queue = await app.inject({ method: "GET", url: "/bridge/analysis-jobs", headers: bridgeHeaders });
  assert.equal(queue.statusCode, 200);
  assert.equal(queue.json().length, 1);
  assert.equal(queue.json()[0].id, jobId);
  assert.ok(!JSON.stringify(queue.json()).includes("storageKey"));

  const claim = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(claim.statusCode, 200);
  assert.equal(claim.json().status, "RUNNING");
  const leaseToken = claim.json().leaseToken as string;
  const workerHeaders = { ...bridgeHeaders, "x-worker-lease-token": leaseToken };
  assert.equal(claim.json().basePieceVersionId, ids.pieceVersion);
  assert.equal(claim.json().studentScoreLayerRevisionId, studentRevision?.id);

  // The worker receives only the exact pinned student revision and immutable base events.
  const studentContent = {
    schema: "pil.score-layer-content",
    version: 1,
    entries: [{ id: "student-correction-1", type: "correction", operation: "set_pitch", targetEntryId: "score-event-1", pitch: { step: "D", octave: 4 } }],
  };
  if (studentRevision) studentRevision.content = studentContent;
  const teacherLayer = state.scoreLayers.find((layer) => layer.assignmentId === assignmentId && layer.kind === "TEACHER");
  const teacherRevision = state.scoreLayerRevisions.find((revision) => revision.layerId === teacherLayer?.id);
  if (teacherRevision) teacherRevision.content = {
    schema: "pil.score-layer-content",
    version: 1,
    entries: [{ id: "teacher-note", type: "annotation", annotationType: "comment", text: "teacher-only" }],
  };
  state.musicStructures[ids.pieceVersion] = {
    id: "music-structure-1",
    pieceVersionId: ids.pieceVersion,
    version: 1,
    measures: [{ id: "measure-1", number: 1 }],
    events: [{ id: "score-event-1", partId: "P1", measureId: "measure-1", staffId: "1", voiceId: "1", onset: { numerator: 0, denominator: 1 }, duration: { numerator: 1, denominator: 1 }, pitch: { step: "C", octave: 4 }, effectivePitch: { step: "C", octave: 4 } }],
  };
  const snapshot = await app.inject({
    method: "GET",
    url: `/bridge/analysis-jobs/${jobId}/score-snapshot`,
    headers: workerHeaders,
  });
  assert.equal(snapshot.statusCode, 200);
  assert.equal(snapshot.json().studentScoreLayerRevisionId, studentRevision?.id);
  assert.equal(snapshot.json().studentLayerRevision, 1);
  assert.deepEqual(snapshot.json().studentLayerContent, studentContent);
  assert.deepEqual(snapshot.json().baseScoreEvents, state.musicStructures[ids.pieceVersion]?.events);
  assert.ok(!JSON.stringify(snapshot.json()).includes("teacher-only"));

  const audioForWorker = await app.inject({
    method: "GET",
    url: `/bridge/analysis-jobs/${jobId}/audio`,
    headers: workerHeaders,
  });
  assert.equal(audioForWorker.statusCode, 200);
  assert.equal(Buffer.compare(audioForWorker.rawPayload, audioBytes), 0);

  const observations = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/observations`,
    headers: workerHeaders,
    payload: {
      observations: [
        { kind: "note_accuracy", confidence: 0.92, payload: { midi: 67, onsetSec: 0.4 } },
        { kind: "tempo", confidence: 0.75, anchor: { measureId: "p1-m3" } },
      ],
    },
  });
  assert.equal(observations.statusCode, 201);
  assert.equal(observations.json().length, 2);
  const observationIds = observations.json().map((item: { id: string }) => item.id);
  const observationReplayWithoutHeader = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/observations`,
    headers: workerHeaders,
    payload: {
      observations: [
        { kind: "note_accuracy", confidence: 0.92, payload: { midi: 67, onsetSec: 0.4 } },
        { kind: "tempo", confidence: 0.75, anchor: { measureId: "p1-m3" } },
      ],
    },
  });
  assert.equal(observationReplayWithoutHeader.statusCode, 200);
  assert.deepEqual(observationReplayWithoutHeader.json().map((item: { id: string }) => item.id), observationIds);

  const missingObservation = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/interpretations`,
    headers: workerHeaders,
    payload: { suggestion: "Forslag uden evidens" },
  });
  assert.equal(missingObservation.statusCode, 400);

  const foreignObservation = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/interpretations`,
    headers: workerHeaders,
    payload: { suggestion: "Forslag", observationIds: ["99999999-9999-4999-8999-999999999999"] },
  });
  assert.equal(foreignObservation.statusCode, 400);

  const interpretation = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/interpretations`,
    headers: workerHeaders,
    payload: {
      suggestion: "Overgangen til takt 4 går for hurtigt – prøv at øve den langsomt.",
      modelVersion: "mistral-small-latest",
      promptVersion: "pianist-feedback-v1",
      confidence: 0.81,
      observationIds,
    },
  });
  assert.equal(interpretation.statusCode, 201);
  assert.equal(interpretation.json().status, "SUGGESTED");
  const interpretationId = interpretation.json().id as string;

  const completed = await app.inject({
    method: "PATCH",
    url: `/bridge/analysis-jobs/${jobId}/status`,
    headers: workerHeaders,
    payload: { status: "COMPLETED" },
  });
  assert.equal(completed.statusCode, 200);
  const completedNotifications = state.notifications.filter((notification) => notification.type === "ANALYSIS_COMPLETED");
  assert.equal(completedNotifications.length, 1);
  assert.equal(completedNotifications[0]?.userId, ids.student);
  assert.equal(completedNotifications[0]?.href, "/student#mine-optagelser");
  const afterTerminal = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: workerHeaders,
  });
  assert.equal(afterTerminal.statusCode, 409);
  const observationsAfterTerminal = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/observations`,
    headers: workerHeaders,
    payload: { observations: [{ kind: "pitch" }] },
  });
  assert.equal(observationsAfterTerminal.statusCode, 409);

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
  assert.equal(detail.json().observations.length, 2);
  assert.equal(detail.json().interpretations.length, 1);

  const outsiderDecision = await app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/${interpretationId}/decision`,
    headers: { authorization: `Bearer ${outsiderToken}` },
    payload: { expectedDecisionVersion: 0, status: "ACCEPTED" },
  });
  assert.equal(outsiderDecision.statusCode, 403);

  const decision = await app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/${interpretationId}/decision`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 0, status: "ACCEPTED" },
  });
  assert.equal(decision.statusCode, 200);
  assert.equal(decision.json().status, "ACCEPTED");

  const secondDecision = await app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/${interpretationId}/decision`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 1, status: "REJECTED" },
  });
  assert.equal(secondDecision.statusCode, 409);

  assert.equal(state.empiricalEvents.length, 1);
  assert.equal(state.empiricalEvents[0].action, "ai_interpretation.accepted");
  assert.equal(state.empiricalEvents[0].interpretationId, interpretationId);
  assert.equal(state.empiricalEvents[0].studentRef, ids.student);

  const missingInterpretation = await app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/99999999-9999-4999-8999-999999999998/decision`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 0, status: "ACCEPTED" },
  });
  assert.equal(missingInterpretation.statusCode, 404);

  const aiFeedback = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "Godt arbejde – arbejd videre med tempoet.", interpretationId },
  });
  assert.equal(aiFeedback.statusCode, 201);
  assert.equal(aiFeedback.json().source, "AI_SUGGESTION");

  // A legacy AI feedback draft must be revalidated when it is published.
  const storedInterpretation = state.interpretations.find((item) => item.id === interpretationId);
  assert.ok(storedInterpretation);
  storedInterpretation.status = "SUGGESTED";
  const publishUnapprovedAiFeedback = await app.inject({
    method: "PATCH",
    url: `/feedback/${aiFeedback.json().id}`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { status: "SHARED" },
  });
  assert.equal(publishUnapprovedAiFeedback.statusCode, 409);
  storedInterpretation.status = "ACCEPTED";

  const wrongInterpretationFeedback = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "Pas ikke", interpretationId: "99999999-9999-4999-8999-999999999997" },
  });
  assert.equal(wrongInterpretationFeedback.statusCode, 400);

  await app.close();
});

test("kun underviseren kan beslutte AI-forslag, og mere evidens skjuler feedback for eleven", async () => {
  const { prisma, state } = setupFake();
  const { storage } = memoryStorage();
  const app = await buildServer({ prisma, audioStorage: storage, museBridgeApiKey: "muse-test-key" });
  const bridgeHeaders = { "x-api-key": "muse-test-key" };
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "AI-forslags-regler" },
  });
  const assignmentId = created.json().id as string;
  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", durationSec: 30, sharingScope: "TEACHER" },
  });
  const assetId = recording.json().id as string;
  const upload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("ai-suggestion-fixture"),
  });
  assert.equal(upload.statusCode, 200);
  const job = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/analysis-jobs`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { engineName: "muse", engineVersion: "0.1" },
  });
  const jobId = job.json().id as string;
  const claim = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(claim.statusCode, 200);
  const leaseToken = claim.json().leaseToken as string;
  const workerHeaders = { ...bridgeHeaders, "x-worker-lease-token": leaseToken };
  const observations = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/observations`,
    headers: workerHeaders,
    payload: { observations: [{ kind: "note_accuracy", confidence: 0.8, payload: { midi: 72 } }] },
  });
  assert.equal(observations.statusCode, 201);
  const observationId = observations.json()[0].id as string;
  const interpretation = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/interpretations`,
    headers: workerHeaders,
    payload: { suggestion: "Arbejd med langsom praksis af overgangen.", modelVersion: "mistral-small-latest", observationIds: [observationId] },
  });
  assert.equal(interpretation.statusCode, 201);
  const interpretationId = interpretation.json().id as string;
  const decisionUrl = `/analysis-jobs/${jobId}/interpretations/${interpretationId}/decision`;

  const studentAccept = await app.inject({
    method: "POST",
    url: decisionUrl,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { expectedDecisionVersion: 0, status: "ACCEPTED" },
  });
  assert.equal(studentAccept.statusCode, 403);

  const studentAdjust = await app.inject({
    method: "POST",
    url: decisionUrl,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { expectedDecisionVersion: 0, status: "ADJUSTED", adjustedText: "Elevens egen tekst" },
  });
  assert.equal(studentAdjust.statusCode, 403);

  const adjustWithoutText = await app.inject({
    method: "POST",
    url: decisionUrl,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 0, status: "ADJUSTED" },
  });
  assert.equal(adjustWithoutText.statusCode, 400);

  const adjusted = await app.inject({
    method: "POST",
    url: decisionUrl,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 0, status: "ADJUSTED", adjustedText: "Øv overgangen i halv tempo, først højre hånd alene." },
  });
  assert.equal(adjusted.statusCode, 200);
  assert.equal(adjusted.json().status, "ADJUSTED");
  assert.equal(adjusted.json().adjustedSuggestion, "Øv overgangen i halv tempo, først højre hånd alene.");

  const withdrawVisibleAdjustment = await app.inject({
    method: "POST",
    url: decisionUrl,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 1, status: "REQUEST_MORE_EVIDENCE" },
  });
  assert.equal(withdrawVisibleAdjustment.statusCode, 409);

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
  assert.equal(detail.json().interpretations[0].adjustedSuggestion, "Øv overgangen i halv tempo, først højre hånd alene.");

  const reAdjust = await app.inject({
    method: "POST",
    url: decisionUrl,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 1, status: "ADJUSTED", adjustedText: "Tilføj venstre hånd i andet forsøg." },
  });
  assert.equal(reAdjust.statusCode, 200);

  const accepted = await app.inject({
    method: "POST",
    url: decisionUrl,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 2, status: "ACCEPTED" },
  });
  assert.equal(accepted.statusCode, 200);

  const secondDecision = await app.inject({
    method: "POST",
    url: decisionUrl,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 3, status: "REJECTED" },
  });
  assert.equal(secondDecision.statusCode, 409);

  const secondInterpretation = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/interpretations`,
    headers: workerHeaders,
    payload: { suggestion: "Andet forslag", observationIds: [observationId] },
  });
  const secondId = secondInterpretation.json().id as string;
  const studentReject = await app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/${secondId}/decision`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { expectedDecisionVersion: 0, status: "REJECTED" },
  });
  assert.equal(studentReject.statusCode, 403);

  const studentRequestEvidence = await app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/${secondId}/decision`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { expectedDecisionVersion: 0, status: "REQUEST_MORE_EVIDENCE" },
  });
  assert.equal(studentRequestEvidence.statusCode, 403);

  state.users[ids.outsider].role = "TEACHER";
  const unrelatedTeacherToken = await login(app, emails.outsider);
  const unrelatedTeacherDecision = await app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/${secondId}/decision`,
    headers: { authorization: `Bearer ${unrelatedTeacherToken}` },
    payload: { expectedDecisionVersion: 0, status: "ACCEPTED" },
  });
  assert.equal(unrelatedTeacherDecision.statusCode, 403);

  const rejectedInterpretation = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/interpretations`,
    headers: workerHeaders,
    payload: { suggestion: "Forslag der skal afvises.", observationIds: [observationId] },
  });
  assert.equal(rejectedInterpretation.statusCode, 201);
  const rejectedId = rejectedInterpretation.json().id as string;

  const teacherReject = await app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/${rejectedId}/decision`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 0, status: "REJECTED" },
  });
  assert.equal(teacherReject.statusCode, 200);
  assert.equal(teacherReject.json().status, "REJECTED");

  const teacherRequestEvidence = await app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/${secondId}/decision`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 0, status: "REQUEST_MORE_EVIDENCE" },
  });
  assert.equal(teacherRequestEvidence.statusCode, 200);
  assert.equal(teacherRequestEvidence.json().status, "REQUEST_MORE_EVIDENCE");

  const blockedAiFeedback = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { content: "Må ikke deles endnu.", interpretationId: secondId },
  });
  assert.equal(blockedAiFeedback.statusCode, 409);

  const studentApprovedAnalyses = await app.inject({
    method: "GET",
    url: "/student/analysis-jobs",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentApprovedAnalyses.statusCode, 200);
  assert.equal(studentApprovedAnalyses.json()[0].interpretations.length, 1);
  assert.ok(studentApprovedAnalyses.json().every((job: { interpretations: { status: string }[] }) => job.interpretations.every((item) => item.status === "ACCEPTED" || item.status === "ADJUSTED")));

  const repeatRequestEvidence = await app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/${secondId}/decision`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 1, status: "REQUEST_MORE_EVIDENCE" },
  });
  assert.equal(repeatRequestEvidence.statusCode, 409);

  const concurrentInterpretation = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/interpretations`,
    headers: workerHeaders,
    payload: { suggestion: "Forslag til samtidighedstest.", observationIds: [observationId] },
  });
  const concurrentId = concurrentInterpretation.json().id as string;
  const concurrentUrl = `/analysis-jobs/${jobId}/interpretations/${concurrentId}/decision`;
  const initialConcurrentAdjustment = await app.inject({
    method: "POST",
    url: concurrentUrl,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { expectedDecisionVersion: 0, status: "ADJUSTED", adjustedText: "Første lærerjustering." },
  });
  assert.equal(initialConcurrentAdjustment.statusCode, 200);
  // The fake Prisma adapter is intentionally not a concurrent transaction engine.
  // Verify its compare-and-set primitive deterministically here; the PostgreSQL
  // integration test below exercises the complete HTTP race against a real database.
  const concurrentRow = state.interpretations.find((item) => item.id === concurrentId);
  assert.ok(concurrentRow);
  const expectedVersion = concurrentRow.decisionVersion;
  const concurrentUpdates = await Promise.all([
    prisma.aIInterpretation.updateMany({
      where: { id: concurrentId, decisionVersion: expectedVersion },
      data: { status: "ADJUSTED", adjustedSuggestion: "Samtidig justering A.", decisionVersion: { increment: 1 } },
    }),
    prisma.aIInterpretation.updateMany({
      where: { id: concurrentId, decisionVersion: expectedVersion },
      data: { status: "ADJUSTED", adjustedSuggestion: "Samtidig justering B.", decisionVersion: { increment: 1 } },
    }),
  ]);
  assert.deepEqual(concurrentUpdates.map((result) => result.count).sort(), [0, 1]);
  assert.equal(state.empiricalEvents.filter((event) => event.sourceRef === concurrentId).length, 1);

  const actions = state.empiricalEvents.map((event) => event.action);
  assert.ok(actions.includes("ai_interpretation.adjusted"));
  assert.ok(actions.includes("ai_interpretation.rejected"));
  assert.ok(actions.includes("ai_interpretation.request_more_evidence"));
  const adjustedEvent = state.empiricalEvents.find((event) => event.action === "ai_interpretation.adjusted");
  assert.equal((adjustedEvent?.context as { adjusted?: boolean } | null)?.adjusted, true);

  await app.close();
});

test("workeren henter lydfilen via broen, og jobkøen kræver atomisk claim", async () => {
  const { storage } = memoryStorage();
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma, audioStorage: storage, museBridgeApiKey: "muse-test-key" });
  const bridgeHeaders = { "x-api-key": "muse-test-key" };
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Worker-lyd" },
  });
  const assignmentId = created.json().id as string;
  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", durationSec: 45, sharingScope: "TEACHER" },
  });
  const assetId = recording.json().id as string;

  const audioBytes = Buffer.from("wav-lyd-til-muse-worker");
  const upload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: audioBytes,
  });
  assert.equal(upload.statusCode, 200);

  const job = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/analysis-jobs`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { engineName: "muse", engineVersion: "0.1" },
  });
  assert.equal(job.statusCode, 202);
  const jobId = job.json().id as string;

  const withoutKey = await app.inject({ method: "GET", url: `/bridge/analysis-jobs/${jobId}/audio` });
  assert.equal(withoutKey.statusCode, 401);

  const wrongKey = await app.inject({
    method: "GET",
    url: `/bridge/analysis-jobs/${jobId}/audio`,
    headers: { "x-api-key": "forkert" },
  });
  assert.equal(wrongKey.statusCode, 401);

  const download = await app.inject({
    method: "GET",
    url: `/bridge/analysis-jobs/${jobId}/audio`,
    headers: bridgeHeaders,
  });
  assert.equal(download.statusCode, 409, "worker must claim the job before downloading its audio");

  const premature = await app.inject({
    method: "PATCH",
    url: `/bridge/analysis-jobs/${jobId}/status`,
    headers: bridgeHeaders,
    payload: { status: "COMPLETED" },
  });
  assert.equal(premature.statusCode, 409);

  const firstClaim = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(firstClaim.statusCode, 200);
  assert.equal(firstClaim.json().status, "RUNNING");
  const leaseToken = firstClaim.json().leaseToken as string;
  const workerHeaders = { ...bridgeHeaders, "x-worker-lease-token": leaseToken };
  const claimedDownload = await app.inject({ method: "GET", url: `/bridge/analysis-jobs/${jobId}/audio`, headers: workerHeaders });
  assert.equal(claimedDownload.statusCode, 200);
  assert.equal(Buffer.compare(claimedDownload.rawPayload, audioBytes), 0);

  const secondClaim = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(secondClaim.statusCode, 409);

  const failureWithoutReason = await app.inject({
    method: "PATCH",
    url: `/bridge/analysis-jobs/${jobId}/status`,
    headers: workerHeaders,
    payload: { status: "FAILED" },
  });
  assert.equal(failureWithoutReason.statusCode, 400);

  const failure = await app.inject({
    method: "PATCH",
    url: `/bridge/analysis-jobs/${jobId}/status`,
    headers: workerHeaders,
    payload: { status: "FAILED", error: "Muse kunne ikke afkode optagelsen." },
  });
  assert.equal(failure.statusCode, 200);
  assert.equal(failure.json().status, "FAILED");
  assert.equal(failure.json().error, "Muse kunne ikke afkode optagelsen.");
  const failedNotifications = state.notifications.filter((notification) => notification.type === "ANALYSIS_FAILED");
  assert.equal(failedNotifications.length, 1);
  assert.equal(failedNotifications[0]?.userId, ids.student);
  assert.equal(failedNotifications[0]?.body?.includes("Muse kunne ikke afkode"), false);

  const claimAfterFailure = await app.inject({
    method: "POST",
    url: `/bridge/analysis-jobs/${jobId}/claim`,
    headers: bridgeHeaders,
  });
  assert.equal(claimAfterFailure.statusCode, 409);

  const actions = state.auditEvents.map((event) => event.action);
  assert.ok(actions.includes("audio_asset.worker_downloaded"));
  assert.ok(actions.includes("analysis_job.claimed"));
  assert.ok(actions.includes("analysis_job.failed"));

  await app.close();
});

test("audio files follow upload and access rules", async () => {
  const { storage, files } = memoryStorage();
  const app = await buildServer({ prisma: setupFake().prisma, audioStorage: storage });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const outsiderToken = await login(app, emails.outsider);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Lydfil-test" },
  });
  const assignmentId = created.json().id as string;

  const recording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", sharingScope: "TEACHER" },
  });
  const assetId = recording.json().id as string;

  const privateRecording = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { kind: "STUDENT_RECORDING", assignmentId, format: "audio/webm", sharingScope: "PRIVATE" },
  });
  const privateAssetId = privateRecording.json().id as string;

  const empty = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
  });
  assert.equal(empty.statusCode, 400);

  const foreign = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${outsiderToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("outsider"),
  });
  assert.equal(foreign.statusCode, 403);

  const teacherUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("teacher bytes"),
  });
  assert.equal(teacherUpload.statusCode, 403);

  const missingDownload = await app.inject({
    method: "GET",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(missingDownload.statusCode, 404);

  const bytes = Buffer.from("fake-webm-audio-bytes");
  const upload = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: bytes,
  });
  assert.equal(upload.statusCode, 200);
  assert.ok(upload.json().checksum);

  const again = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: bytes,
  });
  assert.equal(again.statusCode, 200);
  assert.equal(again.json().checksum, upload.json().checksum);

  const different = await app.inject({
    method: "POST",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: Buffer.from("different-audio-bytes"),
  });
  assert.equal(different.statusCode, 409);

  const studentDownload = await app.inject({
    method: "GET",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentDownload.statusCode, 200);
  assert.equal(studentDownload.statusCode, 200);
  assert.ok(studentDownload.body.includes("fake-webm-audio-bytes"));
  assert.equal(studentDownload.headers["content-type"], "audio/webm");

  const teacherDownload = await app.inject({
    method: "GET",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherDownload.statusCode, 200);

  const outsiderDownload = await app.inject({
    method: "GET",
    url: `/audio-assets/${assetId}/file`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderDownload.statusCode, 403);

  const privateUpload = await app.inject({
    method: "POST",
    url: `/audio-assets/${privateAssetId}/file`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: bytes,
  });
  assert.equal(privateUpload.statusCode, 200);

  const privateTeacherDownload = await app.inject({
    method: "GET",
    url: `/audio-assets/${privateAssetId}/file`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(privateTeacherDownload.statusCode, 403);

  const missingAsset = await app.inject({
    method: "GET",
    url: "/audio-assets/77777777-7777-4777-8777-777777777777/file",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(missingAsset.statusCode, 404);

  assert.equal(files.size, 2);
  await app.close();
});

test("only active teachers can create pieces and the version is created with them", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const studentCreate = await app.inject({
    method: "POST",
    url: "/pieces",
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: { title: "Elevens stykke" },
  });
  assert.equal(studentCreate.statusCode, 403);

  const unauthenticated = await app.inject({
    method: "POST",
    url: "/pieces",
    headers: { "content-type": "application/json" },
    payload: { title: "Anonymt stykke" },
  });
  assert.equal(unauthenticated.statusCode, 401);

  const invalid = await app.inject({
    method: "POST",
    url: "/pieces",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { composer: "Uden titel" },
  });
  assert.equal(invalid.statusCode, 400);

  const created = await app.inject({
    method: "POST",
    url: "/pieces",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { title: "Lille etude i C-dur", composer: "Egen komposition" },
  });
  assert.equal(created.statusCode, 201);
  const piece = created.json();
  assert.equal(piece.title, "Lille etude i C-dur");
  assert.equal(piece.composer, "Egen komposition");
  assert.equal(piece.versions.length, 1);
  assert.equal(piece.versions[0].version, 1);
  assert.equal(piece.versions[0].sourceKind, "MANUAL");

  const list = await app.inject({
    method: "GET",
    url: "/pieces",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(list.statusCode, 200);
  const titles = list.json().map((row: { title: string }) => row.title);
  assert.ok(titles.includes("Menuet i G"));
  assert.ok(titles.includes("Lille etude i C-dur"));
  await app.close();
});

test("piece lists are scoped to the caller's own and assigned pieces", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const outsiderToken = await login(app, emails.outsider);

  const teacherCreate = await app.inject({
    method: "POST",
    url: "/pieces",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { title: "Uopgivet stykke" },
  });
  assert.equal(teacherCreate.statusCode, 201);
  const newPieceId = teacherCreate.json().id as string;

  const assignment = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Menuet-lektie", steps: [{ title: "F\u00f8rste del" }] },
  });
  assert.equal(assignment.statusCode, 201);

  const studentList = await app.inject({
    method: "GET",
    url: "/pieces",
    headers: { authorization: `Bearer ${await login(app, emails.student)}` },
  });
  assert.equal(studentList.statusCode, 200);
  const studentTitles = studentList.json().map((row: { title: string }) => row.title);
  assert.ok(studentTitles.includes("Menuet i G"));
  assert.ok(!studentTitles.includes("Uopgivet stykke"));

  const outsiderList = await app.inject({
    method: "GET",
    url: "/pieces",
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderList.statusCode, 200);
  assert.deepEqual(outsiderList.json(), []);

  const teacherList = await app.inject({
    method: "GET",
    url: "/pieces",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  const teacherTitles = teacherList.json().map((row: { id: string }) => row.id);
  assert.ok(teacherTitles.includes(newPieceId));
  await app.close();
});

test("assignments can be edited and deleted by their creator", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Original titel", steps: [{ title: "Trin et" }] },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const studentEdit = await app.inject({
    method: "PATCH",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: { title: "Elevens titel" },
  });
  assert.equal(studentEdit.statusCode, 403);

  const edited = await app.inject({
    method: "PATCH",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { title: "Redigeret titel", instructions: null },
  });
  assert.equal(edited.statusCode, 200);
  assert.equal(edited.json().title, "Redigeret titel");
  assert.equal(edited.json().instructions, null);

  const session = await app.inject({
    method: "POST",
    url: "/practice-sessions",
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: { assignmentId },
  });
  assert.equal(session.statusCode, 201);

  const blockedDelete = await app.inject({
    method: "DELETE",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(blockedDelete.statusCode, 409);

  await app.close();
});

test("assignments without sessions can be deleted", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Slet mig", steps: [{ title: "Trin" }] },
  });
  assert.equal(created.statusCode, 201);
  const assignmentId = created.json().id as string;

  const deleted = await app.inject({
    method: "DELETE",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(deleted.statusCode, 204);

  const missing = await app.inject({
    method: "GET",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(missing.statusCode, 404);

  await app.close();
});

test("notes can be edited and deleted by their author", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const created = await app.inject({
    method: "POST",
    url: "/notes",
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: { content: "F\u00f8rste note" },
  });
  assert.equal(created.statusCode, 201);
  const noteId = created.json().id as string;

  const teacherEdit = await app.inject({
    method: "PATCH",
    url: `/notes/${noteId}`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { content: "L\u00e6rerens \u00e6ndring" },
  });
  assert.equal(teacherEdit.statusCode, 403);

  const edited = await app.inject({
    method: "PATCH",
    url: `/notes/${noteId}`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: { content: "Redigeret note" },
  });
  assert.equal(edited.statusCode, 200);
  assert.equal(edited.json().content, "Redigeret note");

  const deleted = await app.inject({
    method: "DELETE",
    url: `/notes/${noteId}`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(deleted.statusCode, 204);

  const list = await app.inject({ method: "GET", url: "/notes", headers: { authorization: `Bearer ${studentToken}` } });
  assert.deepEqual(list.json(), []);
  await app.close();
});

test("feedback drafts can be edited, published and deleted", async () => {
  const app = await buildServer({ prisma: setupFake().prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const assignment = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Feedback-lektie", steps: [{ title: "Trin" }] },
  });
  assert.equal(assignment.statusCode, 201);
  const assignmentId = assignment.json().id as string;

  const draft = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { content: "Kladdetekst", status: "DRAFT" },
  });
  assert.equal(draft.statusCode, 201);
  const feedbackId = draft.json().id as string;

  const studentPublish = await app.inject({
    method: "PATCH",
    url: `/feedback/${feedbackId}`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: { status: "SHARED" },
  });
  assert.equal(studentPublish.statusCode, 403);

  const studentVisible = await app.inject({ method: "GET", url: "/feedback", headers: { authorization: `Bearer ${studentToken}` } });
  assert.ok(!studentVisible.json().some((item: { id: string }) => item.id === feedbackId));

  const edited = await app.inject({
    method: "PATCH",
    url: `/feedback/${feedbackId}`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { content: "F\u00e6rdig tekst" },
  });
  assert.equal(edited.statusCode, 200);
  assert.equal(edited.json().status, "DRAFT");

  const deletedDraft = await app.inject({
    method: "DELETE",
    url: `/feedback/${feedbackId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(deletedDraft.statusCode, 204);

  const secondDraft = await app.inject({
    method: "POST",
    url: `/assignments/${assignmentId}/feedback`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { content: "Udgives nu", status: "DRAFT" },
  });
  assert.equal(secondDraft.statusCode, 201);
  const secondId = secondDraft.json().id as string;

  const published = await app.inject({
    method: "PATCH",
    url: `/feedback/${secondId}`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { status: "SHARED" },
  });
  assert.equal(published.statusCode, 200);
  assert.equal(published.json().status, "SHARED");

  const studentSees = await app.inject({ method: "GET", url: "/feedback", headers: { authorization: `Bearer ${studentToken}` } });
  assert.ok(studentSees.json().some((item: { id: string; status: string }) => item.id === secondId && item.status === "SHARED"));

  const unpublish = await app.inject({
    method: "PATCH",
    url: `/feedback/${secondId}`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { status: "DRAFT" },
  });
  assert.equal(unpublish.statusCode, 409);

  const deleteShared = await app.inject({
    method: "DELETE",
    url: `/feedback/${secondId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(deleteShared.statusCode, 409);
  await app.close();
});

test("assignments can be linked to a level goal from the student's current or target level", async () => {
  const { prisma, state } = setupFake();
  const level1Id = "00000000-0000-4000-8000-000000000001";
  const level2Id = "00000000-0000-4000-8000-000000000002";
  const level3Id = "00000000-0000-4000-8000-000000000003";
  const areaId = "00000000-0000-4000-8000-000000000101";
  state.profiles["99999999-9999-4999-8999-999999999999"] = {
    id: "99999999-9999-4999-8999-999999999999",
    studentId: ids.student,
    currentLevelId: level1Id,
    targetLevelId: level2Id,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  state.levelGoals["77777777-7777-4777-8777-777777777701"] = {
    id: "77777777-7777-4777-8777-777777777701",
    code: "SK1",
    title: "Spille C-dur skala",
    areaId,
    area: { id: areaId, code: "SCALES_TECHNIQUE", title: "Skalaer & teknik", levelId: level1Id },
  };
  state.levelGoals["77777777-7777-4777-8777-777777777703"] = {
    id: "77777777-7777-4777-8777-777777777703",
    code: "SK3",
    title: "Spille a-mol skala",
    areaId,
    area: { id: areaId, code: "SCALES_TECHNIQUE", title: "Skalaer & teknik", levelId: level3Id },
  };

  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);

  const missing = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, levelGoalId: "66666666-6666-4666-8666-666666666666", title: "Ukendt m\u00e5l", steps: [{ title: "Trin" }] },
  });
  assert.equal(missing.statusCode, 404);

  const wrongLevel = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, levelGoalId: "77777777-7777-4777-8777-777777777703", title: "Forkert niveau", steps: [{ title: "Trin" }] },
  });
  assert.equal(wrongLevel.statusCode, 409);

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, levelGoalId: "77777777-7777-4777-8777-777777777701", title: "Skalalektie", steps: [{ title: "Trin" }] },
  });
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().levelGoal.title, "Spille C-dur skala");
  const assignmentId = created.json().id as string;

  const list = await app.inject({ method: "GET", url: "/assignments", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.ok(list.json().some((row: { id: string; levelGoal: { title: string } | null }) => row.id === assignmentId && row.levelGoal?.title === "Spille C-dur skala"));

  const cleared = await app.inject({
    method: "PATCH",
    url: `/assignments/${assignmentId}`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: { levelGoalId: null },
  });
  assert.equal(cleared.statusCode, 200);
  assert.equal(cleared.json().levelGoal, null);
  await app.close();
});

test("a user can delete their own account", async () => {
  const { prisma, state } = setupFake();
  const { storage, files } = memoryStorage();
  files.set("11111111-1111-4111-8111-000000000001", Buffer.from("elev-lyd"));
  files.set("11111111-1111-4111-8111-000000000002", Buffer.from("underviser-lyd"));
  const now = new Date("2026-12-14T09:00:00Z");
  state.notes.push({
    id: "99999999-9999-4999-8999-999999999991",
    studentId: ids.student,
    assignmentId: null,
    anchor: null,
    content: "Elevens note",
    createdAt: now,
    updatedAt: now,
  });
  state.audioAssets.push(
    {
      id: "99999999-9999-4999-8999-999999999992",
      kind: "PRACTICE",
      uploaderId: ids.student,
      assignmentId: null,
      pieceVersionId: null,
      anchor: null,
      format: "audio/webm",
      durationSec: 30,
      checksum: null,
      storageKey: "11111111-1111-4111-8111-000000000001",
    status: "UPLOADED",
      provenance: null,
      rightsStatus: "OWN",
      sharingScope: "PRIVATE",
      retentionUntil: new Date("2027-03-14T09:00:00Z"),
      createdAt: now,
    },
    {
      id: "99999999-9999-4999-8999-999999999993",
      kind: "REFERENCE",
      uploaderId: ids.teacher,
      assignmentId: null,
      pieceVersionId: null,
      anchor: null,
      format: "audio/mpeg",
      durationSec: 45,
      checksum: null,
      storageKey: "11111111-1111-4111-8111-000000000002",
    status: "UPLOADED",
      provenance: null,
      rightsStatus: "OWN",
      sharingScope: "SHARED",
      retentionUntil: new Date("2027-03-14T09:00:00Z"),
      createdAt: now,
    },
  );
  state.empiricalEvents.push({
    id: "99999999-9999-4999-8999-999999999994",
    studentRef: ids.student,
    action: "practice.session_started",
    context: null,
    sourceRef: null,
    occurredAt: now,
    interpretationId: null,
    createdAt: now,
  });
  state.accessGrants.push({
    id: "99999999-9999-4999-8999-999999999995",
    studentId: ids.student,
    teacherId: ids.teacher,
    status: "GRANTED",
    createdAt: now,
    updatedAt: now,
  });
  state.loginTokens.push({
    id: "99999999-9999-4999-8999-999999999996",
    userId: ids.student,
    tokenHash: "hash-til-sletning",
    expiresAt: new Date(now.getTime() + 15 * 60 * 1000),
    usedAt: null,
    createdAt: now,
  });

  const app = await buildServer({ prisma, audioStorage: storage });
  const token = await login(app, emails.student);

  const deleted = await app.inject({ method: "DELETE", url: "/me", headers: { authorization: `Bearer ${token}` } });
  assert.equal(deleted.statusCode, 200);
  assert.equal(deleted.json().status, "DELETED");

  const user = state.users[ids.student];
  assert.equal(user.status, "DELETED");
  assert.equal(user.displayName, null);
  assert.equal(user.email, null);

  assert.equal(state.relationships[ids.relationship].status, "ENDED");
  assert.ok(state.relationships[ids.relationship].endsAt);

  assert.equal(state.notes.length, 0);
  assert.equal(state.empiricalEvents.length, 0);
  assert.equal(state.accessGrants.length, 0);
  assert.equal(state.loginTokens.length, 0);
  assert.deepEqual(state.audioAssets.map((asset) => asset.uploaderId), [ids.teacher]);
  assert.equal(state.storageDeletionJobs.length, 1);
  assert.equal(state.storageDeletionJobs[0]?.storageKey, "11111111-1111-4111-8111-000000000001");
  assert.equal(state.storageDeletionJobs[0]?.status, "PENDING");
  // The account transaction queues deletion; the worker removes the object later.
  assert.equal(files.has("11111111-1111-4111-8111-000000000001"), true);
  assert.equal(files.has("11111111-1111-4111-8111-000000000002"), true);

  assert.ok(state.auditEvents.some((event) => event.action === "user.deleted" && event.actorId === ids.student));

  const oldToken = await app.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${token}` } });
  assert.equal(oldToken.statusCode, 401);

  const relogin = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: emails.student } });
  assert.equal(relogin.statusCode, 404);

  const teacherToken = await login(app, emails.teacher);
  const me = await app.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.equal(me.statusCode, 200);
  await app.close();
});

test("scores can be uploaded, downloaded and validated against ADR 0003 anchors", async () => {
  const { prisma, state } = setupFake();
  const { storage } = memoryStorage();
  const app = await buildServer({ prisma, sourceStorage: storage });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  const noScore = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/score`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(noScore.statusCode, 404);

  const archive = makeMxlArchive();
  const upload = await app.inject({
    method: "POST",
    url: `/piece-versions/${ids.pieceVersion}/score`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/octet-stream" },
    payload: archive,
  });
  assert.equal(upload.statusCode, 201);
  assert.equal(upload.json().sourceKind, "MXL");
  assert.ok(upload.json().measures >= 1);

  const studentUpload = await app.inject({
    method: "POST",
    url: `/piece-versions/${ids.pieceVersion}/score`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/octet-stream" },
    payload: archive,
  });
  assert.equal(studentUpload.statusCode, 403);

  const outsiderToken = await login(app, emails.outsider);
  const outsiderDownload = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/score`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderDownload.statusCode, 404);

  assert.equal(state.sourceAssets.length, 1);
  assert.equal(state.sourceAssets[0].kind, "MXL");
  assert.ok(Object.keys(state.musicStructures).includes(ids.pieceVersion));

  const uploadedStructure = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/structure`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(uploadedStructure.statusCode, 200);
  const uploadedMeasures = uploadedStructure.json().measures as { id: string }[];
  assert.ok(uploadedMeasures.length >= 2);

  const assignmentWithAnchor = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "Anker-lektie",
      passages: [{ anchor: anchorFor(ids.pieceVersion, uploadedMeasures[0].id, uploadedMeasures[1].id) }],
      steps: [{ title: "\u00d8v passagen", anchor: anchorFor(ids.pieceVersion, uploadedMeasures[0].id) }],
    },
  });
  assert.equal(assignmentWithAnchor.statusCode, 201);

  const structureVersionBeforeRejectedUpload = state.musicStructures[ids.pieceVersion].version;
  const rejectedOverwrite = await app.inject({
    method: "POST",
    url: `/piece-versions/${ids.pieceVersion}/score`,
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/octet-stream" },
    payload: makeMxlArchive(),
  });
  assert.equal(rejectedOverwrite.statusCode, 409);
  assert.equal(state.sourceAssets.length, 1);
  assert.equal(state.musicStructures[ids.pieceVersion].version, structureVersionBeforeRejectedUpload);

  const download = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/score`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(download.statusCode, 200);
  assert.equal(download.headers["content-type"], "application/zip");
  assert.ok(download.body.length > 0);

  const structure = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/structure`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(structure.statusCode, 200);
  assert.ok(Array.isArray(structure.json().measures));

  const wrongVersionAnchor = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "Forkert version",
      passages: [{ anchor: anchorFor("99999999-9999-4999-8999-999999999999") }],
    },
  });
  assert.equal(wrongVersionAnchor.statusCode, 400);

  const unknownMeasure = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "Ukendt takt",
      passages: [{ anchor: anchorFor(ids.pieceVersion, "measure-99") }],
    },
  });
  assert.equal(unknownMeasure.statusCode, 400);

  const arbitraryAnchor = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}`, "content-type": "application/json" },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "Vilk\u00e5rligt anker",
      passages: [{ anchor: { measure: 1 } }],
    },
  });
  assert.equal(arbitraryAnchor.statusCode, 400);

  const assignmentId = Object.values(state.assignments)[0]!.id;

  const anchorAudio = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: {
      kind: "STUDENT_RECORDING",
      assignmentId,
      format: "audio/webm",
      anchor: anchorFor(ids.pieceVersion, uploadedMeasures[0].id),
    },
  });
  assert.equal(anchorAudio.statusCode, 201);

  const wrongAnchorAudio = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: {
      kind: "STUDENT_RECORDING",
      assignmentId,
      format: "audio/webm",
      anchor: anchorFor("99999999-9999-4999-8999-999999999999", uploadedMeasures[0].id),
    },
  });
  assert.equal(wrongAnchorAudio.statusCode, 400);

  const anchorWithoutScore = await app.inject({
    method: "POST",
    url: "/audio-assets",
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: {
      kind: "STUDENT_RECORDING",
      format: "audio/webm",
      anchor: anchorFor(ids.pieceVersion, uploadedMeasures[0].id),
    },
  });
  assert.equal(anchorWithoutScore.statusCode, 400);

  const anchorNote = await app.inject({
    method: "POST",
    url: "/notes",
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: {
      assignmentId,
      content: "Her skal jeg \u00f8ve",
      anchor: anchorFor(ids.pieceVersion, uploadedMeasures[1].id),
    },
  });
  assert.equal(anchorNote.statusCode, 201);
  const noteId = anchorNote.json().id as string;

  const noteWithoutAssignment = await app.inject({
    method: "POST",
    url: "/notes",
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: {
      content: "Uden lektie",
      anchor: anchorFor(ids.pieceVersion, uploadedMeasures[0].id),
    },
  });
  assert.equal(noteWithoutAssignment.statusCode, 400);

  const arbitraryNoteAnchor = await app.inject({
    method: "POST",
    url: "/notes",
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: {
      assignmentId,
      content: "Vilk\u00e5rligt anker",
      anchor: { measure: 1 },
    },
  });
  assert.equal(arbitraryNoteAnchor.statusCode, 400);

  const clearedNote = await app.inject({
    method: "PATCH",
    url: `/notes/${noteId}`,
    headers: { authorization: `Bearer ${studentToken}`, "content-type": "application/json" },
    payload: { anchor: null },
  });
  assert.equal(clearedNote.statusCode, 200);
  assert.equal(clearedNote.json().anchor, null);

  await app.close();
});

test("afsluttet underviser mister adgang til stykker og noder, eleven beholder sin repertoirehistorik", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);

  // Stykket er ikke oprettet af underviseren, så adgangen afhænger udelukkende af relationen.
  state.pieces[ids.piece].createdById = null;

  const created = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion, title: "Nodelektie" },
  });
  assert.equal(created.statusCode, 201);

  const teacherListBefore = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.ok(teacherListBefore.json().some((item: { id: string }) => item.id === ids.piece));

  const structureBefore = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/structure`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(structureBefore.statusCode, 200);

  state.relationships[ids.relationship].status = "ENDED";

  const teacherList = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.ok(!teacherList.json().some((item: { id: string }) => item.id === ids.piece));

  const structureAfter = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/structure`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(structureAfter.statusCode, 404);

  // Elevens repertoirehistorik følger eleven på tværs af afsluttede relationer (ADR 0007).
  const studentList = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${studentToken}` } });
  assert.ok(studentList.json().some((item: { id: string }) => item.id === ids.piece));

  const studentStructure = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/structure`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentStructure.statusCode, 200);

  // En elevgodkendt historikadgang giver den nye underviser læseadgang til noderne (ADR 0007).
  const grantId = "77777777-7777-4777-8777-777777777777";
  state.accessGrants.push({
    id: grantId,
    studentId: ids.student,
    teacherId: ids.teacher,
    status: "GRANTED",
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const grantedTeacherList = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.ok(grantedTeacherList.json().some((item: { id: string }) => item.id === ids.piece));

  const grantedStructure = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/structure`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(grantedStructure.statusCode, 200);

  const revoked = state.accessGrants.find((grant) => grant.id === grantId);
  if (revoked) revoked.status = "REVOKED";

  const revokedTeacherList = await app.inject({ method: "GET", url: "/pieces", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.ok(!revokedTeacherList.json().some((item: { id: string }) => item.id === ids.piece));

  const revokedStructure = await app.inject({
    method: "GET",
    url: `/piece-versions/${ids.pieceVersion}/structure`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(revokedStructure.statusCode, 404);

  await app.close();
});

test("magic link og invitation sendes med maileren, og roller følger brugeren", async () => {
  const { prisma, state } = setupFake();
  const sent: { to: string; subject: string; text: string }[] = [];
  const mailer = { sendMail: async (input: { to: string; subject: string; text: string }) => { sent.push(input); return true; } };
  const app = await buildServer({ prisma, mailer });
  const teacherToken = await login(app, emails.teacher);

  const me = await app.inject({ method: "GET", url: "/me", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().user.role, "TEACHER");

  const magic = await app.inject({ method: "POST", url: "/auth/magic-link", payload: { email: emails.student } });
  assert.equal(magic.statusCode, 202);
  assert.deepEqual(magic.json(), { status: "accepted" });
  const magicMail = sent.find((mail) => mail.to === emails.student);
  assert.ok(magicMail);
  assert.ok(magicMail.text.includes("/login/magisk?token="));

  const studentEmail = "ny-elev@example.test";
  const invite = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail, studentName: "Ny Elev" },
  });
  assert.equal(invite.statusCode, 201);
  assert.equal(sent.some((mail) => mail.to === studentEmail), false);
  assert.equal(state.invitationEmailOutbox.length, 1);
  assert.equal(state.invitationEmailOutbox[0].status, "PENDING");

  // Nyoprettede elever får rollen STUDENT ved invitationen.
  assert.equal(Object.values(state.users).find((user) => user.email === studentEmail)?.role, "STUDENT");

  await app.close();
});


test("invitation mail failure is persisted and only the inviting teacher can retry", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma, mailer: { sendMail: async () => false } });
  const teacherToken = await login(app, emails.teacher);
  const outsiderToken = await login(app, emails.outsider);

  const invited = await app.inject({
    method: "POST",
    url: "/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { studentEmail: "mail-fejl@example.test", studentName: "Mail Fejl" },
  });
  assert.equal(invited.statusCode, 201);
  assert.equal(invited.json().invitationEmailStatus, "QUEUED");
  assert.equal(invited.json().invitationEmailAttempts, 0);
  assert.equal(state.invitationEmailOutbox[0].status, "PENDING");
  const relationshipId = invited.json().id as string;
  state.invitationEmailOutbox[0].status = "FAILED";

  const forbidden = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/resend-invitation`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(forbidden.statusCode, 403);

  const retried = await app.inject({
    method: "POST",
    url: `/relationships/${relationshipId}/resend-invitation`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(retried.statusCode, 200);
  assert.equal(retried.json().invitationEmailStatus, "QUEUED");
  assert.equal(retried.json().invitationEmailAttempts, 0);
  assert.equal(state.invitationEmailOutbox[0].status, "PENDING");
  assert.equal(state.relationships[relationshipId].status, "PENDING");
  await app.close();
});


test("global mail administration is denied to teacher, student and organization admin roles", async () => {
  const { prisma, state } = setupFake();
  state.users[ids.outsider].role = "ORGANIZATION_ADMIN";
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const organizationAdminToken = await login(app, emails.outsider);

  const unauthenticatedRead = await app.inject({ method: "GET", url: "/admin/mail" });
  assert.equal(unauthenticatedRead.statusCode, 401);

  const teacherRead = await app.inject({
    method: "GET", url: "/admin/mail",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherRead.statusCode, 403);

  const studentRead = await app.inject({
    method: "GET", url: "/admin/mail",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentRead.statusCode, 403);

  const organizationRead = await app.inject({
    method: "GET", url: "/admin/mail",
    headers: { authorization: `Bearer ${organizationAdminToken}` },
  });
  assert.equal(organizationRead.statusCode, 403);

  const teacherWrite = await app.inject({
    method: "PUT", url: "/admin/mail/config",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { host: "smtp.example.test", port: 587, fromEmail: "mail@example.test" },
  });
  assert.equal(teacherWrite.statusCode, 403);

  await app.close();
});


test("teacher analysis queue is private to the active teacher and omits storage keys", async () => {
  const { prisma, state } = setupFake();
  const createdAt = new Date("2026-12-14T10:00:00.000Z");
  const assignmentId = "55555555-5555-4555-8555-555555555555";
  const assetId = "66666666-6666-4666-8666-666666666666";
  const jobId = "77777777-7777-4777-8777-777777777777";
  const observationId = "88888888-8888-4888-8888-888888888888";
  const interpretationId = "99999999-9999-4999-8999-999999999999";
  state.assignments.push({
    id: assignmentId, relationshipId: ids.relationship, pieceVersionId: ids.pieceVersion,
    levelGoalId: null, createdById: ids.teacher, title: "Menuet – højre hånd",
    instructions: null, dueAt: null, createdAt, passages: [], steps: [],
  });
  state.audioAssets.push({
    id: assetId, kind: "STUDENT_RECORDING", uploaderId: ids.student, assignmentId,
    pieceVersionId: null, anchor: null, format: "audio/webm", durationSec: 42,
    checksum: "sha256-test", storageKey: "private/storage/key", status: "UPLOADED", provenance: null,
    rightsStatus: "OWN_WORK", sharingScope: "ASSIGNMENT", retentionUntil: null, createdAt,
  });
  state.analysisJobs.push({
    id: jobId, audioAssetId: assetId, basePieceVersionId: null, studentScoreLayerRevisionId: null,
    engineName: "test-engine", engineVersion: "1", status: "COMPLETED", phase: "COMPLETED", error: null,
    attempts: 1, leaseUntil: null, nextAttemptAt: null, createdAt, updatedAt: createdAt,
  });
  state.observations.push({
    id: observationId, jobId, kind: "RHYTHM", anchor: null, confidence: 0.9,
    payload: { measure: 1 }, createdAt,
  });
  state.interpretations.push({
    id: interpretationId, jobId, modelVersion: "test-model", promptVersion: "v1",
    suggestion: "Hold pulsen gennem takten.", adjustedSuggestion: null, status: "SUGGESTED",
    decisionVersion: 0, confidence: 0.8, createdAt, observationIds: [observationId],
  });

  const app = await buildServer({ prisma });
  const unauthenticated = await app.inject({ method: "GET", url: "/teacher/analysis-jobs" });
  assert.equal(unauthenticated.statusCode, 401);

  const studentToken = await login(app, emails.student);
  const student = await app.inject({
    method: "GET", url: "/teacher/analysis-jobs",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(student.statusCode, 403);

  const teacherToken = await login(app, emails.teacher);
  const deniedStudentView = await app.inject({
    method: "GET", url: "/student/analysis-jobs",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(deniedStudentView.statusCode, 403);

  let studentQuery: { where?: { audioAsset?: { uploaderId?: string } }; select?: { interpretations?: { where?: { OR?: { status?: string; adjustedSuggestion?: { not: null } }[] }; select?: Record<string, boolean> } } } | undefined;
  const originalAnalysisFindMany = prisma.audioAnalysisJob.findMany.bind(prisma.audioAnalysisJob);
  Object.assign(prisma.audioAnalysisJob, {
    findMany: async (args: NonNullable<typeof studentQuery>) => {
      if (args.where?.audioAsset?.uploaderId !== ids.student) {
        return originalAnalysisFindMany(args as Parameters<typeof prisma.audioAnalysisJob.findMany>[0]);
      }
      studentQuery = args;
      return [{
        id: jobId,
        status: "COMPLETED",
        createdAt,
        audioAsset: {
          id: assetId,
          assignmentId,
          format: "audio/webm",
          durationSec: 42,
          createdAt,
          assignment: { id: assignmentId, title: "Menuet – højre hånd" },
        },
        interpretations: [{
          id: interpretationId,
          suggestion: "Hold pulsen gennem takten.",
          adjustedSuggestion: "Prøv at holde pulsen jævnt gennem hele takten.",
          status: "ADJUSTED",
          confidence: 0.8,
          createdAt,
        }],
      }];
    },
  });
  const approvedForStudent = await app.inject({
    method: "GET", url: "/student/analysis-jobs",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(approvedForStudent.statusCode, 200);
  assert.equal(approvedForStudent.json().length, 1);
  assert.equal(approvedForStudent.json()[0].interpretations.length, 1);
  assert.equal(approvedForStudent.json()[0].interpretations[0].status, "ADJUSTED");
  assert.equal(approvedForStudent.json()[0].interpretations[0].content, "Prøv at holde pulsen jævnt gennem hele takten.");
  assert.equal(approvedForStudent.json()[0].interpretations[0].suggestion, undefined);
  assert.equal(approvedForStudent.json()[0].interpretations[0].adjustedSuggestion, undefined);
  assert.equal(approvedForStudent.json()[0].audioAsset.storageKey, undefined);
  assert.equal(approvedForStudent.json()[0].observations, undefined);
  assert.equal(studentQuery?.where?.audioAsset?.uploaderId, ids.student);
  assert.deepEqual(studentQuery?.select?.interpretations?.where?.OR, [
    { status: "ACCEPTED" },
    { status: "ADJUSTED", adjustedSuggestion: { not: null } },
  ]);
  assert.equal(studentQuery?.select?.interpretations?.select?.modelVersion, undefined);

  const teacher = await app.inject({
    method: "GET", url: "/teacher/analysis-jobs",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacher.statusCode, 200);
  const result = teacher.json();
  assert.equal(result.length, 1);
  assert.equal(result[0].audioAsset.assignment.relationship.student.displayName, "Alma Jensen");
  assert.equal(result[0].interpretations[0].suggestion, "Hold pulsen gennem takten.");
  assert.equal(result[0].interpretations[0].observations[0].kind, "RHYTHM");
  assert.equal(result[0].audioAsset.storageKey, undefined);
  await app.close();
});



test("organization administration is scoped to active memberships and exposes no private learning data", async () => {
  const { prisma, state } = setupFake();
  const createdAt = new Date("2026-12-01T09:00:00.000Z");
  state.organizations.push(
    { id: ids.organization, name: "Musikskolen Nord", kind: "MUSIC_SCHOOL", createdAt },
    { id: ids.otherOrganization, name: "Anden musikskole", kind: "MUSIC_SCHOOL", createdAt },
  );
  state.users[ids.outsider].role = "ORGANIZATION_ADMIN";
  state.memberships.push(
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1", userId: ids.organizationAdmin, organizationId: ids.organization, role: "ORGANIZATION_ADMIN", active: true, createdAt },
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2", userId: ids.teacher, organizationId: ids.organization, role: "TEACHER", active: true, createdAt },
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3", userId: ids.student, organizationId: ids.organization, role: "STUDENT", active: true, createdAt },
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4", userId: ids.outsider, organizationId: ids.otherOrganization, role: "ORGANIZATION_ADMIN", active: true, createdAt },
  );
  state.relationships[ids.relationship].organizationId = ids.organization;
  state.relationships[ids.pendingRelationship] = {
    id: ids.pendingRelationship, status: "PENDING", teacherId: ids.teacher, studentId: ids.invitedStudent,
    organizationId: ids.organization, startsAt: null, endsAt: null,
    invitationEmailStatus: "QUEUED", invitationEmailAttempts: 0,
    invitationEmailLastError: null, invitationEmailSentAt: null,
  };

  const app = await buildServer({ prisma });
  const unauthenticated = await app.inject({ method: "GET", url: "/organization-admin/overview" });
  assert.equal(unauthenticated.statusCode, 401);

  const teacherToken = await login(app, emails.teacher);
  const teacherRead = await app.inject({
    method: "GET", url: "/organization-admin/overview",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherRead.statusCode, 403);

  const unassignedAdminToken = await login(app, emails.unassignedAdmin);
  const unassignedAdminRead = await app.inject({
    method: "GET", url: "/organization-admin/overview",
    headers: { authorization: `Bearer ${unassignedAdminToken}` },
  });
  assert.equal(unassignedAdminRead.statusCode, 403);

  const otherOrgAdminToken = await login(app, emails.outsider);
  const otherOrgResponse = await app.inject({
    method: "GET", url: "/organization-admin/overview",
    headers: { authorization: `Bearer ${otherOrgAdminToken}` },
  });
  assert.equal(otherOrgResponse.statusCode, 200);
  assert.deepEqual(otherOrgResponse.json().organizations.map((item: { id: string }) => item.id), [ids.otherOrganization]);

  const adminToken = await login(app, emails.organizationAdmin);
  const response = await app.inject({
    method: "GET", url: "/organization-admin/overview",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(response.statusCode, 200);
  const payload = response.json();
  assert.equal(payload.organizations.length, 1);
  const organization = payload.organizations[0];
  assert.equal(organization.id, ids.organization);
  assert.equal(organization.name, "Musikskolen Nord");
  assert.deepEqual(organization.counts, {
    members: 3, teachers: 1, students: 1,
    activeTeachingRelationships: 1, pendingInvitations: 1,
  });
  assert.deepEqual(organization.members.map((member: { user: { id: string } }) => member.user.id).sort(), [
    ids.organizationAdmin, ids.student, ids.teacher,
  ].sort());
  assert.equal(JSON.stringify(payload).includes("private/storage/key"), false);
  assert.equal(JSON.stringify(payload).includes("Elevens private note"), false);
  assert.equal(JSON.stringify(payload).includes("Anden musikskole"), false);
  await app.close();
});


test("organization administrators can update only their own organization profile and the change is audited", async () => {
  const { prisma, state } = setupFake();
  const createdAt = new Date("2026-12-10T09:00:00.000Z");
  state.organizations.push(
    { id: ids.organization, name: "Musikskolen Nord", kind: "MUSIC_SCHOOL", createdAt },
    { id: ids.otherOrganization, name: "Anden musikskole", kind: "MUSIC_SCHOOL", createdAt },
  );
  state.memberships.push(
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1", userId: ids.organizationAdmin, organizationId: ids.organization, role: "ORGANIZATION_ADMIN", active: true, createdAt },
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4", userId: ids.outsider, organizationId: ids.otherOrganization, role: "ORGANIZATION_ADMIN", active: true, createdAt },
  );
  state.users[ids.outsider].role = "ORGANIZATION_ADMIN";
  const app = await buildServer({ prisma });
  const adminToken = await login(app, emails.organizationAdmin);
  const updated = await app.inject({ method: "PATCH", url: "/organization-admin/organizations/" + ids.organization, headers: { authorization: "Bearer " + adminToken }, payload: { name: "  Musikskolen Syd  " } });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().organization.name, "Musikskolen Syd");
  assert.equal(state.organizations.find((item) => item.id === ids.organization)?.name, "Musikskolen Syd");

  const contactUpdate = await app.inject({
    method: "PATCH",
    url: "/organization-admin/organizations/" + ids.organization,
    headers: { authorization: "Bearer " + adminToken },
    payload: { contactPerson: "Anna Jensen", contactEmail: "anna@example.dk", contactPhone: "12 34 56 78" },
  });
  assert.equal(contactUpdate.statusCode, 200);
  assert.deepEqual({
    contactPerson: contactUpdate.json().organization.contactPerson,
    contactEmail: contactUpdate.json().organization.contactEmail,
    contactPhone: contactUpdate.json().organization.contactPhone,
  }, { contactPerson: "Anna Jensen", contactEmail: "anna@example.dk", contactPhone: "12 34 56 78" });
  assert.equal(state.organizations.find((item) => item.id === ids.organization)?.contactEmail, "anna@example.dk");
  const clearContact = await app.inject({
    method: "PATCH",
    url: "/organization-admin/organizations/" + ids.organization,
    headers: { authorization: "Bearer " + adminToken },
    payload: { contactPhone: "   " },
  });
  assert.equal(clearContact.statusCode, 200);
  assert.equal(clearContact.json().organization.contactPhone, null);
  const invalidContactEmail = await app.inject({
    method: "PATCH",
    url: "/organization-admin/organizations/" + ids.organization,
    headers: { authorization: "Bearer " + adminToken },
    payload: { contactEmail: "not-an-email" },
  });
  assert.equal(invalidContactEmail.statusCode, 400);
  const emptyContactUpdate = await app.inject({
    method: "PATCH",
    url: "/organization-admin/organizations/" + ids.organization,
    headers: { authorization: "Bearer " + adminToken },
    payload: {},
  });
  assert.equal(emptyContactUpdate.statusCode, 400);
  const audit = await app.inject({ method: "GET", url: "/organization-admin/audit?organizationId=" + ids.organization, headers: { authorization: "Bearer " + adminToken } });
  assert.equal(audit.statusCode, 200);
  assert.equal(audit.json().events.some((event: { action: string }) => event.action === "organization.updated"), true);
  const crossOrganization = await app.inject({ method: "PATCH", url: "/organization-admin/organizations/" + ids.otherOrganization, headers: { authorization: "Bearer " + adminToken }, payload: { name: "Uautoriseret navn" } });
  assert.equal(crossOrganization.statusCode, 404);
  assert.equal(state.organizations.find((item) => item.id === ids.otherOrganization)?.name, "Anden musikskole");
  const teacherToken = await login(app, emails.teacher);
  const teacherUpdate = await app.inject({ method: "PATCH", url: "/organization-admin/organizations/" + ids.organization, headers: { authorization: "Bearer " + teacherToken }, payload: { name: "Uautoriseret navn" } });
  assert.equal(teacherUpdate.statusCode, 403);
  const blankName = await app.inject({ method: "PATCH", url: "/organization-admin/organizations/" + ids.organization, headers: { authorization: "Bearer " + adminToken }, payload: { name: "   " } });
  assert.equal(blankName.statusCode, 400);
  await app.close();
});
test("organization audit history includes only relationship events from the caller's organization", async () => {
  const { prisma, state } = setupFake();
  const createdAt = new Date("2026-12-10T09:00:00.000Z");
  state.organizations.push(
    { id: ids.organization, name: "Musikskolen Nord", kind: "MUSIC_SCHOOL", createdAt },
    { id: ids.otherOrganization, name: "Anden musikskole", kind: "MUSIC_SCHOOL", createdAt },
  );
  state.memberships.push(
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1", userId: ids.organizationAdmin, organizationId: ids.organization, role: "ORGANIZATION_ADMIN", active: true, createdAt },
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4", userId: ids.outsider, organizationId: ids.otherOrganization, role: "ORGANIZATION_ADMIN", active: true, createdAt },
  );
  state.users[ids.outsider].role = "ORGANIZATION_ADMIN";
  state.relationships[ids.relationship].organizationId = ids.organization;
  state.relationships[ids.pendingRelationship] = {
    id: ids.pendingRelationship, status: "PENDING", teacherId: ids.teacher, studentId: ids.invitedStudent,
    organizationId: ids.otherOrganization, startsAt: null, endsAt: null,
    invitationEmailStatus: "QUEUED", invitationEmailAttempts: 0,
    invitationEmailLastError: null, invitationEmailSentAt: null,
  };
  state.auditEvents.push(
    { id: "f1111111-1111-4111-8111-111111111111", actorId: ids.teacher, action: "relationship.invited", resource: "TeachingRelationship", resourceId: ids.relationship, occurredAt: new Date("2026-12-11T10:00:00.000Z"), metadata: { privateNote: "do not expose" } },
    { id: "f2222222-2222-4222-8222-222222222222", actorId: ids.outsider, action: "relationship.accepted", resource: "TeachingRelationship", resourceId: ids.pendingRelationship, occurredAt: new Date("2026-12-12T10:00:00.000Z"), metadata: null },
  );

  const app = await buildServer({ prisma });
  const adminToken = await login(app, emails.organizationAdmin);
  const ownOrg = await app.inject({
    method: "GET", url: `/organization-admin/audit?organizationId=${ids.organization}`,
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(ownOrg.statusCode, 200);
  const payload = ownOrg.json();
  assert.equal(payload.events.length, 1);
  assert.equal(payload.events[0].action, "relationship.invited");
  assert.equal(payload.events[0].actor.displayName, "Maria Lorenzen");
  assert.equal(JSON.stringify(payload).includes("privateNote"), false);
  assert.equal(JSON.stringify(payload).includes("relationship.accepted"), false);

  const otherOrg = await app.inject({
    method: "GET", url: `/organization-admin/audit?organizationId=${ids.otherOrganization}`,
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(otherOrg.statusCode, 404);

  const teacherToken = await login(app, emails.teacher);
  const teacherRead = await app.inject({
    method: "GET", url: `/organization-admin/audit?organizationId=${ids.organization}`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherRead.statusCode, 403);
  await app.close();
});



test("organization administrators can change member roles without changing global roles or creating duplicate memberships", async () => {
  const { prisma, state } = setupFake();
  const createdAt = new Date("2026-12-10T09:00:00.000Z");
  const adminMembershipId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1";
  const secondAdminMembershipId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2";
  const teacherMembershipId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3";
  const existingStudentMembershipId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4";
  state.organizations.push(
    { id: ids.organization, name: "Musikskolen Nord", kind: "MUSIC_SCHOOL", createdAt },
    { id: ids.otherOrganization, name: "Anden musikskole", kind: "MUSIC_SCHOOL", createdAt },
  );
  state.memberships.push(
    { id: adminMembershipId, userId: ids.organizationAdmin, organizationId: ids.organization, role: "ORGANIZATION_ADMIN", active: true, createdAt },
    { id: secondAdminMembershipId, userId: ids.outsider, organizationId: ids.organization, role: "ORGANIZATION_ADMIN", active: true, createdAt },
    { id: teacherMembershipId, userId: ids.teacher, organizationId: ids.organization, role: "TEACHER", active: true, createdAt },
    { id: existingStudentMembershipId, userId: ids.teacher, organizationId: ids.organization, role: "STUDENT", active: false, createdAt },
  );
  state.users[ids.outsider].role = "ORGANIZATION_ADMIN";
  state.relationships[ids.relationship].organizationId = ids.organization;

  const app = await buildServer({ prisma });
  const adminToken = await login(app, emails.organizationAdmin);
  const blockedByActiveRelationship = await app.inject({
    method: "PATCH",
    url: `/organization-admin/organizations/${ids.organization}/members/${teacherMembershipId}`,
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { role: "STUDENT" },
  });
  assert.equal(blockedByActiveRelationship.statusCode, 409);
  assert.match(blockedByActiveRelationship.json().error, /aktiv undervisningsrelation/i);
  assert.equal(state.memberships.find((item) => item.id === teacherMembershipId)?.active, true);
  const blockedRemoval = await app.inject({ method: "DELETE", url: `/organization-admin/organizations/${ids.organization}/members/${teacherMembershipId}`, headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(blockedRemoval.statusCode, 409);
  assert.match(blockedRemoval.json().error, /aktiv undervisningsrelation/i);

  // The role change becomes available only after the teaching relationship has
  // been ended through its separate, explicit workflow.
  state.relationships[ids.relationship].status = "ENDED";
  const changed = await app.inject({
    method: "PATCH",
    url: `/organization-admin/organizations/${ids.organization}/members/${teacherMembershipId}`,
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { role: "STUDENT" },
  });
  assert.equal(changed.statusCode, 200);
  assert.deepEqual(changed.json().membership, {
    id: existingStudentMembershipId, userId: ids.teacher, role: "STUDENT", active: true,
  });
  assert.equal(state.memberships.filter((item) => item.userId === ids.teacher && item.organizationId === ids.organization).length, 2);
  assert.equal(state.memberships.find((item) => item.id === teacherMembershipId)?.active, false);
  assert.equal(state.memberships.find((item) => item.id === existingStudentMembershipId)?.active, true);
  assert.equal(state.users[ids.teacher].role, "TEACHER");
  assert.equal(state.auditEvents.at(-1)?.action, "organization.member_role_changed");
  assert.deepEqual(state.auditEvents.at(-1)?.metadata, {
    organizationId: ids.organization,
    userId: ids.teacher,
    previousRole: "TEACHER",
    newRole: "STUDENT",
    resultingMembershipId: existingStudentMembershipId,
  });
  const audit = await app.inject({
    method: "GET",
    url: `/organization-admin/audit?organizationId=${ids.organization}`,
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(audit.statusCode, 200);
  assert.equal(audit.json().events.some((event: { action: string }) => event.action === "organization.member_role_changed"), true);

  const demoteSecondAdmin = await app.inject({
    method: "PATCH",
    url: `/organization-admin/organizations/${ids.organization}/members/${secondAdminMembershipId}`,
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { role: "TEACHER" },
  });
  assert.equal(demoteSecondAdmin.statusCode, 200);
  assert.equal(state.memberships.find((item) => item.id === secondAdminMembershipId)?.active, false);

  const removedMember = await app.inject({
    method: "DELETE",
    url: `/organization-admin/organizations/${ids.organization}/members/${existingStudentMembershipId}`,
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(removedMember.statusCode, 200);
  assert.deepEqual(removedMember.json().membership, { id: existingStudentMembershipId, active: false });
  assert.equal(state.memberships.find((item) => item.id === existingStudentMembershipId)?.active, false);
  assert.equal(state.auditEvents.at(-1)?.action, "organization.member_removed");
  assert.deepEqual(state.auditEvents.at(-1)?.metadata, { organizationId: ids.organization, userId: ids.teacher, previousRole: "STUDENT" });
  const lastAdmin = await app.inject({
    method: "PATCH",
    url: `/organization-admin/organizations/${ids.organization}/members/${adminMembershipId}`,
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { role: "TEACHER" },
  });
  assert.equal(lastAdmin.statusCode, 409);
  assert.equal(state.memberships.find((item) => item.id === adminMembershipId)?.active, true);
  const removeLastAdmin = await app.inject({ method: "DELETE", url: `/organization-admin/organizations/${ids.organization}/members/${adminMembershipId}`, headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(removeLastAdmin.statusCode, 409);
  assert.equal(state.memberships.find((item) => item.id === adminMembershipId)?.active, true);

  const outsideOrganization = await app.inject({
    method: "PATCH",
    url: `/organization-admin/organizations/${ids.otherOrganization}/members/${teacherMembershipId}`,
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { role: "TEACHER" },
  });
  assert.equal(outsideOrganization.statusCode, 404);

  const invalidRole = await app.inject({
    method: "PATCH",
    url: `/organization-admin/organizations/${ids.organization}/members/${teacherMembershipId}`,
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { role: "PIL_ADMIN" },
  });
  assert.equal(invalidRole.statusCode, 400);
  await app.close();
});

test("global organization registry is PIL-admin-only, searchable and limited to operational metadata", async () => {
  const { prisma, state } = setupFake();
  const createdAt = new Date("2026-12-10T09:00:00.000Z");
  state.organizations.push(
    { id: ids.organization, name: "Musikskolen Nord", kind: "MUSIC_SCHOOL", createdAt },
    { id: ids.otherOrganization, name: "Anden musikskole", kind: "MUSIC_SCHOOL", createdAt },
  );
  state.memberships.push(
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1", userId: ids.organizationAdmin, organizationId: ids.organization, role: "ORGANIZATION_ADMIN", active: true, createdAt },
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2", userId: ids.teacher, organizationId: ids.organization, role: "TEACHER", active: true, createdAt },
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3", userId: ids.student, organizationId: ids.organization, role: "STUDENT", active: true, createdAt },
  );
  state.relationships[ids.relationship].organizationId = ids.organization;

  const app = await buildServer({ prisma });
  const unauthenticated = await app.inject({ method: "GET", url: "/admin/organizations" });
  assert.equal(unauthenticated.statusCode, 401);

  const teacherToken = await login(app, emails.teacher);
  const forbidden = await app.inject({
    method: "GET", url: "/admin/organizations",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(forbidden.statusCode, 403);

  const adminToken = await login(app, emails.pilAdmin);
  const response = await app.inject({
    method: "GET", url: "/admin/organizations?q=nord",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(response.statusCode, 200);
  const payload = response.json();
  assert.equal(payload.total, 1);
  assert.equal(payload.organizations.length, 1);
  assert.equal(payload.organizations[0].name, "Musikskolen Nord");
  assert.deepEqual(payload.organizations[0].counts, {
    members: 3, teachers: 1, students: 1, activeRelationships: 1, pendingInvitations: 0,
  });
  assert.equal(JSON.stringify(payload).includes(emails.student), false);
  assert.equal(JSON.stringify(payload).includes("private"), false);
  await app.close();
});

test("platform organization creation is PIL-admin-only, validated and audited", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const payload = { name: "  Musikskolen Ny  ", kind: "MUSIC_SCHOOL" };

  const unauthenticated = await app.inject({ method: "POST", url: "/admin/organizations", payload });
  assert.equal(unauthenticated.statusCode, 401);

  const teacherToken = await login(app, emails.teacher);
  const forbidden = await app.inject({
    method: "POST", url: "/admin/organizations", payload,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(forbidden.statusCode, 403);

  const adminToken = await login(app, emails.pilAdmin);
  const blank = await app.inject({
    method: "POST", url: "/admin/organizations", payload: { ...payload, name: "   " },
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(blank.statusCode, 400);

  const invalidKind = await app.inject({
    method: "POST", url: "/admin/organizations", payload: { ...payload, kind: "OTHER" },
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(invalidKind.statusCode, 400);

  const response = await app.inject({
    method: "POST", url: "/admin/organizations", payload,
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(response.statusCode, 201);
  const organization = response.json().organization;
  assert.equal(organization.name, "Musikskolen Ny");
  assert.equal(organization.kind, "MUSIC_SCHOOL");
  assert.equal("contactPerson" in organization, false);
  assert.equal(state.organizations.length, 1);

  const audit = state.auditEvents.find((event) => event.action === "organization.created");
  assert.ok(audit);
  assert.equal(audit.actorId, ids.pilAdmin);
  assert.equal(audit.resource, "Organization");
  assert.equal(audit.resourceId, organization.id);
  assert.deepEqual(audit.metadata, { name: "Musikskolen Ny", kind: "MUSIC_SCHOOL" });
  await app.close();
});

test("admin relationship troubleshooting is PIL-admin-only and exposes only safe metadata", async () => {
  const { prisma, state } = setupFake();
  const createdAt = new Date("2026-12-10T09:00:00.000Z");
  state.relationships[ids.relationship].createdAt = createdAt;
  state.relationships[ids.relationship].invitationEmailStatus = "SENT";
  state.relationships[ids.relationship].invitationEmailLastError = "private-error";
  state.relationships[ids.pendingRelationship] = {
    ...state.relationships[ids.relationship],
    id: ids.pendingRelationship,
    status: "PENDING",
    studentId: ids.invitedStudent,
    organizationId: ids.organization,
    invitationEmailStatus: "FAILED",
    invitationEmailAttempts: 2,
    invitationEmailLastError: "private-error",
    createdAt,
  };
  const app = await buildServer({ prisma });

  const unauthenticated = await app.inject({ method: "GET", url: "/admin/relationships" });
  assert.equal(unauthenticated.statusCode, 401);
  const teacherToken = await login(app, emails.teacher);
  const forbidden = await app.inject({
    method: "GET", url: "/admin/relationships",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(forbidden.statusCode, 403);

  const adminToken = await login(app, emails.pilAdmin);
  const response = await app.inject({
    method: "GET", url: "/admin/relationships",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(response.statusCode, 200);
  const payload = response.json();
  assert.equal(payload.total, payload.relationships.length);
  const pending = payload.relationships.find((item: { id: string }) => item.id === ids.pendingRelationship);
  assert.equal(pending.status, "PENDING");
  assert.equal(pending.invitationEmailAttempts, 2);
  assert.equal(pending.teacher.displayName, "Maria Lorenzen");
  assert.equal(pending.student.displayName, "Inviteret elev");
  assert.equal("invitationEmailLastError" in pending, false);
  assert.equal("email" in pending.teacher, false);
  assert.equal("email" in pending.student, false);
  assert.equal(JSON.stringify(payload).includes("private-error"), false);
  assert.equal(JSON.stringify(payload).includes("invited@example.test"), false);

  const filtered = await app.inject({
    method: "GET", url: "/admin/relationships?status=PENDING",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(filtered.statusCode, 200);
  assert.equal(filtered.json().relationships.length, 1);
  assert.equal(filtered.json().relationships[0].id, ids.pendingRelationship);
  await app.close();
});

test("platform user administration is PIL-admin-only, searchable and audited", async () => {
  const { prisma, state } = setupFake();
  const createdAt = new Date("2026-12-10T09:00:00.000Z");
  state.organizations.push(
    { id: ids.organization, name: "Musikskolen Nord", kind: "MUSIC_SCHOOL", createdAt },
    { id: ids.otherOrganization, name: "Musikskolen Syd", kind: "MUSIC_SCHOOL", createdAt },
  );
  state.memberships.push(
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee21", userId: ids.teacher, organizationId: ids.organization, role: "TEACHER", active: true, createdAt },
    { id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee22", userId: ids.teacher, organizationId: ids.otherOrganization, role: "TEACHER", active: false, createdAt },
  );
  const app = await buildServer({ prisma });
  const adminToken = await login(app, emails.pilAdmin);
  const teacherToken = await login(app, emails.teacher);

  const unauthenticated = await app.inject({ method: "GET", url: "/admin/users" });
  assert.equal(unauthenticated.statusCode, 401);
  const forbidden = await app.inject({
    method: "GET", url: "/admin/users",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(forbidden.statusCode, 403);

  const search = await app.inject({
    method: "GET", url: "/admin/users?q=maria&status=ACTIVE",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(search.statusCode, 200);
  assert.equal(search.json().total, 1);
  assert.equal(search.json().users[0].email, emails.teacher);
  assert.deepEqual(search.json().users[0].memberships, [
    {
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee21",
      role: "TEACHER",
      active: true,
      organization: { id: ids.organization, name: "Musikskolen Nord", kind: "MUSIC_SCHOOL" },
    },
    {
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee22",
      role: "TEACHER",
      active: false,
      organization: { id: ids.otherOrganization, name: "Musikskolen Syd", kind: "MUSIC_SCHOOL" },
    },
  ]);
  assert.equal(search.json().users[0].role, "TEACHER", "The global role remains separate from organization memberships.");

  state.users[ids.unassignedAdmin].role = "PIL_ADMIN";
  const thirdAdminId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  state.users[thirdAdminId] = {
    id: thirdAdminId, displayName: "Ekstra platformadmin", email: "extra-admin@example.test",
    role: "PIL_ADMIN", status: "ACTIVE",
  };
  const disabled = await app.inject({
    method: "PATCH", url: `/admin/users/${ids.unassignedAdmin}/status`,
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { status: "DISABLED" },
  });
  assert.equal(disabled.statusCode, 200);
  assert.equal(disabled.json().user.status, "DISABLED");
  assert.equal(state.auditEvents.some((event) =>
    event.action === "admin.user.disabled" && event.resourceId === ids.unassignedAdmin &&
    (event.metadata as { newStatus?: string }).newStatus === "DISABLED",
  ), true);

  const selfDisable = await app.inject({
    method: "PATCH", url: `/admin/users/${ids.pilAdmin}/status`,
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { status: "DISABLED" },
  });
  assert.equal(selfDisable.statusCode, 409);

  const enabled = await app.inject({
    method: "PATCH", url: `/admin/users/${ids.unassignedAdmin}/status`,
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { status: "ACTIVE" },
  });
  assert.equal(enabled.statusCode, 200);
  assert.equal(enabled.json().user.status, "ACTIVE");
  assert.equal(state.auditEvents.some((event) =>
    event.action === "admin.user.enabled" && event.resourceId === ids.unassignedAdmin,
  ), true);

  await app.close();
});


test("admin operations exposes bounded analysis job metadata without student or analysis content", async () => {
  const { prisma, state } = setupFake();
  const createdAt = new Date("2026-12-19T10:00:00.000Z");
  const retentionUntil = new Date("2027-01-19T10:00:00.000Z");
  state.audioAssets.push({
    id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee10",
    kind: "STUDENT_RECORDING",
    uploaderId: ids.student,
    assignmentId: null,
    pieceVersionId: null,
    anchor: null,
    format: "audio/wav",
    durationSec: 31,
    checksum: "private-checksum",
    storageKey: "private-storage-key",
    status: "UPLOADED",
    provenance: null,
    rightsStatus: "UNKNOWN",
    sharingScope: "PRIVATE",
    retentionUntil,
    createdAt,
  });
  state.analysisJobs.push({
    id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee11",
    audioAssetId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee10",
    basePieceVersionId: null,
    studentScoreLayerRevisionId: null,
    engineName: "muse",
    engineVersion: "1.2",
    status: "FAILED",
    phase: "FAILED",
    error: "private analysis stack trace",
    attempts: 2,
    leaseUntil: null,
    nextAttemptAt: null,
    createdAt,
    updatedAt: createdAt,
  });

  // The operations endpoint also reads both invitation mail outboxes.
  // Keep the fake Prisma models complete for this route-level integration test.
  const outboxModels = prisma as unknown as {
    invitationEmailOutbox: {
      count: (args: { where: { status: string } }) => Promise<number>;
      findFirst: (args: { where: { status: string } }) => Promise<{ createdAt: Date } | null>;
    };
    organizationInvitationEmailOutbox: {
      count: (args: { where: { status: string } }) => Promise<number>;
      findFirst: (args: { where: { status: string } }) => Promise<{ createdAt: Date } | null>;
    };
  };
  const outboxCount = async ({ where }: { where: { status: string } }) =>
    where.status === "PENDING" ? 0 : 0;
  Object.assign(outboxModels.invitationEmailOutbox, {
    count: outboxCount,
    findFirst: async () => null,
  });
  Object.assign(outboxModels.organizationInvitationEmailOutbox, {
    count: outboxCount,
    findFirst: async () => null,
  });

  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const forbidden = await app.inject({
    method: "GET", url: "/admin/operations",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(forbidden.statusCode, 403);

  const adminToken = await login(app, emails.pilAdmin);
  const response = await app.inject({
    method: "GET", url: "/admin/operations",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(response.statusCode, 200);
  const payload = response.json();
  assert.equal(payload.recentAnalysisJobs.length, 1);
  assert.equal(payload.recentAnalysisJobs[0].status, "FAILED");
  assert.equal(payload.recentAnalysisJobs[0].attempts, 2);
  assert.equal(payload.recentAnalysisJobs[0].audio.retentionUntil, retentionUntil.toISOString());
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes(emails.student), false);
  assert.equal(serialized.includes("private analysis stack trace"), false);
  assert.equal(serialized.includes("private-storage-key"), false);
  assert.equal(serialized.includes("private-checksum"), false);

  state.users[ids.pilAdmin].status = "DISABLED";
  const disabledAdmin = await app.inject({
    method: "GET", url: "/admin/operations",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  // Disabled users are rejected by authentication before route-level authorization.
  assert.equal(disabledAdmin.statusCode, 401);
  await app.close();
});

test("platform audit view is restricted to active PIL admins and never exposes event metadata", async () => {
  const { prisma, state } = setupFake();
  state.auditEvents.push(
    {
      id: "f3333333-3333-4333-8333-333333333333",
      actorId: ids.teacher,
      action: "teacher_lesson_record.created",
      resource: "TeacherLessonRecord",
      resourceId: "f4444444-4444-4444-8444-444444444444",
      occurredAt: new Date("2026-12-17T10:00:00.000Z"),
      metadata: { privateContent: "must never be exposed" },
    },
    {
      id: "f5555555-5555-4555-8555-555555555555",
      actorId: null,
      action: "teacher_lesson_record.retention_purged",
      resource: "TeacherLessonRecord",
      resourceId: "f6666666-6666-4666-8666-666666666666",
      occurredAt: new Date("2026-12-17T11:00:00.000Z"),
      metadata: { relationshipId: ids.relationship },
    },
  );

  const app = await buildServer({ prisma });
  const adminToken = await login(app, emails.pilAdmin);
  const adminRead = await app.inject({
    method: "GET",
    url: "/admin/audit?limit=1",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(adminRead.statusCode, 200);
  const payload = adminRead.json();
  assert.equal(payload.events.length, 1);
  assert.equal(payload.events[0].action, "teacher_lesson_record.retention_purged");
  assert.equal(payload.events[0].actor, null);
  assert.equal(JSON.stringify(payload).includes("privateContent"), false);
  assert.equal(JSON.stringify(payload).includes("relationshipId"), false);

  const teacherToken = await login(app, emails.teacher);
  const teacherRead = await app.inject({
    method: "GET",
    url: "/admin/audit",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherRead.statusCode, 403);

  state.users[ids.pilAdmin].status = "DISABLED";
  const disabledAdminRead = await app.inject({
    method: "GET",
    url: "/admin/audit",
    headers: { authorization: `Bearer ${adminToken}` },
  });
  assert.equal(disabledAdminRead.statusCode, 401);
  await app.close();
});


test("scheduled lessons are restricted to the active teacher and the related student", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const outsiderToken = await login(app, emails.outsider);

  const created = await app.inject({
    method: "POST",
    url: "/lessons",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      startsAt: "2027-01-10T09:00:00.000Z",
      endsAt: "2027-01-10T09:45:00.000Z",
      timeZone: "Europe/Copenhagen",
      title: "Klaverundervisning",
    },
  });
  assert.equal(created.statusCode, 201);
  const lessonId = created.json().id as string;
  assert.equal(created.json().timeZone, "Europe/Copenhagen");

  const homework = await app.inject({
    method: "POST",
    url: "/assignments",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      title: "Øv til næste gang",
      lessonId,
    },
  });
  assert.equal(homework.statusCode, 201);
  assert.equal(state.assignments.find((item) => item.id === homework.json().id)?.lessonId, lessonId);

  const studentLessons = await app.inject({
    method: "GET", url: "/lessons",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentLessons.statusCode, 200);
  assert.equal(studentLessons.json().length, 1);
  assert.equal(studentLessons.json()[0].id, lessonId);

  const outsiderLessons = await app.inject({
    method: "GET", url: "/lessons",
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderLessons.statusCode, 200);
  assert.equal(outsiderLessons.json().length, 0);

  const studentCreate = await app.inject({
    method: "POST", url: "/lessons",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: {
      relationshipId: ids.relationship,
      startsAt: "2027-01-11T09:00:00.000Z",
      endsAt: "2027-01-11T09:45:00.000Z",
      timeZone: "Europe/Copenhagen",
    },
  });
  assert.equal(studentCreate.statusCode, 403);

  const invalidInterval = await app.inject({
    method: "POST", url: "/lessons",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      startsAt: "2027-01-11T10:00:00.000Z",
      endsAt: "2027-01-11T09:00:00.000Z",
      timeZone: "Europe/Copenhagen",
    },
  });
  assert.equal(invalidInterval.statusCode, 400);

  const invalidZone = await app.inject({
    method: "POST", url: "/lessons",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      startsAt: "2027-01-11T09:00:00.000Z",
      endsAt: "2027-01-11T09:45:00.000Z",
      timeZone: "Not/A_Zone",
    },
  });
  assert.equal(invalidZone.statusCode, 400);

  const cancelled = await app.inject({
    method: "PATCH", url: `/lessons/${lessonId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { status: "CANCELLED" },
  });
  assert.equal(cancelled.statusCode, 200);
  assert.equal(cancelled.json().status, "CANCELLED");

  const futureLesson = await app.inject({
    method: "POST",
    url: "/lessons",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: {
      relationshipId: ids.relationship,
      startsAt: "2027-02-10T09:00:00.000Z",
      endsAt: "2027-02-10T09:45:00.000Z",
      timeZone: "Europe/Copenhagen",
    },
  });
  assert.equal(futureLesson.statusCode, 201);
  const futureLessonId = futureLesson.json().id as string;
  const ended = await app.inject({
    method: "POST", url: `/relationships/${ids.relationship}/end`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(ended.statusCode, 200);
  assert.equal(state.scheduledLessons.find((item) => item.id === futureLessonId)?.status, "CANCELLED");

  const formerTeacherEdit = await app.inject({
    method: "PATCH", url: `/lessons/${futureLessonId}`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { title: "Forsøg på ændring" },
  });
  assert.equal(formerTeacherEdit.statusCode, 403);

  await app.close();
});


test("historical access grants are visible only to their student and teacher, and only the student can approve or revoke", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const studentToken = await login(app, emails.student);
  const teacherToken = await login(app, emails.teacher);
  const outsiderToken = await login(app, emails.outsider);
  const now = new Date("2026-12-22T08:00:00.000Z");
  const studentGrantId = "10101010-1010-4010-8010-101010101010";
  const otherStudentGrantId = "20202020-2020-4020-8020-202020202020";
  const otherTeacherGrantId = "30303030-3030-4030-8030-303030303030";

  state.accessGrants.push(
    { id: studentGrantId, studentId: ids.student, teacherId: ids.teacher, status: "PENDING", createdAt: now, updatedAt: now },
    { id: otherStudentGrantId, studentId: ids.outsider, teacherId: ids.teacher, status: "GRANTED", createdAt: now, updatedAt: now },
    { id: otherTeacherGrantId, studentId: ids.student, teacherId: ids.outsider, status: "PENDING", createdAt: now, updatedAt: now },
  );

  const unauthenticated = await app.inject({ method: "GET", url: "/access-grants" });
  assert.equal(unauthenticated.statusCode, 401);

  const studentList = await app.inject({
    method: "GET",
    url: "/access-grants",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(studentList.statusCode, 200);
  assert.deepEqual(
    studentList.json().map((grant: { id: string }) => grant.id).sort(),
    [studentGrantId, otherTeacherGrantId].sort(),
  );

  const teacherList = await app.inject({
    method: "GET",
    url: "/access-grants",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherList.statusCode, 200);
  assert.deepEqual(
    teacherList.json().map((grant: { id: string }) => grant.id).sort(),
    [studentGrantId, otherStudentGrantId].sort(),
  );

  const outsiderList = await app.inject({
    method: "GET",
    url: "/access-grants",
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderList.statusCode, 200);
  assert.deepEqual(
    outsiderList.json().map((grant: { id: string }) => grant.id).sort(),
    [otherStudentGrantId, otherTeacherGrantId].sort(),
  );

  const teacherCannotApprove = await app.inject({
    method: "POST",
    url: `/access-grants/${studentGrantId}/approve`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherCannotApprove.statusCode, 404);

  const outsiderCannotApprove = await app.inject({
    method: "POST",
    url: `/access-grants/${studentGrantId}/approve`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderCannotApprove.statusCode, 404);

  const approved = await app.inject({
    method: "POST",
    url: `/access-grants/${studentGrantId}/approve`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(approved.statusCode, 200);
  assert.equal(approved.json().status, "GRANTED");

  const duplicateApproval = await app.inject({
    method: "POST",
    url: `/access-grants/${studentGrantId}/approve`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(duplicateApproval.statusCode, 409);

  const teacherCannotRevoke = await app.inject({
    method: "POST",
    url: `/access-grants/${studentGrantId}/revoke`,
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(teacherCannotRevoke.statusCode, 404);

  const outsiderCannotRevoke = await app.inject({
    method: "POST",
    url: `/access-grants/${studentGrantId}/revoke`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderCannotRevoke.statusCode, 404);

  const revoked = await app.inject({
    method: "POST",
    url: `/access-grants/${studentGrantId}/revoke`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(revoked.statusCode, 200);
  assert.equal(revoked.json().status, "REVOKED");

  const duplicateRevocation = await app.inject({
    method: "POST",
    url: `/access-grants/${studentGrantId}/revoke`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(duplicateRevocation.statusCode, 409);

  assert.deepEqual(
    state.auditEvents.filter((event) => event.resourceId === studentGrantId).map((event) => event.action),
    ["history_access.granted", "history_access.revoked"],
  );
  assert.ok(
    state.auditEvents
      .filter((event) => event.resourceId === studentGrantId)
      .every((event) => event.actorId === ids.student),
  );

  await app.close();
});


test("teacher progress report is scoped to active students and exports minimal CSV data", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const outsiderToken = await login(app, emails.outsider);

  const report = await app.inject({
    method: "GET",
    url: "/teacher/reports/progress",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(report.statusCode, 200);
  assert.equal(report.json().rows.length, 1);
  assert.equal(report.json().rows[0].student.email, emails.student);

  const csv = await app.inject({
    method: "GET",
    url: "/teacher/reports/progress.csv",
    headers: { authorization: `Bearer ${teacherToken}` },
  });
  assert.equal(csv.statusCode, 200);
  assert.match(csv.headers["content-type"] ?? "", /text\/csv/);
  assert.match(csv.body, /elev/);
  assert.match(csv.body, /Alma Jensen/);
  assert.doesNotMatch(csv.body, /feedbackindhold|observation|prompt/i);

  const forbidden = await app.inject({
    method: "GET",
    url: "/teacher/reports/progress",
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(forbidden.statusCode, 403);

  assert.equal(state.relationships[ids.relationship].status, "ACTIVE");
  await app.close();
});


test("platform company profile is empty until configured and is editable only by PIL admins", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const adminToken = await login(app, emails.pilAdmin);
  const teacherToken = await login(app, emails.teacher);

  const initial = await app.inject({ method: "GET", url: "/admin/platform-profile", headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(initial.statusCode, 200);
  assert.equal(initial.json().profile, null);
  assert.equal(state.platformProfiles.length, 0);

  const forbidden = await app.inject({ method: "GET", url: "/admin/platform-profile", headers: { authorization: `Bearer ${teacherToken}` } });
  assert.equal(forbidden.statusCode, 403);

  const payload = {
    displayName: "Example Platform Name", legalName: null, cvrNumber: null,
    addressLine1: "Example Street 1", postalCode: "8000", city: "Aarhus", region: null,
    country: "Denmark", contactName: "Platform Contact", contactEmail: "contact@example.test",
    contactPhone: null, website: null,
  };
  const saved = await app.inject({ method: "PUT", url: "/admin/platform-profile", headers: { authorization: `Bearer ${adminToken}` }, payload });
  assert.equal(saved.statusCode, 200);
  assert.equal(saved.json().profile.displayName, payload.displayName);
  assert.equal(saved.json().profile.cvrNumber, null);
  assert.equal(state.platformProfiles.length, 1);
  assert.deepEqual(state.auditEvents.at(-1)?.metadata, { changedFields: Object.keys(payload) });

  const readBack = await app.inject({ method: "GET", url: "/admin/platform-profile", headers: { authorization: `Bearer ${adminToken}` } });
  assert.equal(readBack.statusCode, 200);
  assert.equal(readBack.json().profile.addressLine1, "Example Street 1");

  const invalidEmail = await app.inject({ method: "PUT", url: "/admin/platform-profile", headers: { authorization: `Bearer ${adminToken}` }, payload: { ...payload, contactEmail: "not-an-email" } });
  assert.equal(invalidEmail.statusCode, 400);
  const teacherUpdate = await app.inject({ method: "PUT", url: "/admin/platform-profile", headers: { authorization: `Bearer ${teacherToken}` }, payload });
  assert.equal(teacherUpdate.statusCode, 403);
  await app.close();
});



test("teacher-student messaging is limited to the active relationship and supports unread/read state", async () => {
  const { prisma, state } = setupFake();
  const app = await buildServer({ prisma });
  const teacherToken = await login(app, emails.teacher);
  const studentToken = await login(app, emails.student);
  const outsiderToken = await login(app, emails.outsider);

  const created = await app.inject({
    method: "POST",
    url: "/messages/threads",
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { participantId: ids.student },
  });
  assert.equal(created.statusCode, 201);
  const threadId = created.json().id as string;

  const duplicate = await app.inject({
    method: "POST",
    url: "/messages/threads",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { participantId: ids.teacher },
  });
  assert.equal(duplicate.statusCode, 201);
  assert.equal(duplicate.json().id, threadId);

  const whitespace = await app.inject({
    method: "POST",
    url: `/messages/threads/${threadId}/messages`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { body: "   " },
  });
  assert.equal(whitespace.statusCode, 400);
  assert.equal(state.messages.length, 0);

  const sent = await app.inject({
    method: "POST",
    url: `/messages/threads/${threadId}/messages`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { body: "Husk den langsomme skala i dag." },
  });
  assert.equal(sent.statusCode, 201);
  assert.equal(sent.json().body, "Husk den langsomme skala i dag.");

  const outsiderRead = await app.inject({
    method: "GET",
    url: `/messages/threads/${threadId}`,
    headers: { authorization: `Bearer ${outsiderToken}` },
  });
  assert.equal(outsiderRead.statusCode, 403);

  const studentReply = await app.inject({
    method: "POST",
    url: `/messages/threads/${threadId}/messages`,
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { body: "Det gør jeg." },
  });
  assert.equal(studentReply.statusCode, 201);

  const list = await app.inject({
    method: "GET",
    url: "/messages/threads",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(list.statusCode, 200);
  assert.equal(list.json()[0].lastMessage.body, "Det gør jeg.");
  assert.equal(list.json()[0].lastMessage.senderId, ids.student);
  assert.equal(list.json()[0].unreadCount, 1);

  const read = await app.inject({
    method: "POST",
    url: `/messages/threads/${threadId}/read`,
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(read.statusCode, 200);
  assert.equal(read.json().updated, 1);

  const readList = await app.inject({
    method: "GET",
    url: "/messages/threads",
    headers: { authorization: `Bearer ${studentToken}` },
  });
  assert.equal(readList.json()[0].unreadCount, 0);

  const teacherReply = await app.inject({
    method: "POST",
    url: `/messages/threads/${threadId}/messages`,
    headers: { authorization: `Bearer ${teacherToken}` },
    payload: { body: "Godt arbejde." },
  });
  assert.equal(teacherReply.statusCode, 201);
  assert.equal(state.messages.length, 3);
  assert.deepEqual(
    state.auditEvents.filter((event) => event.resourceId === threadId).map((event) => event.action),
    ["message.created", "message.created", "message.created"],
  );

  const outsiderCreate = await app.inject({
    method: "POST",
    url: "/messages/threads",
    headers: { authorization: `Bearer ${outsiderToken}` },
    payload: { participantId: ids.teacher },
  });
  assert.equal(outsiderCreate.statusCode, 403);
  await app.close();
});
