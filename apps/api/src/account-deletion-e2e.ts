import "./env.js";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { PrismaClient } from "@pil/database";
import { createConfiguredSourceStorage } from "./storage-factory.js";
import { processStorageDeletionJobs } from "./retention.js";

const ids = {
  teacher: "a1111111-1111-4111-8111-111111111111",
  student: "a2222222-2222-4222-8222-222222222222",
  relationship: "a3333333-3333-4333-8333-333333333333",
  studentAsset: "a7777777-7777-4777-8777-777777777771",
  teacherAsset: "a7777777-7777-4777-8777-777777777772",
};
const emails = {
  teacher: "account-deletion-teacher@pil.invalid",
  student: "account-deletion-student@pil.invalid",
};
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const baseUrl = process.env.PIL_BROWSER_BASE_URL ?? "http://localhost:3100";
const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;

function assertLoopback(value: string, label: string) {
  const hostname = new URL(value).hostname;
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(hostname), `${label} must use a loopback URL.`);
}

assertLoopback(apiUrl, "NEXT_PUBLIC_API_URL");
assertLoopback(baseUrl, "PIL_BROWSER_BASE_URL");
assert.ok(process.env.DATABASE_URL, "DATABASE_URL must point to a local test database.");
const databaseHostname = new URL(process.env.DATABASE_URL).hostname;
assert.ok(["localhost", "127.0.0.1", "::1"].includes(databaseHostname), "DATABASE_URL must use a loopback host.");
assert.ok(!process.env.S3_BUCKET && !process.env.S3_ACCESS_KEY_ID && !process.env.S3_SECRET_ACCESS_KEY, "This E2E requires local audio storage.");
assert.ok(modulePath, "PLAYWRIGHT_MODULE_PATH must point to the installed Playwright package.");

const require = createRequire(import.meta.url);
const { chromium } = require(modulePath);
const prisma = new PrismaClient();
const storage = createConfiguredSourceStorage("AUDIO_STORAGE_DIR", ".pil-audio");
const userIds = [ids.teacher, ids.student];
const contexts: any[] = [];
const pageErrors: string[] = [];
let browser: any;
let studentStorageKey: string | null = null;
let teacherStorageKey: string | null = null;

async function apiJson(response: any, expectedStatus: number, label: string): Promise<any> {
  const body = await response.json().catch(() => null);
  assert.equal(response.status(), expectedStatus, `${label}: HTTP ${response.status()} ${JSON.stringify(body)}`);
  return body;
}

async function cleanup() {
  const assets = await prisma.audioAsset.findMany({
    where: { uploaderId: { in: userIds } },
    select: { storageKey: true },
  });
  const keys = new Set<string>([studentStorageKey, teacherStorageKey].filter((key): key is string => Boolean(key)));
  for (const asset of assets) if (asset.storageKey) keys.add(asset.storageKey);
  for (const key of keys) await storage.remove(key).catch(() => undefined);

  await prisma.storageDeletionJob.deleteMany({ where: { storageKey: { in: [...keys] } } });
  await prisma.audioAsset.deleteMany({ where: { uploaderId: { in: userIds } } });
  await prisma.studentNote.deleteMany({ where: { studentId: ids.student } });
  await prisma.empiricalEvent.deleteMany({ where: { studentRef: ids.student } });
  await prisma.accessGrant.deleteMany({
    where: { OR: [{ studentId: ids.student }, { teacherId: ids.teacher }] },
  });
  await prisma.loginToken.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.auditEvent.deleteMany({
    where: {
      OR: [
        { actorId: { in: userIds } },
        { resourceId: { in: [ids.student, ids.teacher, ids.relationship, ids.studentAsset, ids.teacherAsset] } },
      ],
    },
  });
  await prisma.teachingRelationship.deleteMany({ where: { id: ids.relationship } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

async function seed() {
  await prisma.user.create({
    data: { id: ids.teacher, displayName: "Konto E2E lærer", email: emails.teacher, role: "TEACHER" },
  });
  await prisma.user.create({
    data: { id: ids.student, displayName: "Konto E2E elev", email: emails.student, role: "STUDENT" },
  });
  await prisma.teachingRelationship.create({
    data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
  });
  await prisma.studentNote.create({
    data: { studentId: ids.student, content: "Denne private note skal slettes med kontoen." },
  });
  await prisma.empiricalEvent.create({
    data: { studentRef: ids.student, action: "accountDeletionE2E", occurredAt: new Date() },
  });
  await prisma.accessGrant.create({
    data: { studentId: ids.student, teacherId: ids.teacher, status: "GRANTED" },
  });
  await prisma.loginToken.create({
    data: {
      userId: ids.student,
      tokenHash: "account-deletion-e2e-login-token",
      expiresAt: new Date(Date.now() + 60_000),
    },
  });

  const studentFile = await storage.put(Buffer.from("student-account-deletion-audio"));
  studentStorageKey = studentFile.key;
  await prisma.audioAsset.create({
    data: {
      id: ids.studentAsset,
      kind: "STUDENT_RECORDING",
      uploaderId: ids.student,
      format: "audio/webm",
      storageKey: studentFile.key,
      checksum: studentFile.checksum,
    },
  });
  const teacherFile = await storage.put(Buffer.from("teacher-account-deletion-audio"));
  teacherStorageKey = teacherFile.key;
  await prisma.audioAsset.create({
    data: {
      id: ids.teacherAsset,
      kind: "REFERENCE",
      uploaderId: ids.teacher,
      format: "audio/webm",
      storageKey: teacherFile.key,
      checksum: teacherFile.checksum,
    },
  });
}

async function signIn(email: string, label: string) {
  const context = await browser.newContext();
  contexts.push(context);
  const response = await context.request.post(`${apiUrl}/auth/dev-login`, { data: { email } });
  const login = await apiJson(response, 200, `${label} dev-login`);
  const page = await context.newPage();
  page.on("pageerror", (error: Error) => pageErrors.push(`${label}: ${error.message}`));
  return { context, page, token: login.token as string };
}

async function verifyDatabase() {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: ids.student } });
  assert.equal(user.status, "DELETED");
  assert.equal(user.displayName, null);
  assert.equal(user.email, null);

  const relationship = await prisma.teachingRelationship.findUniqueOrThrow({ where: { id: ids.relationship } });
  assert.equal(relationship.status, "ENDED");
  assert.ok(relationship.endsAt);
  assert.equal(await prisma.studentNote.count({ where: { studentId: ids.student } }), 0);
  assert.equal(await prisma.empiricalEvent.count({ where: { studentRef: ids.student } }), 0);
  assert.equal(await prisma.accessGrant.count({ where: { OR: [{ studentId: ids.student }, { teacherId: ids.teacher }] } }), 0);
  assert.equal(await prisma.loginToken.count({ where: { userId: ids.student } }), 0);
  assert.equal(await prisma.audioAsset.count({ where: { uploaderId: ids.student } }), 0);
  assert.equal(await prisma.audioAsset.count({ where: { uploaderId: ids.teacher } }), 1);

  await processStorageDeletionJobs(prisma as never, storage, { workerId: "account-deletion-e2e" });
  const studentKey = studentStorageKey;
  const teacherKey = teacherStorageKey;
  assert.ok(studentKey);
  assert.ok(teacherKey);
  await assert.rejects(() => storage.get(studentKey), { code: "ENOENT" });
  assert.equal((await storage.get(teacherKey)).toString(), "teacher-account-deletion-audio");
  const audit = await prisma.auditEvent.findFirst({
    where: { actorId: ids.student, action: "user.deleted", resourceId: ids.student },
  });
  assert.ok(audit, "The account deletion must be audited.");
}

async function main() {
  await cleanup();
  await seed();
  browser = await chromium.launch({ headless: true });
  const student = await signIn(emails.student, "student");
  await student.page.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  const accountPanel = student.page.locator("#konto");
  await accountPanel.waitFor({ state: "visible" });
  await accountPanel.getByText(`Konto E2E elev · ${emails.student}`, { exact: true }).waitFor();
  console.log("PASS real student GUI shows the isolated account and its data consequences");

  await accountPanel.getByRole("button", { name: "Slet min konto", exact: true }).click();
  const deleteResponsePromise = student.page.waitForResponse((response: any) =>
    new URL(response.url()).pathname === "/me" && response.request().method() === "DELETE",
  );
  await accountPanel.getByRole("button", { name: "Ja, slet min konto", exact: true }).click();
  const deleted = await apiJson(await deleteResponsePromise, 200, "GUI account deletion");
  assert.equal(deleted.status, "DELETED");
  await student.page.waitForURL((url: URL) => url.pathname === "/login" && url.searchParams.get("slettet") === "1");
  await student.page.getByText(
    "Din PIL-konto er slettet. Du kan logge ind igen, hvis du får en ny invitation.",
    { exact: true },
  ).waitFor();
  console.log("PASS real browser confirms deletion and shows the login notice");

  const cookies = await student.context.cookies(apiUrl);
  const sessionCookie = cookies.find((cookie: any) => cookie.name === "pil.token");
  assert.ok(!sessionCookie || sessionCookie.value === "", "The session cookie must be cleared.");
  await verifyDatabase();
  console.log("PASS real PostgreSQL and local storage reflect the deleted account and preserve the teacher fixture");

  const stale = await student.context.request.get(`${apiUrl}/me`, {
    headers: { authorization: `Bearer ${student.token}` },
  });
  assert.equal(stale.status(), 401);
  const relogin = await student.context.request.post(`${apiUrl}/auth/dev-login`, { data: { email: emails.student } });
  assert.equal(relogin.status(), 404);
  console.log("PASS the old session and deleted email can no longer authenticate");

  const teacher = await signIn(emails.teacher, "teacher-after-delete");
  const teacherMe = await apiJson(await teacher.context.request.get(`${apiUrl}/me`), 200, "teacher account after deletion");
  assert.equal(teacherMe.user.role, "TEACHER");
  assert.equal(teacherMe.studentOf.length, 0);
  assert.equal(teacherMe.teacherOf.length, 0);
  console.log("PASS the teacher remains active without an active relationship to the deleted student");

  assert.deepEqual(pageErrors, [], "The account deletion journey must not produce uncaught browser errors.");
  console.log("PASS no uncaught browser JavaScript errors during account deletion");
}

try {
  await main();
} finally {
  await Promise.all(contexts.map((context) => context.close().catch(() => undefined)));
  if (browser) await browser.close().catch(() => undefined);
  await cleanup().catch((error) => {
    console.error("Account deletion E2E cleanup failed:", error);
    process.exitCode = 1;
  });
  await prisma.$disconnect();
}
