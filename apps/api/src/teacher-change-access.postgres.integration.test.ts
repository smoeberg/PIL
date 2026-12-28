import assert from "node:assert/strict";
import test from "node:test";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "teacher-change-access-postgres-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const ids = {
  teacherOld: "e1010101-0101-4101-8101-010101010101",
  teacherNew: "e2020202-0202-4202-8202-020202020202",
  teacherOther: "e3030303-0303-4303-8303-030303030303",
  student: "e4040404-0404-4404-8404-040404040404",
  relationshipOld: "e5050505-0505-4505-8505-050505050505",
  relationshipNew: "e6060606-0606-4606-8606-060606060606",
  noteOld: "e7070707-0707-4707-8707-070707070707",
  noteNew: "e8080808-0808-4808-8808-080808080808",
};

const accounts = [
  { id: ids.teacherOld, email: "change-teacher-old@integration.test", role: "TEACHER" as const },
  { id: ids.teacherNew, email: "change-teacher-new@integration.test", role: "TEACHER" as const },
  { id: ids.teacherOther, email: "change-teacher-other@integration.test", role: "TEACHER" as const },
  { id: ids.student, email: "change-student@integration.test", role: "STUDENT" as const },
];

test("PostgreSQL teacher change access: notes and progression require the active relationship", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;

  const cleanup = async () => {
    await prisma.teacherNote.deleteMany({ where: { id: { in: [ids.noteOld, ids.noteNew] } } });
    await prisma.studentLevelProfile.deleteMany({ where: { studentId: ids.student } });
    await prisma.teachingRelationship.deleteMany({ where: { id: { in: [ids.relationshipOld, ids.relationshipNew] } } });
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
        {
          id: ids.relationshipOld, teacherId: ids.teacherOld, studentId: ids.student,
          status: "ENDED", startsAt: new Date("2026-01-01T00:00:00.000Z"), endsAt: new Date("2026-06-01T00:00:00.000Z"),
        },
        {
          id: ids.relationshipNew, teacherId: ids.teacherNew, studentId: ids.student,
          status: "ACTIVE", startsAt: new Date("2026-06-02T00:00:00.000Z"),
        },
      ],
    });
    await prisma.teacherNote.createMany({
      data: [
        { id: ids.noteOld, relationshipId: ids.relationshipOld, content: "Tidligere lærers private note" },
        { id: ids.noteNew, relationshipId: ids.relationshipNew, content: "Nuværende lærers note" },
      ],
    });

    app = await buildServer({ prisma: new PrismaClient() });
    const login = async (email: string) => {
      const response = await app!.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
      assert.equal(response.statusCode, 200, `dev login failed for ${email}: ${response.body}`);
      return response.json().token as string;
    };
    const [oldTeacherToken, newTeacherToken, otherTeacherToken, studentToken] = await Promise.all([
      login("change-teacher-old@integration.test"),
      login("change-teacher-new@integration.test"),
      login("change-teacher-other@integration.test"),
      login("change-student@integration.test"),
    ]);
    const notesUrl = `/teacher/students/${ids.student}/notes`;
    const auth = (token: string) => ({ authorization: `Bearer ${token}` });

    await t.test("the new teacher sees only their own relationship's notes", async () => {
      const response = await app!.inject({ method: "GET", url: notesUrl, headers: auth(newTeacherToken) });
      assert.equal(response.statusCode, 200);
      const notes = response.json();
      assert.deepEqual(notes.map((note: { id: string }) => note.id), [ids.noteNew]);
      assert.equal(notes.some((note: { content: string }) => note.content.includes("Tidligere")), false);
    });

    await t.test("the previous teacher with an ended relationship cannot read notes", async () => {
      const response = await app!.inject({ method: "GET", url: notesUrl, headers: auth(oldTeacherToken) });
      assert.equal(response.statusCode, 404);
    });

    await t.test("a teacher without a relationship cannot read notes", async () => {
      const response = await app!.inject({ method: "GET", url: notesUrl, headers: auth(otherTeacherToken) });
      assert.equal(response.statusCode, 404);
    });

    await t.test("a student cannot read teacher notes", async () => {
      const response = await app!.inject({ method: "GET", url: notesUrl, headers: auth(studentToken) });
      assert.equal(response.statusCode, 403);
    });

    await t.test("unauthenticated requests cannot read notes", async () => {
      const response = await app!.inject({ method: "GET", url: notesUrl });
      assert.equal(response.statusCode, 401);
    });

    await t.test("the new teacher cannot edit the previous teacher's note", async () => {
      const response = await app!.inject({
        method: "PATCH", url: `/teacher/notes/${ids.noteOld}`,
        headers: auth(newTeacherToken), payload: { content: "Overskrevet" },
      });
      assert.equal(response.statusCode, 403);
      const note = await prisma.teacherNote.findUnique({ where: { id: ids.noteOld } });
      assert.equal(note?.content, "Tidligere lærers private note");
    });

    await t.test("progression profile changes require an active relationship", async () => {
      const oldResponse = await app!.inject({
        method: "PUT", url: `/teacher/students/${ids.student}/progression-profile`,
        headers: auth(oldTeacherToken), payload: { targetLevelNumber: 2 },
      });
      assert.equal(oldResponse.statusCode, 404);
      const newResponse = await app!.inject({
        method: "PUT", url: `/teacher/students/${ids.student}/progression-profile`,
        headers: auth(newTeacherToken), payload: { targetLevelNumber: 2 },
      });
      assert.equal(newResponse.statusCode, 200, newResponse.body);
      assert.equal(newResponse.json().targetLevel.number, 2);
    });
  } finally {
    await app?.close();
    await cleanup();
    await prisma.$disconnect();
  }
});
