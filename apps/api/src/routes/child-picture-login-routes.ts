import type { FastifyInstance, FastifyReply } from "fastify";
import type { PrismaClient } from "@pil/database";
import {
  CHILD_PICTURE_IDS,
  MAX_CHILD_PICTURE_SEQUENCE_LENGTH,
  MIN_CHILD_PICTURE_SEQUENCE_LENGTH,
  hashChildPictureSequence,
  parseChildPictureSequence,
  verifyChildPictureSequence,
} from "../child-picture-login.js";
import { issueSessionCookie } from "./session-cookie.js";

const studentParams = {
  type: "object",
  required: ["studentId"],
  additionalProperties: false,
  properties: { studentId: { type: "string", format: "uuid" } },
} as const;

const sequenceSchema = {
  type: "array",
  minItems: MIN_CHILD_PICTURE_SEQUENCE_LENGTH,
  maxItems: MAX_CHILD_PICTURE_SEQUENCE_LENGTH,
  uniqueItems: true,
  items: { type: "string", enum: [...CHILD_PICTURE_IDS] },
} as const;

const sequenceBodySchema = {
  type: "object",
  required: ["sequence"],
  additionalProperties: false,
  properties: { sequence: sequenceSchema },
} as const;

const loginSchema = {
  body: {
    type: "object",
    required: ["email", "sequence"],
    additionalProperties: false,
    properties: {
      email: { type: "string", format: "email", maxLength: 200 },
      sequence: sequenceSchema,
    },
  },
} as const;

const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX = 5;

export function registerChildPictureLoginRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;
  const attempts = new Map<string, number[]>();

  const enforceRateLimit = (email: string, reply: FastifyReply): boolean => {
    const now = Date.now();
    const windowStart = now - RATE_WINDOW_MS;
    if (attempts.size > 10_000) {
      for (const [key, timestamps] of attempts) {
        const kept = timestamps.filter((timestamp) => timestamp > windowStart);
        if (kept.length === 0) attempts.delete(key);
        else attempts.set(key, kept);
      }
    }
    const recent = (attempts.get(email) ?? []).filter((timestamp) => timestamp > windowStart);
    if (recent.length >= RATE_MAX) {
      reply.code(429).send({ error: "For many picture login attempts. Try again later." });
      return false;
    }
    recent.push(now);
    attempts.set(email, recent);
    return true;
  };

  const canActivate = async (actorId: string, studentId: string): Promise<boolean> => {
    const actor = await prisma.user.findUnique({
      where: { id: actorId },
      select: { role: true, status: true },
    });
    if (!actor || actor.status !== "ACTIVE") return false;
    if (actor.role === "PIL_ADMIN") return true;
    if (actor.role === "TEACHER") {
      const relationship = await prisma.teachingRelationship.findFirst({
        where: { teacherId: actorId, studentId, status: "ACTIVE" },
        select: { id: true },
      });
      return Boolean(relationship);
    }
    if (actor.role === "ORGANIZATION_ADMIN") {
      const membership = await prisma.membership.findFirst({
        where: {
          userId: actorId,
          role: "ORGANIZATION_ADMIN",
          active: true,
          organization: { memberships: { some: { userId: studentId, role: "STUDENT", active: true } } },
        },
        select: { id: true },
      });
      return Boolean(membership);
    }
    return false;
  };

  const findStudent = async (studentId: string) => {
    const student = await prisma.user.findUnique({
      where: { id: studentId },
      select: { id: true, role: true, status: true },
    });
    return student?.role === "STUDENT" && student.status === "ACTIVE" ? student : null;
  };

  const statusFor = async (studentId: string) => {
    const record = await prisma.childPictureLogin.findUnique({
      where: { userId: studentId },
      select: { passwordHash: true, updatedAt: true },
    });
    return { enabled: Boolean(record), configured: Boolean(record?.passwordHash), updatedAt: record?.updatedAt ?? null };
  };

  app.get("/students/:studentId/child-picture-login", {
    preHandler: [app.authenticate],
    schema: { params: studentParams },
  }, async (request, reply) => {
    const { studentId } = request.params as { studentId: string };
    if (!await findStudent(studentId)) return reply.code(404).send({ error: "Elevkontoen blev ikke fundet." });
    if (!await canActivate(request.user.sub, studentId)) return reply.code(403).send({ error: "Du har ikke adgang til at administrere elevens billedlogin." });
    return statusFor(studentId);
  });

  app.put("/students/:studentId/child-picture-login", {
    preHandler: [app.authenticate],
    schema: { params: studentParams },
  }, async (request, reply) => {
    const { studentId } = request.params as { studentId: string };
    if (!await findStudent(studentId)) return reply.code(404).send({ error: "Elevkontoen blev ikke fundet." });
    if (!await canActivate(request.user.sub, studentId)) return reply.code(403).send({ error: "Du har ikke adgang til at aktivere elevens billedlogin." });
    await prisma.$transaction(async (tx) => {
      await tx.childPictureLogin.upsert({
        where: { userId: studentId },
        create: { userId: studentId },
        update: { updatedAt: new Date() },
      });
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "child_picture_login.activated",
          resource: "User",
          resourceId: studentId,
        },
      });
    });
    return statusFor(studentId);
  });

  app.delete("/students/:studentId/child-picture-login", {
    preHandler: [app.authenticate],
    schema: { params: studentParams },
  }, async (request, reply) => {
    const { studentId } = request.params as { studentId: string };
    if (!await findStudent(studentId)) return reply.code(404).send({ error: "Elevkontoen blev ikke fundet." });
    if (!await canActivate(request.user.sub, studentId)) return reply.code(403).send({ error: "Du har ikke adgang til at fjerne elevens billedlogin." });
    await prisma.$transaction(async (tx) => {
      await tx.childPictureLogin.deleteMany({ where: { userId: studentId } });
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "child_picture_login.disabled",
          resource: "User",
          resourceId: studentId,
        },
      });
    });
    return { enabled: false, configured: false, updatedAt: null };
  });

  app.get("/auth/child-picture-login/status", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    if (!await findStudent(request.user.sub)) return reply.code(403).send({ error: "Billedlogin er kun til elevkonti." });
    return statusFor(request.user.sub);
  });

  app.put("/auth/child-picture-login", {
    preHandler: [app.authenticate],
    schema: { body: sequenceBodySchema },
  }, async (request, reply) => {
    if (!await findStudent(request.user.sub)) return reply.code(403).send({ error: "Billedlogin er kun til elevkonti." });
    const existing = await prisma.childPictureLogin.findUnique({
      where: { userId: request.user.sub },
      select: { userId: true },
    });
    if (!existing) return reply.code(403).send({ error: "En lærer eller administrator skal aktivere billedlogin først." });
    const body = request.body as { sequence: unknown };
    const sequence = parseChildPictureSequence(body.sequence);
    if (!sequence) return reply.code(400).send({ error: "Vælg mellem 6 og 9 forskellige billeder." });
    const { salt, passwordHash } = await hashChildPictureSequence(sequence);
    await prisma.$transaction(async (tx) => {
      await tx.childPictureLogin.update({
        where: { userId: request.user.sub },
        data: { salt, passwordHash },
      });
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "child_picture_login.configured",
          resource: "User",
          resourceId: request.user.sub,
          metadata: { sequenceLength: sequence.length },
        },
      });
    });
    return { enabled: true, configured: true, updatedAt: new Date().toISOString() };
  });

  app.post("/auth/child-picture-login", {
    schema: loginSchema,
    config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
  }, async (request, reply) => {
    const body = request.body as { email: string; sequence: unknown };
    const email = body.email.trim().toLowerCase();
    if (!enforceRateLimit(email, reply)) return;
    const sequence = parseChildPictureSequence(body.sequence);
    if (!sequence) return reply.code(400).send({ error: "Vælg mellem 6 og 9 forskellige billeder." });
    const user = await prisma.user.findFirst({
      where: { email, role: "STUDENT", status: "ACTIVE" },
      select: { id: true, displayName: true, email: true },
    });
    const record = user ? await prisma.childPictureLogin.findUnique({
      where: { userId: user.id },
      select: { salt: true, passwordHash: true },
    }) : null;
    if (!user || !record?.salt || !record.passwordHash || !await verifyChildPictureSequence(sequence, record.salt, record.passwordHash)) {
      return reply.code(401).send({ error: "Billedlogin er ugyldigt." });
    }
    const token = app.jwt.sign({ sub: user.id, displayName: user.displayName }, { expiresIn: "12h" });
    issueSessionCookie(reply, token);
    return { user: { id: user.id, displayName: user.displayName, email: user.email } };
  });
}
