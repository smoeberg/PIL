import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import fastifyJwt from "@fastify/jwt";
import { frameworkDescription, Prisma, PrismaClient } from "@pil/database";
import { registerProgressionRoutes } from "./progression-routes.js";
import { createPrismaProgressionRepository } from "./prisma-progression-repository.js";

export type BuildServerOptions = {
  prisma?: PrismaClient;
  jwtSecret?: string;
};

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: { sub: string; displayName?: string | null };
    user: { sub: string; displayName?: string | null };
  }
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

type CreateAssignmentBody = {
  relationshipId: string;
  pieceVersionId: string;
  title: string;
  instructions?: string;
  dueAt?: string;
  passages?: {
    anchor: unknown;
    hand?: string;
    tempoBpm?: number;
    instruction?: string;
  }[];
  steps?: {
    title: string;
    instruction?: string;
    anchor?: unknown;
  }[];
};

type CreateSessionBody = {
  assignmentId: string;
};

type UpdateSessionBody = {
  endedAt?: string;
  reflection?: string;
};

type UpdateProgressBody = {
  stepId: string;
  completed?: boolean;
};

type DevLoginBody = {
  email: string;
};

const uuid = { type: "string", format: "uuid" } as const;

const createAssignmentSchema = {
  body: {
    type: "object",
    required: ["relationshipId", "pieceVersionId", "title"],
    additionalProperties: false,
    properties: {
      relationshipId: uuid,
      pieceVersionId: uuid,
      title: { type: "string", minLength: 1, maxLength: 200 },
      instructions: { type: "string", maxLength: 2000 },
      dueAt: { type: "string", format: "date-time" },
      passages: {
        type: "array",
        maxItems: 50,
        items: {
          type: "object",
          required: ["anchor"],
          additionalProperties: false,
          properties: {
            anchor: { type: "object" },
            hand: { type: "string", maxLength: 20 },
            tempoBpm: { type: "integer", minimum: 20, maximum: 300 },
            instruction: { type: "string", maxLength: 1000 },
          },
        },
      },
      steps: {
        type: "array",
        maxItems: 100,
        items: {
          type: "object",
          required: ["title"],
          additionalProperties: false,
          properties: {
            title: { type: "string", minLength: 1, maxLength: 200 },
            instruction: { type: "string", maxLength: 2000 },
            anchor: { type: "object" },
          },
        },
      },
    },
  },
} as const;

const createSessionSchema = {
  body: {
    type: "object",
    required: ["assignmentId"],
    additionalProperties: false,
    properties: { assignmentId: uuid },
  },
} as const;

const updateSessionSchema = {
  body: {
    type: "object",
    minProperties: 1,
    additionalProperties: false,
    properties: {
      endedAt: { type: "string", format: "date-time" },
      reflection: { type: "string", maxLength: 4000 },
    },
  },
} as const;

const updateProgressSchema = {
  body: {
    type: "object",
    required: ["stepId"],
    additionalProperties: false,
    properties: {
      stepId: uuid,
      completed: { type: "boolean", default: true },
    },
  },
} as const;

const devLoginSchema = {
  body: {
    type: "object",
    required: ["email"],
    additionalProperties: false,
    properties: { email: { type: "string", format: "email", maxLength: 200 } },
  },
} as const;

export async function buildServer(options: BuildServerOptions = {}) {
  const prisma = options.prisma ?? new PrismaClient();
  const jwtSecret = options.jwtSecret ?? process.env.JWT_SECRET ?? "pil-dev-secret-change-me";
  const devLoginEnabled = process.env.DEV_LOGIN_ENABLED !== "false" && process.env.NODE_ENV !== "production";

  const app = Fastify({ logger: true });

  await app.register(cors, {
    origin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
    credentials: true,
  });
  await app.register(fastifyJwt, { secret: jwtSecret });

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });

  app.decorate("authenticate", async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: "Missing or invalid token." });
    }
  });

  app.get("/health", async () => ({ status: "ok", service: "pil-api" }));

  app.post("/auth/dev-login", { schema: devLoginSchema }, async (request, reply) => {
    if (!devLoginEnabled) {
      return reply.code(404).send({ error: "Dev login is disabled." });
    }
    const body = request.body as DevLoginBody;
    const user = await prisma.user.findFirst({
      where: { email: body.email },
      select: { id: true, displayName: true, email: true },
    });
    if (!user) {
      return reply.code(404).send({ error: "No user with that email." });
    }
    const token = app.jwt.sign({ sub: user.id, displayName: user.displayName });
    return { token, user };
  });

  // Pils internal learning framework; not an official EPTA syllabus or certification.
  app.get("/levels", async () => {
    const levels = await prisma.pianoLevel.findMany({
      orderBy: { number: "asc" },
      include: { areas: { orderBy: { position: "asc" } } },
    });
    return {
      framework: "pil-eight-levels",
      description: frameworkDescription,
      levels: levels.map((level) => ({
        number: level.number,
        title: level.title,
        summary: level.description,
        focusAreas: level.areas.map((area) => area.title),
      })),
    };
  });

  app.get<{ Params: { level: string } }>("/levels/:level", async (request, reply) => {
    const number = Number(request.params.level);
    if (!Number.isInteger(number) || number < 1 || number > 8) {
      return reply.code(400).send({ error: "Level must be an integer from 1 to 8." });
    }
    const level = await prisma.pianoLevel.findUnique({
      where: { number },
      include: { areas: { orderBy: { position: "asc" } } },
    });
    if (!level) {
      return reply.code(404).send({ error: "Level not found." });
    }
    return {
      number: level.number,
      title: level.title,
      summary: level.description,
      focusAreas: level.areas.map((area) => area.title),
    };
  });

  app.get(
    "/me",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const user = await prisma.user.findUnique({
        where: { id: request.user.sub },
        select: { id: true, displayName: true, email: true },
      });
      if (!user) {
        return reply.code(404).send({ error: "User not found." });
      }
      const relationships = await prisma.teachingRelationship.findMany({
        where: {
          status: "ACTIVE",
          OR: [{ teacherId: user.id }, { studentId: user.id }],
        },
        include: {
          teacher: { select: { id: true, displayName: true } },
          student: { select: { id: true, displayName: true } },
        },
      });
      return {
        user,
        teacherOf: relationships
          .filter((link) => link.teacherId === user.id)
          .map((link) => ({ relationshipId: link.id, student: link.student })),
        studentOf: relationships
          .filter((link) => link.studentId === user.id)
          .map((link) => ({ relationshipId: link.id, teacher: link.teacher })),
      };
    },
  );

  app.get(
    "/pieces",
    { preHandler: [app.authenticate] },
    async () => {
      return prisma.piece.findMany({
        include: { versions: { orderBy: { version: "asc" } } },
        orderBy: { createdAt: "asc" },
      });
    },
  );

  app.post(
    "/assignments",
    { preHandler: [app.authenticate], schema: createAssignmentSchema },
    async (request, reply) => {
      const body = request.body as CreateAssignmentBody;

      const relationship = await prisma.teachingRelationship.findUnique({
        where: { id: body.relationshipId },
      });
      if (!relationship) {
        return reply.code(404).send({ error: "Teaching relationship not found." });
      }
      if (relationship.teacherId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the assigned teacher can create assignments." });
      }
      if (relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }

      const pieceVersion = await prisma.pieceVersion.findUnique({
        where: { id: body.pieceVersionId },
      });
      if (!pieceVersion) {
        return reply.code(404).send({ error: "Piece version not found." });
      }

      const assignment = await prisma.assignment.create({
        data: {
          relationshipId: body.relationshipId,
          pieceVersionId: body.pieceVersionId,
          createdById: request.user.sub,
          title: body.title,
          instructions: body.instructions,
          dueAt: body.dueAt ? new Date(body.dueAt) : undefined,
          passages: {
            create: (body.passages ?? []).map((passage) => ({
              anchor: passage.anchor as Prisma.InputJsonValue,
              hand: passage.hand,
              tempoBpm: passage.tempoBpm,
              instruction: passage.instruction,
            })),
          },
          steps: {
            create: (body.steps ?? []).map((step, index) => ({
              position: index + 1,
              title: step.title,
              instruction: step.instruction,
              anchor: step.anchor === undefined ? undefined : (step.anchor as Prisma.InputJsonValue),
            })),
          },
        },
        include: {
          passages: true,
          steps: { orderBy: { position: "asc" } },
        },
      });

      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "assignment.created",
          resource: "Assignment",
          resourceId: assignment.id,
        },
      });

      return reply.code(201).send(assignment);
    },
  );

  app.get(
    "/assignments",
    { preHandler: [app.authenticate] },
    async (request) => {
      return prisma.assignment.findMany({
        where: {
          OR: [
            { relationship: { teacherId: request.user.sub } },
            { relationship: { studentId: request.user.sub } },
          ],
        },
        include: {
          pieceVersion: { include: { piece: true } },
          passages: true,
          steps: { orderBy: { position: "asc" } },
        },
        orderBy: { createdAt: "desc" },
      });
    },
  );

  app.get<{ Params: { id: string } }>(
    "/assignments/:id",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const assignment = await prisma.assignment.findUnique({
        where: { id: request.params.id },
        include: {
          relationship: true,
          pieceVersion: { include: { piece: true } },
          passages: true,
          steps: { orderBy: { position: "asc" } },
        },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (
        assignment.relationship.teacherId !== request.user.sub &&
        assignment.relationship.studentId !== request.user.sub
      ) {
        return reply.code(403).send({ error: "You are not part of this assignment." });
      }
      return assignment;
    },
  );

  app.post(
    "/practice-sessions",
    { preHandler: [app.authenticate], schema: createSessionSchema },
    async (request, reply) => {
      const body = request.body as CreateSessionBody;

      const assignment = await prisma.assignment.findUnique({
        where: { id: body.assignmentId },
        include: { relationship: true },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (assignment.relationship.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the assigned student can start a practice session." });
      }

      const session = await prisma.practiceSession.create({
        data: { assignmentId: body.assignmentId, studentId: request.user.sub },
      });
      return reply.code(201).send(session);
    },
  );

  app.get(
    "/practice-sessions",
    { preHandler: [app.authenticate] },
    async (request) => {
      return prisma.practiceSession.findMany({
        where: {
          OR: [
            { studentId: request.user.sub },
            { assignment: { relationship: { teacherId: request.user.sub } } },
          ],
        },
        include: {
          progress: true,
          assignment: { include: { steps: { orderBy: { position: "asc" } } } },
        },
        orderBy: { startedAt: "desc" },
      });
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/practice-sessions/:id",
    { preHandler: [app.authenticate], schema: updateSessionSchema },
    async (request, reply) => {
      const body = request.body as UpdateSessionBody;
      const existing = await prisma.practiceSession.findUnique({
        where: { id: request.params.id },
      });
      if (!existing) {
        return reply.code(404).send({ error: "Practice session not found." });
      }
      if (existing.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the session's student can update it." });
      }
      return prisma.practiceSession.update({
        where: { id: request.params.id },
        data: {
          endedAt: body.endedAt ? new Date(body.endedAt) : undefined,
          reflection: body.reflection,
        },
      });
    },
  );

  app.put<{ Params: { id: string } }>(
    "/practice-sessions/:id/progress",
    { preHandler: [app.authenticate], schema: updateProgressSchema },
    async (request, reply) => {
      const body = request.body as UpdateProgressBody;
      const completed = body.completed ?? true;

      const session = await prisma.practiceSession.findUnique({
        where: { id: request.params.id },
      });
      if (!session) {
        return reply.code(404).send({ error: "Practice session not found." });
      }
      if (session.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the session's student can update progress." });
      }

      const step = await prisma.practiceStep.findUnique({ where: { id: body.stepId } });
      if (!step || step.assignmentId !== session.assignmentId) {
        return reply.code(400).send({ error: "Step does not belong to this session's assignment." });
      }

      return prisma.stepProgress.upsert({
        where: { sessionId_stepId: { sessionId: session.id, stepId: body.stepId } },
        update: { completed },
        create: { sessionId: session.id, stepId: body.stepId, completed },
      });
    },
  );

  registerProgressionRoutes(app, {
    authenticate: async (request, studentId) => {
      try {
        await request.jwtVerify();
      } catch {
        return null;
      }
      const userId = request.user.sub;
      if (userId === studentId) {
        return { userId, role: "STUDENT" };
      }
      const relationship = await prisma.teachingRelationship.findFirst({
        where: { teacherId: userId, studentId, status: "ACTIVE" },
      });
      if (relationship) {
        return { userId, role: "TEACHER" };
      }
      return { userId, role: "OTHER" };
    },
    repository: createPrismaProgressionRepository(prisma),
  });

  return app;
}

export type { FastifyInstance };
