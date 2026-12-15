import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import { idParams, uuid } from "./shared.js";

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

export function registerSessionRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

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
      if (assignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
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
      // Godkendte historikadgange udvider den aktive undervisers liste med
      // elevens tidligere øvesessioner (ADR 0007).
      const granted = await prisma.accessGrant.findMany({
        where: { teacherId: request.user.sub, status: "GRANTED" },
        select: { studentId: true },
      });
      const grantedIds = granted.map((row: { studentId: string }) => row.studentId);
      return prisma.practiceSession.findMany({
        where: {
          OR: [
            // Elevens egen øvehistorik følger eleven på tværs af afsluttede relationer (ADR 0007).
            { studentId: request.user.sub },
            { assignment: { relationship: { teacherId: request.user.sub, status: "ACTIVE" } } },
            ...(grantedIds.length ? [{ studentId: { in: grantedIds } }] : []),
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
    { preHandler: [app.authenticate], schema: { ...updateSessionSchema, params: idParams } },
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
      const sessionAssignment = await prisma.assignment.findUnique({
        where: { id: existing.assignmentId },
        include: { relationship: true },
      });
      if (!sessionAssignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (sessionAssignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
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
    { preHandler: [app.authenticate], schema: { ...updateProgressSchema, params: idParams } },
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
      const sessionAssignment = await prisma.assignment.findUnique({
        where: { id: session.assignmentId },
        include: { relationship: true },
      });
      if (!sessionAssignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (sessionAssignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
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
}
