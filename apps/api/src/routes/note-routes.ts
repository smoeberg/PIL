import type { FastifyInstance, FastifyReply } from "fastify";
import type { PrismaClient } from "@pil/database";
import type { NormalizedMeasure } from "../musicxml.js";
import { AnchorValidationError, parseOptionalMusicalAnchor } from "../musical-anchor.js";
import { idParams, uuid } from "./shared.js";
import { Prisma } from "@pil/database";

type CreateNoteBody = {
  assignmentId?: string;
  anchor?: unknown;
  content: string;
};

const createNoteSchema = {
  body: {
    type: "object",
    required: ["content"],
    additionalProperties: false,
    properties: {
      assignmentId: uuid,
      anchor: { type: "object" },
      content: { type: "string", minLength: 1, maxLength: 4000 },
    },
  },
} as const;

const updateNoteSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    minProperties: 1,
    properties: {
      content: { type: "string", minLength: 1, maxLength: 4000 },
      anchor: { type: ["object", "null"] },
    },
  },
} as const;

export function registerNoteRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const validateAnchor = async (
    reply: FastifyReply,
    anchor: unknown,
    assignmentId: string | null | undefined,
  ): Promise<boolean> => {
    if (anchor === undefined || anchor === null) return true;
    if (!assignmentId) {
      await reply.code(400).send({ error: "Et anker kræver en lektie med noder." });
      return false;
    }
    const assignment = await prisma.assignment.findUnique({
      where: { id: assignmentId },
      select: { pieceVersionId: true },
    });
    if (!assignment?.pieceVersionId) {
      await reply.code(400).send({ error: "Lektien har ingen nodeversion, så anker kan ikke bruges." });
      return false;
    }
    const structure = await prisma.musicStructure.findUnique({
      where: { pieceVersionId: assignment.pieceVersionId },
    });
    try {
      parseOptionalMusicalAnchor(
        anchor,
        structure ? { measures: structure.measures as unknown as NormalizedMeasure[] } : null,
        assignment.pieceVersionId,
      );
    } catch (error) {
      if (error instanceof AnchorValidationError) {
        await reply.code(400).send({ error: error.message });
        return false;
      }
      throw error;
    }
    return true;
  };

  app.get(
    "/notes",
    { preHandler: [app.authenticate] },
    async (request) => {
      return prisma.studentNote.findMany({
        where: { studentId: request.user.sub },
        include: { assignment: { select: { id: true, title: true } } },
        orderBy: { updatedAt: "desc" },
      });
    },
  );

  app.post(
    "/notes",
    { preHandler: [app.authenticate], schema: createNoteSchema },
    async (request, reply) => {
      const body = request.body as CreateNoteBody;
      if (body.assignmentId) {
        const assignment = await prisma.assignment.findUnique({
          where: { id: body.assignmentId },
          include: { relationship: true },
        });
        if (!assignment) {
          return reply.code(404).send({ error: "Assignment not found." });
        }
        if (assignment.relationship.studentId !== request.user.sub) {
          return reply.code(403).send({ error: "Only the assigned student can attach a note to this assignment." });
        }
      }
      if (!(await validateAnchor(reply, body.anchor, body.assignmentId))) {
        return reply;
      }
      const note = await prisma.studentNote.create({
        data: {
          studentId: request.user.sub,
          assignmentId: body.assignmentId,
          anchor: body.anchor === undefined ? undefined : (body.anchor as Prisma.InputJsonValue),
          content: body.content,
        },
      });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "student_note.created", resource: "StudentNote", resourceId: note.id },
      });
      return reply.code(201).send(note);
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/notes/:id",
    { preHandler: [app.authenticate], schema: { ...updateNoteSchema, params: idParams } },
    async (request, reply) => {
      const body = request.body as { content?: string; anchor?: unknown };
      const note = await prisma.studentNote.findUnique({ where: { id: request.params.id } });
      if (!note) {
        return reply.code(404).send({ error: "Note not found." });
      }
      if (note.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the note's author can edit it." });
      }
      if (!(await validateAnchor(reply, body.anchor, note.assignmentId))) {
        return reply;
      }
      const updated = await prisma.studentNote.update({
        where: { id: note.id },
        data: {
          content: body.content,
          anchor: body.anchor === undefined ? undefined : body.anchor === null ? Prisma.JsonNull : (body.anchor as Prisma.InputJsonValue),
        },
        include: { assignment: { select: { id: true, title: true } } },
      });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "student_note.updated", resource: "StudentNote", resourceId: note.id },
      });
      return updated;
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/notes/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const note = await prisma.studentNote.findUnique({ where: { id: request.params.id } });
      if (!note) {
        return reply.code(404).send({ error: "Note not found." });
      }
      if (note.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the note's author can delete it." });
      }
      await prisma.studentNote.delete({ where: { id: note.id } });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "student_note.deleted", resource: "StudentNote", resourceId: note.id },
      });
      reply.code(204);
      return null;
    },
  );
}
