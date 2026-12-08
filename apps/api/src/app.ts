import Fastify, { type FastifyInstance } from "fastify";
import { frameworkDescription, Prisma, PrismaClient } from "@pil/database";

export type BuildServerOptions = {
  prisma?: PrismaClient;
};

type CreateAssignmentBody = {
  relationshipId: string;
  pieceVersionId: string;
  createdById: string;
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

type ListAssignmentsQuery = {
  relationshipId?: string;
};

type CreateSessionBody = {
  assignmentId: string;
  studentId: string;
};

type UpdateSessionBody = {
  endedAt?: string;
  reflection?: string;
};

type UpdateProgressBody = {
  stepId: string;
  completed?: boolean;
};

const uuid = { type: "string", format: "uuid" } as const;

const createAssignmentSchema = {
  body: {
    type: "object",
    required: ["relationshipId", "pieceVersionId", "createdById", "title"],
    additionalProperties: false,
    properties: {
      relationshipId: uuid,
      pieceVersionId: uuid,
      createdById: uuid,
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

const listAssignmentsSchema = {
  querystring: {
    type: "object",
    additionalProperties: false,
    properties: { relationshipId: uuid },
  },
} as const;

const createSessionSchema = {
  body: {
    type: "object",
    required: ["assignmentId", "studentId"],
    additionalProperties: false,
    properties: { assignmentId: uuid, studentId: uuid },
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

export function buildServer(options: BuildServerOptions = {}) {
  const prisma = options.prisma ?? new PrismaClient();
  const app = Fastify({ logger: true });

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });

  app.get("/health", async () => ({ status: "ok", service: "pil-api" }));

  // Pils internal learning framework; not an official EPTA syllabus or certification.
  app.get("/levels", async () => {
    const levels = await prisma.pianoLevel.findMany({
      orderBy: { id: "asc" },
      include: { areas: { orderBy: { position: "asc" } } },
    });
    return {
      framework: "pil-eight-levels",
      description: frameworkDescription,
      levels: levels.map((level) => ({
        number: level.id,
        title: level.title,
        summary: level.summary,
        focusAreas: level.areas.map((area) => area.name),
      })),
    };
  });

  app.get<{ Params: { level: string } }>("/levels/:level", async (request, reply) => {
    const number = Number(request.params.level);
    if (!Number.isInteger(number) || number < 1 || number > 8) {
      return reply.code(400).send({ error: "Level must be an integer from 1 to 8." });
    }
    const level = await prisma.pianoLevel.findUnique({
      where: { id: number },
      include: { areas: { orderBy: { position: "asc" } } },
    });
    if (!level) {
      return reply.code(404).send({ error: "Level not found." });
    }
    return {
      number: level.id,
      title: level.title,
      summary: level.summary,
      focusAreas: level.areas.map((area) => area.name),
    };
  });

  app.post(
    "/assignments",
    { schema: createAssignmentSchema },
    async (request, reply) => {
      const body = request.body as CreateAssignmentBody;

      const relationship = await prisma.teachingRelationship.findUnique({
        where: { id: body.relationshipId },
      });
      if (!relationship) {
        return reply.code(404).send({ error: "Teaching relationship not found." });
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

      const creator = await prisma.user.findUnique({ where: { id: body.createdById } });
      if (!creator) {
        return reply.code(404).send({ error: "Creating user not found." });
      }

      const assignment = await prisma.assignment.create({
        data: {
          relationshipId: body.relationshipId,
          pieceVersionId: body.pieceVersionId,
          createdById: body.createdById,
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
          actorId: body.createdById,
          action: "assignment.created",
          resource: "Assignment",
          resourceId: assignment.id,
        },
      });

      return reply.code(201).send(assignment);
    },
  );

  app.get<{ Querystring: ListAssignmentsQuery }>(
    "/assignments",
    { schema: listAssignmentsSchema },
    async (request) => {
      return prisma.assignment.findMany({
        where: request.query.relationshipId
          ? { relationshipId: request.query.relationshipId }
          : undefined,
        include: {
          pieceVersion: { include: { piece: true } },
          passages: true,
          steps: { orderBy: { position: "asc" } },
        },
        orderBy: { createdAt: "desc" },
      });
    },
  );

  app.get<{ Params: { id: string } }>("/assignments/:id", async (request, reply) => {
    const assignment = await prisma.assignment.findUnique({
      where: { id: request.params.id },
      include: {
        pieceVersion: { include: { piece: true } },
        passages: true,
        steps: { orderBy: { position: "asc" } },
      },
    });
    if (!assignment) {
      return reply.code(404).send({ error: "Assignment not found." });
    }
    return assignment;
  });

  app.post(
    "/practice-sessions",
    { schema: createSessionSchema },
    async (request, reply) => {
      const body = request.body as CreateSessionBody;

      const assignment = await prisma.assignment.findUnique({
        where: { id: body.assignmentId },
        include: { relationship: true },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (assignment.relationship.studentId !== body.studentId) {
        return reply.code(403).send({ error: "Student is not part of this assignment." });
      }

      const session = await prisma.practiceSession.create({
        data: { assignmentId: body.assignmentId, studentId: body.studentId },
      });
      return reply.code(201).send(session);
    },
  );

  app.get<{ Querystring: { studentId?: string } }>(
    "/practice-sessions",
    {
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: { studentId: uuid },
        },
      },
    },
    async (request) => {
      return prisma.practiceSession.findMany({
        where: request.query.studentId
          ? { studentId: request.query.studentId }
          : undefined,
        include: { progress: true, assignment: { include: { steps: { orderBy: { position: "asc" } } } } },
        orderBy: { startedAt: "desc" },
      });
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/practice-sessions/:id",
    { schema: updateSessionSchema },
    async (request, reply) => {
      const body = request.body as UpdateSessionBody;
      const existing = await prisma.practiceSession.findUnique({
        where: { id: request.params.id },
      });
      if (!existing) {
        return reply.code(404).send({ error: "Practice session not found." });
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
    { schema: updateProgressSchema },
    async (request, reply) => {
      const body = request.body as UpdateProgressBody;
      const completed = body.completed ?? true;

      const session = await prisma.practiceSession.findUnique({
        where: { id: request.params.id },
      });
      if (!session) {
        return reply.code(404).send({ error: "Practice session not found." });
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

  return app;
}

export type { FastifyInstance };
