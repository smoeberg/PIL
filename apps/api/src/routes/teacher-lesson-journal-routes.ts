import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";

const paramsSchema = {
  type: "object",
  required: ["studentId"],
  additionalProperties: false,
  properties: { studentId: { type: "string", format: "uuid" } },
} as const;

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
}

const bodySchema = {
  body: {
    type: "object",
    required: ["scheduledLessonId", "summary"],
    additionalProperties: false,
    properties: {

      scheduledLessonId: { type: "string", format: "uuid" },
      summary: { type: "string", minLength: 1, maxLength: 4000 },
      observations: { type: "string", maxLength: 4000 },
      agreements: { type: "string", maxLength: 4000 },
      nextSteps: { type: "string", maxLength: 4000 },
    },
  },
} as const;

export function registerTeacherLessonJournalRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const activeRelationship = async (teacherId: string, studentId: string) => {
    const teacher = await prisma.user.findUnique({
      where: { id: teacherId },
      select: { role: true, status: true },
    });
    if (teacher?.role !== "TEACHER" || teacher.status !== "ACTIVE") return null;
    return prisma.teachingRelationship.findFirst({
      where: { teacherId, studentId, status: "ACTIVE" },
      select: { id: true },
    });
  };

  app.get<{ Params: { studentId: string } }>(
    "/teacher/students/:studentId/journal",
    { preHandler: [app.authenticate], schema: { params: paramsSchema } },
    async (request, reply) => {
      const relationship = await activeRelationship(request.user.sub, request.params.studentId);
      if (!relationship) {
        const teacher = await prisma.user.findUnique({ where: { id: request.user.sub }, select: { role: true } });
        return teacher?.role === "TEACHER"
          ? reply.code(404).send({ error: "Ingen aktiv undervisningsrelation fundet." })
          : reply.code(403).send({ error: "Kun aktive lærere kan se undervisningsjournalen." });
      }
      return prisma.teacherLessonRecord.findMany({
        where: { relationshipId: relationship.id },
        orderBy: [{ lessonDate: "desc" }, { createdAt: "desc" }],
      });
    },
  );

  app.post<{ Params: { studentId: string }; Body: { scheduledLessonId: string; summary: string; observations?: string; agreements?: string; nextSteps?: string } }>(
    "/teacher/students/:studentId/journal",
    { preHandler: [app.authenticate], schema: { params: paramsSchema, ...bodySchema } },
    async (request, reply) => {
      const relationship = await activeRelationship(request.user.sub, request.params.studentId);
      if (!relationship) {
        const teacher = await prisma.user.findUnique({ where: { id: request.user.sub }, select: { role: true } });
        return teacher?.role === "TEACHER"
          ? reply.code(404).send({ error: "Ingen aktiv undervisningsrelation fundet." })
          : reply.code(403).send({ error: "Kun aktive lærere kan skrive i undervisningsjournalen." });
      }
      const summary = request.body.summary.trim();
      if (!summary) return reply.code(400).send({ error: "Opsummeringen må ikke være tom." });
      const lesson = await prisma.scheduledLesson.findUnique({ where: { id: request.body.scheduledLessonId } });
      if (!lesson || lesson.relationshipId !== relationship.id) {
        return reply.code(404).send({ error: "Undervisningstiden findes ikke i denne relation." });
      }
      if (lesson.status !== "COMPLETED") {
        return reply.code(409).send({ error: "Journalen kan kun knyttes til en gennemført undervisningstid." });
      }
      const existing = await prisma.teacherLessonRecord.findFirst({
        where: { scheduledLessonId: lesson.id },
        select: { id: true },
      });
      if (existing) {
        return reply.code(409).send({ error: "Undervisningstiden er allerede journalført." });
      }
      // Derive the journal date from the lesson's stored IANA timezone.
      const dateParts = new Intl.DateTimeFormat("en-US", {
        timeZone: lesson.timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      }).formatToParts(lesson.startsAt);
      const datePart = (type: "year" | "month" | "day") => dateParts.find((part) => part.type === type)?.value;
      const lessonDate = new Date(datePart("year") + "-" + datePart("month") + "-" + datePart("day") + "T12:00:00.000Z");
      try {
        const result = await prisma.$transaction(async (tx) => {
          // Serialize journal creation with relationship termination. The
          // preliminary activeRelationship read above may become stale.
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

          const created = await tx.teacherLessonRecord.create({
            data: {
              relationshipId: relationship.id,
              lessonDate,
              scheduledLessonId: lesson.id,
              summary,
              observations: request.body.observations?.trim() ?? "",
              agreements: request.body.agreements?.trim() ?? "",
              nextSteps: request.body.nextSteps?.trim() ?? "",
            },
          });
          await tx.auditEvent.create({
            data: { actorId: request.user.sub, action: "teacher_lesson_record.created", resource: "TeacherLessonRecord", resourceId: created.id },
          });
          return { kind: "created" as const, entry: created };
        });
        if (result.kind === "relationship-ended") {
          return reply.code(409).send({ error: "The teaching relationship is no longer active; the journal entry was not created." });
        }
        return reply.code(201).send(result.entry);
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          return reply.code(409).send({ error: "Undervisningstiden er allerede journalført." });
        }
        throw error;
      }
    },
  );
}
