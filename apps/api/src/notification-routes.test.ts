process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const ownerId = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const ownerEmail = "notification-owner@example.test";
const otherEmail = "notification-other@example.test";

test("notifikationer er brugerafgrænsede og kan markeres læst", async () => {
  const { prisma, state } = createFakePrisma();
  state.users[ownerId] = { id: ownerId, displayName: "Ejer", email: ownerEmail, role: "TEACHER", status: "ACTIVE" };
  state.users[otherId] = { id: otherId, displayName: "Anden", email: otherEmail, role: "STUDENT", status: "ACTIVE" };

  const rows = [
    { id: "33333333-3333-4333-8333-333333333333", userId: ownerId, type: "MESSAGE", title: "Ny besked", body: null, href: "/messages", createdAt: new Date("2026-12-30T08:00:00Z"), readAt: null as Date | null },
    { id: "44444444-4444-4444-8444-444444444444", userId: otherId, type: "FEEDBACK", title: "Ny feedback", body: null, href: "/student", createdAt: new Date("2026-12-30T08:01:00Z"), readAt: null as Date | null },
  ];
  const notificationModel = {
    findMany: async ({ where, take }: { where: { userId: string; readAt?: null }; take: number }) =>
      rows.filter((row) => row.userId === where.userId && (where.readAt === undefined || row.readAt === null)).slice(0, take),
    count: async ({ where }: { where: { userId: string; readAt: null } }) =>
      rows.filter((row) => row.userId === where.userId && row.readAt === null).length,
    updateMany: async ({ where, data }: { where: { id?: string; userId: string; readAt: null }; data: { readAt: Date } }) => {
      const matches = rows.filter((row) => row.userId === where.userId && row.readAt === null &&
        (where.id === undefined || row.id === where.id));
      for (const row of matches) row.readAt = data.readAt;
      return { count: matches.length };
    },
  };
  Object.assign(prisma, { notification: notificationModel });

  const app = await buildServer({ prisma });
  const ownerLogin = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: ownerEmail } });
  const otherLogin = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: otherEmail } });
  const ownerToken = ownerLogin.json().token as string;
  const otherToken = otherLogin.json().token as string;

  const listed = await app.inject({ method: "GET", url: "/notifications", headers: { authorization: `Bearer ${ownerToken}` } });
  assert.equal(listed.statusCode, 200);
  assert.equal(listed.json().notifications.length, 1);
  assert.equal(listed.json().notifications[0].title, "Ny besked");
  assert.equal(listed.json().unreadCount, 1);

  const cannotReadOther = await app.inject({
    method: "PATCH",
    url: `/notifications/${rows[0].id}/read`,
    headers: { authorization: `Bearer ${otherToken}` },
  });
  assert.equal(cannotReadOther.statusCode, 200);
  assert.equal(cannotReadOther.json().updated, 0);
  assert.equal(rows[0].readAt, null);

  const marked = await app.inject({
    method: "PATCH",
    url: `/notifications/${rows[0].id}/read`,
    headers: { authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(marked.statusCode, 200);
  assert.equal(marked.json().updated, 1);
  assert.notEqual(rows[0].readAt, null);

  const remaining = await app.inject({ method: "POST", url: "/notifications/read-all", headers: { authorization: `Bearer ${ownerToken}` } });
  assert.equal(remaining.statusCode, 200);
  assert.equal(remaining.json().updated, 0);
  await app.close();
});

test("notifikationslisten kræver login", async () => {
  const { prisma } = createFakePrisma();
  Object.assign(prisma, { notification: { findMany: async () => [], count: async () => 0, updateMany: async () => ({ count: 0 }) } });
  const app = await buildServer({ prisma });
  const response = await app.inject({ method: "GET", url: "/notifications" });
  assert.equal(response.statusCode, 401);
  await app.close();
});
