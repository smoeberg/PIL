import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "operations-settings-postgres-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const adminId = "f1111111-1111-4111-8111-111111111111";
const teacherId = "f2222222-2222-4222-8222-222222222222";
const adminEmail = "operations-postgres-admin@integration.test";
const teacherEmail = "operations-postgres-teacher@integration.test";

async function login(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const response = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().token as string;
}

test("PostgreSQL driftsindstillinger gemmes og gendannes med audit og rolleadgang", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  const previous = await prisma.platformOperationsConfig.findUnique({ where: { id: 1 } });

  const cleanup = async () => {
    await prisma.auditEvent.deleteMany({ where: { actorId: { in: [adminId, teacherId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [adminId, teacherId] } } });
    if (previous) {
      const values = {
        hostingProvider: previous.hostingProvider,
        hostingRegion: previous.hostingRegion,
        databaseProvider: previous.databaseProvider,
        databaseRegion: previous.databaseRegion,
        storageProvider: previous.storageProvider,
        storageRegion: previous.storageRegion,
        backupProvider: previous.backupProvider,
        backupRegion: previous.backupRegion,
        emailProvider: previous.emailProvider,
        emailRegion: previous.emailRegion,
        rpoHours: previous.rpoHours,
        rtoHours: previous.rtoHours,
        retentionDays: previous.retentionDays,
        updatedAt: previous.updatedAt,
      };
      await prisma.platformOperationsConfig.upsert({
        where: { id: 1 },
        create: { id: 1, ...values },
        update: values,
      });
    } else {
      await prisma.platformOperationsConfig.deleteMany({ where: { id: 1 } });
    }
  };

  try {
    await cleanup();
    await prisma.user.createMany({
      data: [
        { id: adminId, displayName: "Operations Admin", email: adminEmail, role: "PIL_ADMIN", status: "ACTIVE" },
        { id: teacherId, displayName: "Operations Teacher", email: teacherEmail, role: "TEACHER", status: "ACTIVE" },
      ],
    });
    app = await buildServer({ prisma });
    const adminToken = await login(app, adminEmail);
    const teacherToken = await login(app, teacherEmail);
    const payload = {
      hostingProvider: "PostgreSQL Hosting",
      hostingRegion: "EU-Test",
      databaseProvider: null,
      databaseRegion: null,
      storageProvider: null,
      storageRegion: null,
      backupProvider: null,
      backupRegion: null,
      emailProvider: null,
      emailRegion: null,
      rpoHours: 12,
      rtoHours: 2,
      retentionDays: 14,
    };

    const saved = await app.inject({ method: "PUT", url: "/admin/operations-settings", headers: { authorization: `Bearer ${adminToken}` }, payload });
    assert.equal(saved.statusCode, 200, saved.body);
    assert.equal(saved.json().config.hostingProvider, "PostgreSQL Hosting");
    const stored = await prisma.platformOperationsConfig.findUnique({ where: { id: 1 } });
    assert.equal(stored?.hostingRegion, "EU-Test");
    assert.equal(stored?.rpoHours, 12);
    assert.equal(stored?.retentionDays, 14);

    const audit = await prisma.auditEvent.findFirst({
      where: { action: "admin.operations_settings.updated", actorId: adminId },
      orderBy: { occurredAt: "desc" },
    });
    assert.equal(audit?.resource, "PlatformOperationsConfig");
    assert.equal(JSON.stringify(audit?.metadata).includes("PostgreSQL Hosting"), false);

    const forbidden = await app.inject({ method: "GET", url: "/admin/operations-settings", headers: { authorization: `Bearer ${teacherToken}` } });
    assert.equal(forbidden.statusCode, 403);
  } finally {
    if (app) await app.close();
    await cleanup();
    await prisma.$disconnect();
  }
});
