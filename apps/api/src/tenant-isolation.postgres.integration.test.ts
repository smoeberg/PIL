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

    app = await buildServer({ prisma: new PrismaClient() });
    const login = async (email: string) => {
      const response = await app!.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
      assert.equal(response.statusCode, 200, `dev login failed for ${email}: ${response.body}`);
      return response.json().token as string;
    };
    const [adminAToken, adminBToken, teacherAToken] = await Promise.all([
      login("tenant-admin-a@integration.test"),
      login("tenant-admin-b@integration.test"),
      login("tenant-teacher-a@integration.test"),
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
