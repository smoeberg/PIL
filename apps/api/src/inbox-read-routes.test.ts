import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import fastifyCookie from "@fastify/cookie";
import fastifyJwt from "@fastify/jwt";
import type { PrismaClient } from "@pil/database";
import { registerAssignmentRoutes } from "./routes/assignment-routes.js";
import { registerAudioRoutes } from "./routes/audio-routes.js";

const studentId = "11111111-1111-4111-8111-111111111111";
const feedbackId = "33333333-3333-4333-8333-333333333333";
const jobId = "44444444-4444-4444-8444-444444444444";
const interpretationId = "55555555-5555-4555-8555-555555555555";

async function setup() {
  const calls: { feedbackWhere?: unknown; interpretationWhere?: unknown } = {};
  const prisma = {
    feedback: {
      updateMany: async (args: { where: unknown }) => {
        calls.feedbackWhere = args.where;
        return { count: 1 };
      },
    },
    aIInterpretation: {
      findFirst: async (args: { where: unknown }) => {
        calls.interpretationWhere = args.where;
        return { id: interpretationId, readAt: null };
      },
      update: async () => ({ id: interpretationId, readAt: new Date() }),
    },
  } as unknown as PrismaClient;
  const app = Fastify();
  await app.register(fastifyCookie);
  await app.register(fastifyJwt, { secret: "inbox-read-test-secret" });
  app.decorate("authenticate", async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: "Missing or invalid token." });
    }
  });
  registerAssignmentRoutes(app, { prisma, scoreLayerRetentionDays: null });
  registerAudioRoutes(app, { prisma, audioStorage: {} as never, audioRetentionDays: 90 });
  const token = app.jwt.sign({ sub: studentId });
  return { app, token, calls };
}

test("students can acknowledge their own shared feedback", async () => {
  const context = await setup();
  const response = await context.app.inject({
    method: "POST",
    url: `/feedback/${feedbackId}/acknowledge`,
    headers: { authorization: `Bearer ${context.token}` },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().status, "ACKNOWLEDGED");
  assert.deepEqual(context.calls.feedbackWhere, {
    id: feedbackId,
    studentId,
    status: { in: ["SHARED", "ACKNOWLEDGED"] },
  });
  await context.app.close();
});

test("students can mark their own approved analysis as read", async () => {
  const context = await setup();
  const response = await context.app.inject({
    method: "POST",
    url: `/analysis-jobs/${jobId}/interpretations/${interpretationId}/read`,
    headers: { authorization: `Bearer ${context.token}` },
  });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().id, interpretationId);
  assert.ok(response.json().readAt);
  assert.deepEqual(context.calls.interpretationWhere, {
    id: interpretationId,
    jobId,
    status: { in: ["ACCEPTED", "ADJUSTED"] },
    job: { audioAsset: { uploaderId: studentId, kind: "STUDENT_RECORDING" } },
  });
  await context.app.close();
});
