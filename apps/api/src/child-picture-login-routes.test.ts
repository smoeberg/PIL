import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import fastifyCookie from "@fastify/cookie";
import fastifyJwt from "@fastify/jwt";
import type { PrismaClient } from "@pil/database";
import { hashChildPictureSequence, type ChildPictureId } from "./child-picture-login.js";
import { registerChildPictureLoginRoutes } from "./routes/child-picture-login-routes.js";

const studentId = "11111111-1111-4111-8111-111111111111";
const teacherId = "22222222-2222-4222-8222-222222222222";
const studentEmail = "elev@example.test";
const sequence: ChildPictureId[] = ["tree", "car", "house", "cat", "flower", "star"];

type StoredLogin = { userId: string; salt: string | null; passwordHash: string | null; updatedAt: Date };

async function setup(options: { actorRole?: string; hasRelationship?: boolean; stored?: StoredLogin | null } = {}) {
  const actorRole = options.actorRole ?? "TEACHER";
  const hasRelationship = options.hasRelationship ?? true;
  let stored = options.stored ?? null;
  const auditActions: string[] = [];
  const prisma = {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (where.id === teacherId) return { id: teacherId, role: actorRole, status: "ACTIVE" };
        if (where.id === studentId) return { id: studentId, role: "STUDENT", status: "ACTIVE" };
        return null;
      },
      findFirst: async ({ where }: { where: { email: string; role: string; status: string } }) => {
        if (where.email === studentEmail && where.role === "STUDENT" && where.status === "ACTIVE") {
          return { id: studentId, displayName: "Elev", email: studentEmail };
        }
        return null;
      },
    },
    teachingRelationship: { findFirst: async () => hasRelationship ? { id: "relationship-1" } : null },
    membership: { findFirst: async () => null },
    childPictureLogin: {
      findUnique: async () => stored,
      upsert: async ({ create, update }: { create: { userId: string }; update: { updatedAt: Date } }) => {
        stored = { userId: create.userId, salt: null, passwordHash: null, ...update };
        return stored;
      },
      update: async ({ data }: { data: { salt: string; passwordHash: string } }) => {
        if (!stored) throw new Error("Missing picture login");
        stored = { ...stored, ...data, updatedAt: new Date() };
        return stored;
      },
      deleteMany: async () => {
        const count = stored ? 1 : 0;
        stored = null;
        return { count };
      },
    },
    auditEvent: { create: async ({ data }: { data: { action: string } }) => { auditActions.push(data.action); return data; } },
    $transaction: async (callback: (tx: unknown) => unknown) => callback(prisma),
  } as unknown as PrismaClient;
  const app = Fastify();
  await app.register(fastifyCookie);
  await app.register(fastifyJwt, { secret: "child-picture-test-secret" });
  app.decorate("authenticate", async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: "Missing or invalid token." });
    }
  });
  registerChildPictureLoginRoutes(app, { prisma });
  return { app, getStored: () => stored, auditActions };
}

async function close(app: Awaited<ReturnType<typeof setup>>["app"]) {
  await app.close();
}

test("an adult enables picture login without choosing the child's sequence", async () => {
  const context = await setup();
  const token = context.app.jwt.sign({ sub: teacherId });
  const response = await context.app.inject({
    method: "PUT",
    url: `/students/${studentId}/child-picture-login`,
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(context.getStored()?.userId, studentId);
  assert.equal(context.getStored()?.salt, null);
  assert.equal(context.getStored()?.passwordHash, null);
  assert.deepEqual(context.auditActions, ["child_picture_login.activated"]);
  await close(context.app);
});

test("a teacher without an active relationship cannot activate picture login", async () => {
  const context = await setup({ hasRelationship: false });
  const token = context.app.jwt.sign({ sub: teacherId });
  const response = await context.app.inject({
    method: "PUT",
    url: `/students/${studentId}/child-picture-login`,
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(response.statusCode, 403);
  assert.equal(context.getStored(), null);
  await close(context.app);
});

test("the student chooses a private sequence after adult activation", async () => {
  const context = await setup();
  const adultToken = context.app.jwt.sign({ sub: teacherId });
  await context.app.inject({
    method: "PUT",
    url: `/students/${studentId}/child-picture-login`,
    headers: { authorization: `Bearer ${adultToken}` },
  });
  const studentToken = context.app.jwt.sign({ sub: studentId });
  const response = await context.app.inject({
    method: "PUT",
    url: "/auth/child-picture-login",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { sequence },
  });
  assert.equal(response.statusCode, 200);
  assert.notEqual(context.getStored()?.passwordHash, sequence.join(","));
  assert.deepEqual(context.auditActions, ["child_picture_login.activated", "child_picture_login.configured"]);
  await close(context.app);
});

test("the student cannot configure picture login before adult activation", async () => {
  const context = await setup();
  const studentToken = context.app.jwt.sign({ sub: studentId });
  const response = await context.app.inject({
    method: "PUT",
    url: "/auth/child-picture-login",
    headers: { authorization: `Bearer ${studentToken}` },
    payload: { sequence },
  });
  assert.equal(response.statusCode, 403);
  await close(context.app);
});

test("picture login issues a session only for the correct sequence", async () => {
  const stored = await hashChildPictureSequence(sequence);
  const context = await setup({ stored: { userId: studentId, ...stored, updatedAt: new Date() } });
  const success = await context.app.inject({
    method: "POST",
    url: "/auth/child-picture-login",
    payload: { email: studentEmail, sequence },
  });
  assert.equal(success.statusCode, 200);
  assert.match(String(success.headers["set-cookie"] ?? ""), /pil\.token=/);
  const failure = await context.app.inject({
    method: "POST",
    url: "/auth/child-picture-login",
    payload: { email: studentEmail, sequence: [...sequence].reverse() },
  });
  assert.equal(failure.statusCode, 401);
  await close(context.app);
});
