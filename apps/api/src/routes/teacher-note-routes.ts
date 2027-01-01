import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import { idParams } from "./shared.js";

const studentParams = {
  type: "object",
  required: ["studentId"],
  additionalProperties: false,
  properties: { studentId: { type: "string", format: "uuid" } },
} as const;

const noteBody = {
  body: {
    type: "object",
    required: ["content"],
    additionalProperties: false,
    properties: { content: { type: "string", minLength: 1, maxLength: 8000 } },
  },
} as const;

const errorText = (content: string) => content.trim();

export function registerTeacherNoteRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requireTeacher = async (userId: string) => {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, status: true },
    });
    return user?.role === "TEACHER" && user.status === "ACTIVE";
  };

  app.get<{ Params: { studentId: string } }>(
    "/teacher/students/:studentId/notes",
    { preHandler: [app.authenticate], schema: { params: studentParams } },
    async (request, reply) => {
      if (!(await requireTeacher(request.user.sub))) {
        return reply.code(403).send({ error: "Kun aktive lærere kan se private undervisningsnoter." });
      }
      const relationship = await prisma.teachingRelationship.findFirst({
        where: { teacherId: request.user.sub, studentId: request.params.studentId, status: "ACTIVE" },
        select: { id: true },
      });
      if (!relationship) {
        return reply.code(404).send({ error: "Ingen aktiv undervisningsrelation fundet." });
      }
      return prisma.teacherNote.findMany({
        where: { relationshipId: relationship.id },
        orderBy: { updatedAt: "desc" },
      });
    },
  );

  app.post<{ Params: { studentId: string }; Body: { content: string } }>(
    "/teacher/students/:studentId/notes",
    { preHandler: [app.authenticate], schema: { ...noteBody, params: studentParams } },
    async (request, reply) => {
      if (!(await requireTeacher(request.user.sub))) {
        return reply.code(403).send({ error: "Kun aktive lærere kan oprette private undervisningsnoter." });
      }
      const relationship = await prisma.teachingRelationship.findFirst({
        where: { teacherId: request.user.sub, studentId: request.params.studentId, status: "ACTIVE" },
        select: { id: true },
      });
      if (!relationship) {
        return reply.code(404).send({ error: "Ingen aktiv undervisningsrelation fundet." });
      }
      const content = errorText(request.body.content);
      if (!content) return reply.code(400).send({ error: "Noten må ikke være tom." });
      const result = await prisma.$transaction(async (tx) => {
        // Serialize note creation with relationship termination and account deletion.
        // The preliminary active-relationship read above may become stale.
        const lockedRelationships = await tx.$queryRaw<Array<{
          id: string;
          teacherId: string;
          studentId: string;
          status: string;
        }>>`SELECT "id", "teacherId", "studentId", "status"
           FROM "TeachingRelationship"
           WHERE "id" = ${relationship.id}::uuid
           FOR UPDATE`;
        const locked = lockedRelationships[0];
        if (
          lockedRelationships.length !== 1 ||
          !locked ||
          locked.status !== "ACTIVE" ||
          locked.teacherId !== request.user.sub ||
          locked.studentId !== request.params.studentId
        ) {
          return { kind: "relationship-ended" as const };
        }

        const note = await tx.teacherNote.create({
          data: { relationshipId: relationship.id, content },
        });
        await tx.auditEvent.create({
          data: { actorId: request.user.sub, action: "teacher_note.created", resource: "TeacherNote", resourceId: note.id },
        });
        return { kind: "created" as const, note };
      });
      if (result.kind === "relationship-ended") {
        return reply.code(409).send({ error: "The teaching relationship is no longer active; the note was not created." });
      }
      return reply.code(201).send(result.note);
    },
  );

  app.patch<{ Params: { id: string }; Body: { content: string } }>(
    "/teacher/notes/:id",
    { preHandler: [app.authenticate], schema: { ...noteBody, params: idParams } },
    async (request, reply) => {
      if (!(await requireTeacher(request.user.sub))) {
        return reply.code(403).send({ error: "Kun aktive lærere kan redigere private undervisningsnoter." });
      }
      const note = await prisma.teacherNote.findUnique({ where: { id: request.params.id }, select: { id: true, relationshipId: true } });
      if (!note) return reply.code(404).send({ error: "Noten findes ikke." });
      const content = errorText(request.body.content);
      if (!content) return reply.code(400).send({ error: "Noten må ikke være tom." });
      const result = await prisma.$transaction(async (tx) => {
        // Account deletion locks the relationship before deleting its private notes.
        // Re-read the note after acquiring the same lock to avoid updating a stale row.
        const locked = await tx.$queryRaw<Array<{ teacherId: string }>>`SELECT "teacherId" FROM "TeachingRelationship" WHERE "id" = ${note.relationshipId}::uuid FOR UPDATE`;
        if (!locked.length) return { kind: "not-found" as const };
        if (locked[0].teacherId !== request.user.sub) return { kind: "forbidden" as const };
        const current = await tx.teacherNote.findUnique({ where: { id: note.id } });
        if (!current) return { kind: "not-found" as const };
        const updated = await tx.teacherNote.update({ where: { id: current.id }, data: { content } });
        await tx.auditEvent.create({
          data: { actorId: request.user.sub, action: "teacher_note.updated", resource: "TeacherNote", resourceId: current.id },
        });
        return { kind: "updated" as const, note: updated };
      });
      if (result.kind === "not-found") return reply.code(404).send({ error: "Noten findes ikke." });
      if (result.kind === "forbidden") return reply.code(403).send({ error: "Du har ikke adgang til denne private note." });
      return result.note;
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/teacher/notes/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      if (!(await requireTeacher(request.user.sub))) {
        return reply.code(403).send({ error: "Kun aktive lærere kan slette private undervisningsnoter." });
      }
      const note = await prisma.teacherNote.findUnique({ where: { id: request.params.id }, select: { id: true, relationshipId: true } });
      if (!note) return reply.code(404).send({ error: "Noten findes ikke." });
      const result = await prisma.$transaction(async (tx) => {
        // Match the account-deletion lock order and re-read after the lock.
        const locked = await tx.$queryRaw<Array<{ teacherId: string }>>`SELECT "teacherId" FROM "TeachingRelationship" WHERE "id" = ${note.relationshipId}::uuid FOR UPDATE`;
        if (!locked.length) return { kind: "not-found" as const };
        if (locked[0].teacherId !== request.user.sub) return { kind: "forbidden" as const };
        const current = await tx.teacherNote.findUnique({ where: { id: note.id } });
        if (!current) return { kind: "not-found" as const };
        await tx.teacherNote.delete({ where: { id: current.id } });
        await tx.auditEvent.create({
          data: { actorId: request.user.sub, action: "teacher_note.deleted", resource: "TeacherNote", resourceId: current.id },
        });
        return { kind: "deleted" as const };
      });
      if (result.kind === "not-found") return reply.code(404).send({ error: "Noten findes ikke." });
      if (result.kind === "forbidden") return reply.code(403).send({ error: "Du har ikke adgang til denne private note." });
      return reply.code(204).send();
    },
  );
}
