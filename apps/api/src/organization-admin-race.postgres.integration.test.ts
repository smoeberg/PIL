import test from "node:test";
import assert from "node:assert/strict";
import { PrismaClient } from "@pil/database";
import { buildServer } from "./app.js";

process.env.JWT_SECRET ??= "organization-admin-race-test-secret";
process.env.DEV_LOGIN_ENABLED = "true";

const race = {
  organization: "e1010101-1010-4010-8010-101010101010",
  admin: "e2020202-2020-4020-8020-202020202020",
  target: "e3030303-3030-4030-8030-303030303030",
  invitation: "e4040404-4040-4040-8040-404040404040",
  adminMembership: "e5050505-5050-4050-8050-505050505050",
  targetMembership: "e6060606-6060-4060-8060-606060606060",
};
const adminEmail = "org-admin-race@integration.test";

async function cleanup(prisma: PrismaClient) {
  await prisma.organizationInvitationEmailOutbox.deleteMany({ where: { invitation: { organizationId: race.organization } } });
  await prisma.organizationInvitation.deleteMany({ where: { organizationId: race.organization } });
  await prisma.auditEvent.deleteMany({
    where: { OR: [{ actorId: race.admin }, { resourceId: { in: [race.organization, race.invitation] } }] },
  });
  await prisma.membership.deleteMany({ where: { organizationId: race.organization } });
  await prisma.organization.deleteMany({ where: { id: race.organization } });
  await prisma.user.deleteMany({ where: { id: { in: [race.admin, race.target] } } });
}

async function seed(prisma: PrismaClient) {
  await cleanup(prisma);
  await prisma.organization.create({
    data: { id: race.organization, name: "Race organization", kind: "MUSIC_SCHOOL" },
  });
  await prisma.user.createMany({
    data: [
      { id: race.admin, email: adminEmail, role: "TEACHER", status: "ACTIVE" },
      { id: race.target, email: "org-target-race@integration.test", role: "STUDENT", status: "ACTIVE" },
    ],
  });
  await prisma.membership.create({
    data: { id: race.adminMembership, userId: race.admin, organizationId: race.organization, role: "ORGANIZATION_ADMIN", active: true },
  });
  await prisma.membership.create({
    data: { id: race.targetMembership, userId: race.target, organizationId: race.organization, role: "STUDENT", active: true },
  });
  await prisma.organizationInvitation.create({
    data: {
      id: race.invitation,
      organizationId: race.organization,
      inviterId: race.admin,
      email: "existing-invitee@integration.test",
      role: "STUDENT",
      tokenHash: "race-invitation-token-hash",
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
}

function gateAdminRead(prisma: PrismaClient) {
  let reachedResolve!: () => void;
  let releaseResolve!: () => void;
  const reached = new Promise<void>((resolve) => { reachedResolve = resolve; });
  const released = new Promise<void>((resolve) => { releaseResolve = resolve; });
  let triggered = false;

  const gated = new Proxy(prisma, {
    get(target, property) {
      if (property !== "membership") {
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      }
      const delegate = Reflect.get(target, property, target) as object;
      return new Proxy(delegate, {
        get(delegateTarget, delegateProperty) {
          const method = Reflect.get(delegateTarget, delegateProperty, delegateTarget);
          if (delegateProperty === "findFirst" || delegateProperty === "findMany") {
            return async (...args: unknown[]) => {
              const result = await Reflect.apply(method, delegateTarget, args);
              const query = args[0] as { where?: { role?: string; active?: boolean } };
              if (!triggered && query.where?.role === "ORGANIZATION_ADMIN" && query.where?.active === true) {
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
    },
  }) as PrismaClient;

  return { prisma: gated, reached, release: () => releaseResolve() };
}

async function login(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const response = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email } });
  assert.equal(response.statusCode, 200, response.body);
  return response.json().token as string;
}

async function deleteAccount(app: Awaited<ReturnType<typeof buildServer>>, email: string) {
  const token = await login(app, email);
  const response = await app.inject({ method: "DELETE", url: "/me", headers: { authorization: `Bearer ${token}` } });
  assert.equal(response.statusCode, 200, response.body);
}

test("PostgreSQL organization update rechecks admin membership after a concurrent revocation", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAdminRead> | undefined;

  try {
    await seed(prisma);
    gate = gateAdminRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    const token = await login(app, adminEmail);
    const pendingUpdate = app.inject({
      method: "PATCH",
      url: `/organization-admin/organizations/${race.organization}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Must not persist after revocation" },
    });

    await gate.reached;
    await prisma.membership.updateMany({
      where: { userId: race.admin, organizationId: race.organization, role: "ORGANIZATION_ADMIN", active: true },
      data: { active: false },
    });
    gate.release();

    const response = await pendingUpdate;
    assert.equal(response.statusCode, 403, response.body);
    assert.equal((await prisma.organization.findUnique({ where: { id: race.organization } }))?.name, "Race organization");
    assert.equal(await prisma.auditEvent.count({ where: { action: "organization.updated", resourceId: race.organization } }), 0);
  } finally {
    gate?.release();
    if (app) await app.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});

test("PostgreSQL invitation creation rechecks admin membership after a concurrent revocation", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAdminRead> | undefined;

  try {
    await seed(prisma);
    gate = gateAdminRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    const token = await login(app, adminEmail);
    const pendingCreate = app.inject({
      method: "POST",
      url: "/organization-admin/invitations",
      headers: { authorization: `Bearer ${token}` },
      payload: { organizationId: race.organization, email: "new-invitee@integration.test", role: "STUDENT" },
    });

    await gate.reached;
    await prisma.membership.updateMany({
      where: { userId: race.admin, organizationId: race.organization, role: "ORGANIZATION_ADMIN", active: true },
      data: { active: false },
    });
    gate.release();

    const response = await pendingCreate;
    assert.equal(response.statusCode, 403, response.body);
    assert.equal(await prisma.organizationInvitation.count({ where: { organizationId: race.organization, email: "new-invitee@integration.test" } }), 0);
    assert.equal(await prisma.organizationInvitationEmailOutbox.count({ where: { invitation: { email: "new-invitee@integration.test" } } }), 0);
  } finally {
    gate?.release();
    if (app) await app.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});

test("PostgreSQL invitation revocation rechecks admin membership after a concurrent revocation", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAdminRead> | undefined;

  try {
    await seed(prisma);
    gate = gateAdminRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    const token = await login(app, adminEmail);
    const pendingRevoke = app.inject({
      method: "POST",
      url: `/organization-admin/invitations/${race.invitation}/revoke`,
      headers: { authorization: `Bearer ${token}` },
    });

    await gate.reached;
    await prisma.membership.updateMany({
      where: { userId: race.admin, organizationId: race.organization, role: "ORGANIZATION_ADMIN", active: true },
      data: { active: false },
    });
    gate.release();

    const response = await pendingRevoke;
    assert.equal(response.statusCode, 403, response.body);
    assert.equal((await prisma.organizationInvitation.findUnique({ where: { id: race.invitation } }))?.status, "PENDING");
    assert.equal(await prisma.auditEvent.count({ where: { action: "organization.invitation.revoked", resourceId: race.invitation } }), 0);
  } finally {
    gate?.release();
    if (app) await app.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});

test("PostgreSQL organization update rechecks access after a concurrent account deletion", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let deletionApp: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAdminRead> | undefined;

  try {
    await seed(prisma);
    gate = gateAdminRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    deletionApp = await buildServer({ prisma });
    const token = await login(app, adminEmail);
    const pendingUpdate = app.inject({
      method: "PATCH",
      url: `/organization-admin/organizations/${race.organization}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { name: "Must not persist after account deletion" },
    });

    await gate.reached;
    await deleteAccount(deletionApp, adminEmail);
    gate.release();

    const response = await pendingUpdate;
    assert.equal(response.statusCode, 403, response.body);
    assert.equal((await prisma.organization.findUnique({ where: { id: race.organization } }))?.name, "Race organization");
    assert.equal((await prisma.user.findUnique({ where: { id: race.admin } }))?.status, "DELETED");
    assert.equal(await prisma.membership.count({ where: { userId: race.admin, active: true } }), 0);
  } finally {
    gate?.release();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});

test("PostgreSQL invitation creation rechecks access after a concurrent account deletion", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let deletionApp: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAdminRead> | undefined;

  try {
    await seed(prisma);
    gate = gateAdminRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    deletionApp = await buildServer({ prisma });
    const token = await login(app, adminEmail);
    const pendingCreate = app.inject({
      method: "POST",
      url: "/organization-admin/invitations",
      headers: { authorization: `Bearer ${token}` },
      payload: { organizationId: race.organization, email: "deleted-admin-invitee@integration.test", role: "STUDENT" },
    });

    await gate.reached;
    await deleteAccount(deletionApp, adminEmail);
    gate.release();

    const response = await pendingCreate;
    assert.equal(response.statusCode, 403, response.body);
    assert.equal(await prisma.organizationInvitation.count({ where: { organizationId: race.organization, email: "deleted-admin-invitee@integration.test" } }), 0);
    assert.equal((await prisma.user.findUnique({ where: { id: race.admin } }))?.status, "DELETED");
  } finally {
    gate?.release();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});

test("PostgreSQL member role change rechecks admin membership after a concurrent revocation", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAdminRead> | undefined;

  try {
    await seed(prisma);
    gate = gateAdminRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    const token = await login(app, adminEmail);
    const pendingRoleChange = app.inject({
      method: "PATCH",
      url: `/organization-admin/organizations/${race.organization}/members/${race.targetMembership}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { role: "TEACHER" },
    });

    await gate.reached;
    await prisma.membership.updateMany({
      where: { userId: race.admin, organizationId: race.organization, role: "ORGANIZATION_ADMIN", active: true },
      data: { active: false },
    });
    gate.release();

    const response = await pendingRoleChange;
    assert.equal(response.statusCode, 403, response.body);
    const target = await prisma.membership.findUnique({ where: { id: race.targetMembership } });
    assert.equal(target?.role, "STUDENT");
    assert.equal(target?.active, true);
    assert.equal(await prisma.auditEvent.count({ where: { action: "organization.member_role_changed", resourceId: race.targetMembership } }), 0);
  } finally {
    gate?.release();
    if (app) await app.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});

test("PostgreSQL member removal rechecks admin membership after a concurrent revocation", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAdminRead> | undefined;

  try {
    await seed(prisma);
    gate = gateAdminRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    const token = await login(app, adminEmail);
    const pendingRemoval = app.inject({
      method: "DELETE",
      url: `/organization-admin/organizations/${race.organization}/members/${race.targetMembership}`,
      headers: { authorization: `Bearer ${token}` },
    });

    await gate.reached;
    await prisma.membership.updateMany({
      where: { userId: race.admin, organizationId: race.organization, role: "ORGANIZATION_ADMIN", active: true },
      data: { active: false },
    });
    gate.release();

    const response = await pendingRemoval;
    assert.equal(response.statusCode, 403, response.body);
    const target = await prisma.membership.findUnique({ where: { id: race.targetMembership } });
    assert.equal(target?.role, "STUDENT");
    assert.equal(target?.active, true);
    assert.equal(await prisma.auditEvent.count({ where: { action: "organization.member_removed", resourceId: race.targetMembership } }), 0);
  } finally {
    gate?.release();
    if (app) await app.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});


test("PostgreSQL member role change rechecks access after a concurrent account deletion", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let deletionApp: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAdminRead> | undefined;

  try {
    await seed(prisma);
    gate = gateAdminRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    deletionApp = await buildServer({ prisma });
    const token = await login(app, adminEmail);
    const pendingRoleChange = app.inject({
      method: "PATCH",
      url: `/organization-admin/organizations/${race.organization}/members/${race.targetMembership}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { role: "TEACHER" },
    });

    await gate.reached;
    await deleteAccount(deletionApp, adminEmail);
    gate.release();

    const response = await pendingRoleChange;
    assert.equal(response.statusCode, 403, response.body);
    const target = await prisma.membership.findUnique({ where: { id: race.targetMembership } });
    assert.equal(target?.role, "STUDENT");
    assert.equal(target?.active, true);
    assert.equal((await prisma.user.findUnique({ where: { id: race.admin } }))?.status, "DELETED");
    assert.equal(await prisma.auditEvent.count({ where: { action: "organization.member_role_changed", resourceId: race.targetMembership } }), 0);
  } finally {
    gate?.release();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});

test("PostgreSQL member removal rechecks access after a concurrent account deletion", async (t) => {
  if (!process.env.DATABASE_URL) {
    if (process.env.CI === "true") throw new Error("DATABASE_URL skal være sat i CI.");
    t.skip("DATABASE_URL is not set; the API test runner supplies embedded PostgreSQL in CI.");
    return;
  }

  const prisma = new PrismaClient();
  let app: Awaited<ReturnType<typeof buildServer>> | undefined;
  let deletionApp: Awaited<ReturnType<typeof buildServer>> | undefined;
  let gate: ReturnType<typeof gateAdminRead> | undefined;

  try {
    await seed(prisma);
    gate = gateAdminRead(prisma);
    app = await buildServer({ prisma: gate.prisma });
    deletionApp = await buildServer({ prisma });
    const token = await login(app, adminEmail);
    const pendingRemoval = app.inject({
      method: "DELETE",
      url: `/organization-admin/organizations/${race.organization}/members/${race.targetMembership}`,
      headers: { authorization: `Bearer ${token}` },
    });

    await gate.reached;
    await deleteAccount(deletionApp, adminEmail);
    gate.release();

    const response = await pendingRemoval;
    assert.equal(response.statusCode, 403, response.body);
    const target = await prisma.membership.findUnique({ where: { id: race.targetMembership } });
    assert.equal(target?.role, "STUDENT");
    assert.equal(target?.active, true);
    assert.equal((await prisma.user.findUnique({ where: { id: race.admin } }))?.status, "DELETED");
    assert.equal(await prisma.auditEvent.count({ where: { action: "organization.member_removed", resourceId: race.targetMembership } }), 0);
  } finally {
    gate?.release();
    if (app) await app.close();
    if (deletionApp) await deletionApp.close();
    await cleanup(prisma);
    await prisma.$disconnect();
  }
});
