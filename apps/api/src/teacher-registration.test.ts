import assert from "node:assert/strict";
import Fastify from "fastify";
import test from "node:test";
import type { PrismaClient } from "@pil/database";
import type { Mailer } from "./mailer.js";
import { registerAuthRoutes } from "./routes/auth-routes.js";

function setup() {
  let created: { id: string; email: string; displayName: string } | null = null;
  let createCalls = 0;
  const prisma = {
    user: {
      findFirst: async () => created ? { id: created.id } : null,
      create: async ({ data }: { data: { email: string; displayName: string; role: string } }) => {
        createCalls += 1;
        created = { id: "11111111-1111-4111-8111-111111111111", email: data.email, displayName: data.displayName };
        return created;
      },
    },
    loginToken: {
      deleteMany: async () => ({ count: 0 }),
      create: async () => ({ id: "login-token" }),
    },
  } as unknown as PrismaClient;
  const mailer: Mailer = { sendMail: async () => true };
  const app = Fastify();
  registerAuthRoutes(app, { prisma, mailer });
  return { app, getCreateCalls: () => createCalls };
}

async function withEnv<T>(values: Record<string, string | undefined>, run: () => Promise<T>): Promise<T> {
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    return await run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

const payload = { email: "teacher@example.test", displayName: "Test Teacher" };

test("teacher self-registration is disabled by default", async () => {
  await withEnv({ NODE_ENV: "test", TEACHER_REGISTRATION_ENABLED: undefined }, async () => {
    const { app, getCreateCalls } = setup();
    const response = await app.inject({ method: "POST", url: "/auth/register-teacher", payload });
    assert.equal(response.statusCode, 404);
    assert.equal(getCreateCalls(), 0);
    await app.close();
  });
});

test("teacher self-registration can be explicitly enabled outside production", async () => {
  await withEnv({ NODE_ENV: "test", TEACHER_REGISTRATION_ENABLED: "true" }, async () => {
    const { app, getCreateCalls } = setup();
    const response = await app.inject({ method: "POST", url: "/auth/register-teacher", payload });
    assert.equal(response.statusCode, 202);
    assert.equal(getCreateCalls(), 1);
    await app.close();
  });
});

test("teacher self-registration remains disabled in production even when explicitly enabled", async () => {
  await withEnv({ NODE_ENV: "production", TEACHER_REGISTRATION_ENABLED: "true" }, async () => {
    const { app, getCreateCalls } = setup();
    const response = await app.inject({ method: "POST", url: "/auth/register-teacher", payload });
    assert.equal(response.statusCode, 404);
    assert.equal(getCreateCalls(), 0);
    await app.close();
  });
});
