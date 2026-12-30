import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import { idParams, uuid } from "./shared.js";

const createSchema = {
  body: {
    type: "object",
    required: ["relationshipId", "startsAt", "endsAt", "timeZone"],
    additionalProperties: false,
    properties: {
      relationshipId: uuid,
      startsAt: { type: "string", format: "date-time" },
      endsAt: { type: "string", format: "date-time" },
      timeZone: { type: "string", minLength: 1, maxLength: 100 },
      title: { type: "string", maxLength: 200 },
    },
  },
} as const;

const updateSchema = {
  body: {
    type: "object",
    minProperties: 1,
    additionalProperties: false,
    properties: {
      startsAt: { type: "string", format: "date-time" },
      endsAt: { type: "string", format: "date-time" },
      timeZone: { type: "string", minLength: 1, maxLength: 100 },
      title: { type: ["string", "null"], maxLength: 200 },
      status: { enum: ["COMPLETED", "CANCELLED"] },
    },
  },
} as const;

function validTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function validInterval(startsAt: Date, endsAt: Date): boolean {
  return Number.isFinite(startsAt.getTime()) && Number.isFinite(endsAt.getTime()) && endsAt > startsAt;
}

export function registerScheduledLessonRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const activeTeacherRelationship = async (teacherId: string, relationshipId: string) => {
    const teacher = await prisma.user.findUnique({
      where: { id: teacherId },
      select: { role: true, status: true },
    });
    if (teacher?.role !== "TEACHER" || teacher.status !== "ACTIVE") return null;
    return prisma.teachingRelationship.findFirst({
      where: { id: relationshipId, teacherId, status: "ACTIVE" },
      select: { id: true, teacherId: true, studentId: true },
    });
  };

  app.get("/lessons", { preHandler: [app.authenticate] }, async (request, reply) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { role: true, status: true },
    });
    if (!user || user.status !== "ACTIVE") return reply.code(401).send({ error: "Inactive account." });
    if (user.role !== "TEACHER" && user.role !== "STUDENT") {
      return reply.code(403).send({ error: "Only teachers and students can view lessons." });
    }

    const where = user.role === "TEACHER"
      ? { relationship: { teacherId: request.user.sub, status: "ACTIVE" as const } }
      : { relationship: { studentId: request.user.sub } };

    return prisma.scheduledLesson.findMany({
      where,
      include: {
        relationship: {
          select: {
            id: true,
            teacherId: true,
            studentId: true,
            teacher: { select: { id: true, displayName: true } },
            student: { select: { id: true, displayName: true } },
          },
        },
        assignments: { select: { id: true, title: true, instructions: true, dueAt: true } },
      },
      orderBy: { startsAt: "asc" },
    });
  });

  app.post("/lessons", { preHandler: [app.authenticate], schema: createSchema }, async (request, reply) => {
    const body = request.body as {
      relationshipId: string; startsAt: string; endsAt: string; timeZone: string; title?: string;
    };
    const relationship = await activeTeacherRelationship(request.user.sub, body.relationshipId);
    if (!relationship) {
      const teacher = await prisma.user.findUnique({ where: { id: request.user.sub }, select: { role: true } });
      return teacher?.role === "TEACHER"
        ? reply.code(404).send({ error: "Active teaching relationship not found." })
        : reply.code(403).send({ error: "Only active teachers can schedule lessons." });
    }
    const startsAt = new Date(body.startsAt);
    const endsAt = new Date(body.endsAt);
    if (!validInterval(startsAt, endsAt)) return reply.code(400).send({ error: "Lesson end must be after its start." });
    if (!validTimeZone(body.timeZone)) return reply.code(400).send({ error: "A valid IANA time zone is required." });

    const result = await prisma.$transaction(async (tx) => {
      // Serialize lesson creation with relationship termination. The preliminary
      // read above is only an authorization fast-path and may be stale.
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
        locked.studentId !== relationship.studentId
      ) {
        return { kind: "relationship-ended" as const };
      }

      const lesson = await tx.scheduledLesson.create({
        data: {
          relationshipId: relationship.id,
          startsAt,
          endsAt,
          timeZone: body.timeZone,
          title: body.title?.trim() || null,
        },
        include: {
          relationship: { select: { id: true, teacherId: true, studentId: true } },
          assignments: { select: { id: true, title: true, instructions: true, dueAt: true } },
        },
      });
      await tx.auditEvent.create({
        data: { actorId: request.user.sub, action: "scheduled_lesson.created", resource: "ScheduledLesson", resourceId: lesson.id },
      });
      return { kind: "created" as const, lesson };
    });
    if (result.kind === "relationship-ended") {
      return reply.code(409).send({ error: "The teaching relationship is no longer active; the lesson was not created." });
    }
    return reply.code(201).send(result.lesson);
  });

  app.patch<{ Params: { id: string } }>(
    "/lessons/:id",
    { preHandler: [app.authenticate], schema: { params: idParams, ...updateSchema } },
    async (request, reply) => {
      const body = request.body as {
        startsAt?: string; endsAt?: string; timeZone?: string; title?: string | null; status?: "COMPLETED" | "CANCELLED";
      };
      const existing = await prisma.scheduledLesson.findUnique({
        where: { id: request.params.id },
        include: { relationship: { select: { id: true, teacherId: true, studentId: true, status: true } } },
      });
      if (!existing) return reply.code(404).send({ error: "Lesson not found." });
      const relationship = await activeTeacherRelationship(request.user.sub, existing.relationshipId);
      if (!relationship) return reply.code(403).send({ error: "Only the assigned teacher on an active relationship can change this lesson." });

      const result = await prisma.$transaction(async (tx) => {
        // Use the same lock as relationship termination and lesson creation.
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
          locked.teacherId !== request.user.sub
        ) {
          return { kind: "relationship-ended" as const };
        }

        // Re-read after acquiring the relationship lock so concurrent lesson
        // updates cannot use stale status or timestamps.
        const current = await tx.scheduledLesson.findUnique({ where: { id: existing.id } });
        if (!current || current.relationshipId !== relationship.id) {
          return { kind: "not-found" as const };
        }
        if (current.status !== "SCHEDULED") {
          return { kind: "not-scheduled" as const };
        }

        const startsAt = body.startsAt ? new Date(body.startsAt) : current.startsAt;
        const endsAt = body.endsAt ? new Date(body.endsAt) : current.endsAt;
        const timeZone = body.timeZone ?? current.timeZone;
        if (!validInterval(startsAt, endsAt)) return { kind: "invalid-interval" as const };
        if (!validTimeZone(timeZone)) return { kind: "invalid-time-zone" as const };

        const lesson = await tx.scheduledLesson.update({
          where: { id: current.id },
          data: {
            startsAt, endsAt, timeZone,
            ...(body.title !== undefined ? { title: body.title?.trim() || null } : {}),
            ...(body.status ? { status: body.status } : {}),
          },
          include: {
            relationship: { select: { id: true, teacherId: true, studentId: true } },
            assignments: { select: { id: true, title: true, instructions: true, dueAt: true } },
          },
        });
        await tx.auditEvent.create({
          data: { actorId: request.user.sub, action: body.status === "CANCELLED" ? "scheduled_lesson.cancelled" : "scheduled_lesson.updated", resource: "ScheduledLesson", resourceId: lesson.id },
        });
        return { kind: "updated" as const, lesson };
      });

      if (result.kind === "relationship-ended") {
        return reply.code(409).send({ error: "The teaching relationship is no longer active; the lesson was not changed." });
      }
      if (result.kind === "not-found") return reply.code(404).send({ error: "Lesson not found." });
      if (result.kind === "not-scheduled") return reply.code(409).send({ error: "Only scheduled lessons can be changed." });
      if (result.kind === "invalid-interval") return reply.code(400).send({ error: "Lesson end must be after its start." });
      if (result.kind === "invalid-time-zone") return reply.code(400).send({ error: "A valid IANA time zone is required." });
      return result.lesson;
    },
  );
}
