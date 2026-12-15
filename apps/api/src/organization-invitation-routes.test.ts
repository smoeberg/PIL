process.env.DEV_LOGIN_ENABLED = "true";
process.env.JWT_SECRET = "test-jwt-secret";

import test from "node:test";
import { createDecipheriv, createHash } from "node:crypto";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

const adminId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const orgId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const otherOrgId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const adminEmail = "org-admin@example.test";

async function setup() {
  const { prisma, state } = createFakePrisma();
  state.users[adminId] = {
    id: adminId,
    displayName: "Organisationsadmin",
    email: adminEmail,
    role: "TEACHER",
    status: "ACTIVE",
  };
  state.organizations.push(
    { id: orgId, name: "Musikskolen", kind: "MUSIC_SCHOOL", createdAt: new Date() },
    { id: otherOrgId, name: "Anden skole", kind: "MUSIC_SCHOOL", createdAt: new Date() },
  );
  state.memberships.push({
    id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    userId: adminId,
    organizationId: orgId,
    role: "ORGANIZATION_ADMIN",
    active: true,
    createdAt: new Date(),
  });
  const app = await buildServer({ prisma });
  const login = await app.inject({ method: "POST", url: "/auth/dev-login", payload: { email: adminEmail } });
  assert.equal(login.statusCode, 200);
  return { app, token: login.json().token as string, state };
}

test("organisationsadministrator kan oprette og se en invitation i egen organisation", async () => {
  const { app, token, state } = await setup();
  const created = await app.inject({
    method: "POST",
    url: "/organization-admin/invitations",
    headers: { authorization: `Bearer ${token}` },
    payload: { organizationId: orgId, email: "new-teacher@example.test", role: "TEACHER" },
  });
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().invitation.email, "new-teacher@example.test");
  assert.equal(created.json().delivery, "QUEUED");
  assert.equal(JSON.stringify(created.json()).includes("token"), false);
  assert.equal(state.organizationInvitations.length, 1);
  assert.match(state.organizationInvitations[0].tokenHash, /^[a-f0-9]{64}$/);
  assert.equal(state.organizationInvitationEmailOutbox.length, 1);
  assert.notEqual(state.organizationInvitationEmailOutbox[0].tokenCiphertext, state.organizationInvitations[0].tokenHash);

  const listed = await app.inject({
    method: "GET",
    url: `/organization-admin/invitations?organizationId=${orgId}`,
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(listed.statusCode, 200);
  assert.equal(listed.json().invitations.length, 1);
  assert.equal(listed.json().invitations[0].emailDelivery.status, "PENDING");

  const overview = await app.inject({
    method: "GET",
    url: "/organization-admin/overview",
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(overview.statusCode, 200);
  assert.deepEqual(overview.json().organizations.map((organization: { id: string }) => organization.id), [orgId]);

  const me = await app.inject({
    method: "GET",
    url: "/me",
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().memberships.some((membership: { organizationId: string; role: string }) =>
    membership.organizationId === orgId && membership.role === "ORGANIZATION_ADMIN",
  ), true);
  await app.close();
});

test("organisationsadministrator kan ikke invitere eller læse i en anden organisation", async () => {
  const { app, token } = await setup();
  const create = await app.inject({
    method: "POST",
    url: "/organization-admin/invitations",
    headers: { authorization: `Bearer ${token}` },
    payload: { organizationId: otherOrgId, email: "intruder@example.test", role: "STUDENT" },
  });
  assert.equal(create.statusCode, 404);
  const list = await app.inject({
    method: "GET",
    url: `/organization-admin/invitations?organizationId=${otherOrgId}`,
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(list.statusCode, 404);
  await app.close();
});

test("PIL_ADMIN kan ikke vælges som organisationsinvitation", async () => {
  const { app, token } = await setup();
  const response = await app.inject({
    method: "POST",
    url: "/organization-admin/invitations",
    headers: { authorization: `Bearer ${token}` },
    payload: { organizationId: orgId, email: "root@example.test", role: "PIL_ADMIN" },
  });
  assert.equal(response.statusCode, 400);
  await app.close();
});

test("ny konto oprettes først ved accept, og invitationstokenet kan kun bruges én gang", async () => {
  const { app, token, state } = await setup();
  const created = await app.inject({
    method: "POST",
    url: "/organization-admin/invitations",
    headers: { authorization: `Bearer ${token}` },
    payload: { organizationId: orgId, email: "accepted-teacher@example.test", role: "TEACHER" },
  });
  assert.equal(created.statusCode, 201);
  assert.equal(Object.values(state.users).some((user) => user.email === "accepted-teacher@example.test"), false);

  const [version, ivText, tagText, encryptedText] = state.organizationInvitationEmailOutbox[0].tokenCiphertext.split(":");
  assert.equal(version, "v1");
  const key = createHash("sha256").update("test-jwt-secret").digest();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  const rawToken = Buffer.concat([
    decipher.update(Buffer.from(encryptedText, "base64url")),
    decipher.final(),
  ]).toString("utf8");

  const accepted = await app.inject({
    method: "POST",
    url: "/organization-invitations/accept",
    payload: { token: rawToken, displayName: "Ny underviser" },
  });
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.json().nextStep, "SIGN_IN");
  const createdUser = Object.values(state.users).find((user) => user.email === "accepted-teacher@example.test");
  assert.equal(createdUser?.role, "TEACHER");
  assert.equal(state.memberships.some((membership) => membership.userId === createdUser?.id && membership.organizationId === orgId && membership.active), true);
  assert.equal(state.organizationInvitations[0].status, "ACCEPTED");

  const replay = await app.inject({
    method: "POST",
    url: "/organization-invitations/accept",
    payload: { token: rawToken },
  });
  assert.equal(replay.statusCode, 410);
  await app.close();
});

test("eksisterende konto kan acceptere en organisationsrolle uden at ændre sin globale rolle", async () => {
  const { app, token, state } = await setup();
  const existingUserId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  const existingEmail = "existing-teacher@example.test";
  state.users[existingUserId] = {
    id: existingUserId,
    displayName: "Eksisterende underviser",
    email: existingEmail,
    role: "TEACHER",
    status: "ACTIVE",
  };
  const created = await app.inject({
    method: "POST",
    url: "/organization-admin/invitations",
    headers: { authorization: `Bearer ${token}` },
    payload: { organizationId: orgId, email: existingEmail, role: "ORGANIZATION_ADMIN" },
  });
  assert.equal(created.statusCode, 201);
  const [version, ivText, tagText, encryptedText] = state.organizationInvitationEmailOutbox[0].tokenCiphertext.split(":");
  assert.equal(version, "v1");
  const key = createHash("sha256").update("test-jwt-secret").digest();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  const rawToken = Buffer.concat([
    decipher.update(Buffer.from(encryptedText, "base64url")),
    decipher.final(),
  ]).toString("utf8");
  const existingLogin = await app.inject({
    method: "POST",
    url: "/auth/dev-login",
    payload: { email: existingEmail },
  });
  assert.equal(existingLogin.statusCode, 200);
  const accepted = await app.inject({
    method: "POST",
    url: "/organization-invitations/accept",
    headers: { authorization: `Bearer ${existingLogin.json().token}` },
    payload: { token: rawToken },
  });
  assert.equal(accepted.statusCode, 200);
  assert.equal(accepted.json().role, "ORGANIZATION_ADMIN");
  assert.equal(state.users[existingUserId].role, "TEACHER");
  assert.equal(state.memberships.some((membership) =>
    membership.userId === existingUserId &&
    membership.organizationId === orgId &&
    membership.role === "ORGANIZATION_ADMIN" &&
    membership.active,
  ), true);
  await app.close();
});
