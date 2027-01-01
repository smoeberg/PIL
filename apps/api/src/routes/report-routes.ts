import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";

type ReportQuery = { from?: string; to?: string };

function parseDate(value: string | undefined, field: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid ${field} date.`);
  return date;
}

function csvCell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export function registerReportRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const buildReport = async (teacherId: string, query: ReportQuery) => {
    const from = parseDate(query.from, "from");
    const to = parseDate(query.to, "to");
    if (from && to && from > to) throw new Error("from must be before to.");

    const relationships = await prisma.teachingRelationship.findMany({
      where: { teacherId, status: "ACTIVE" },
    });

    const rows = await Promise.all(relationships.map(async (relationship) => {
      const historyGrant = await prisma.accessGrant.findUnique({
        where: { studentId_teacherId: { studentId: relationship.studentId, teacherId } },
        select: { status: true },
      });
      const canViewHistory = historyGrant?.status === "GRANTED";
      const [student, profile, assignments, sessions, feedback] = await Promise.all([
        prisma.user.findUnique({
          where: { id: relationship.studentId },
          select: { id: true, displayName: true, email: true },
        }),
        prisma.studentLevelProfile.findUnique({
          where: { studentId: relationship.studentId },
          include: {
            currentLevel: { select: { number: true, title: true } },
            targetLevel: { select: { number: true, title: true } },
          },
        }),
        prisma.assignment.findMany({
          where: { relationshipId: relationship.id },
        }),
        prisma.practiceSession.findMany({
          where: {
            studentId: relationship.studentId,
            ...(canViewHistory ? {} : { assignment: { relationshipId: relationship.id } }),
          },
        }),
        prisma.feedback.findMany({
          where: {
            studentId: relationship.studentId,
            ...(canViewHistory ? {} : { assignment: { relationshipId: relationship.id } }),
            status: { in: ["SHARED", "ACKNOWLEDGED"] },
          },
        }),
      ]);

      if (!student) return null;

      const filteredSessions = sessions.filter((session) =>
        (!from || session.startedAt >= from) && (!to || session.startedAt <= to),
      );
      const filteredFeedback = feedback.filter((item) =>
        (!from || item.createdAt >= from) && (!to || item.createdAt <= to),
      );
      const filteredAssignments = assignments.filter((item) =>
        (!from || item.createdAt >= from) && (!to || item.createdAt <= to),
      );

      return {
        student,
        currentLevel: profile?.currentLevel ?? null,
        targetLevel: profile?.targetLevel ?? null,
        assignmentCount: filteredAssignments.length,
        practiceSessionCount: filteredSessions.length,
        completedPracticeSessionCount: filteredSessions.filter((session) => session.endedAt !== null).length,
        feedbackCount: filteredFeedback.length,
        lastPracticeAt: filteredSessions.length
          ? filteredSessions.reduce((latest, session) => session.startedAt > latest ? session.startedAt : latest, filteredSessions[0].startedAt)
          : null,
      };
    }));

    return rows.filter((row): row is NonNullable<typeof row> => row !== null);
  };

  const schema = {
    querystring: {
      type: "object",
      additionalProperties: false,
      properties: {
        from: { type: "string", format: "date-time" },
        to: { type: "string", format: "date-time" },
      },
    },
  } as const;

  app.get<{ Querystring: ReportQuery }>("/teacher/reports/progress", {
    preHandler: [app.authenticate],
    schema,
  }, async (request, reply) => {
    const user = await prisma.user.findUnique({ where: { id: request.user.sub }, select: { role: true } });
    if (user?.role !== "TEACHER") return reply.code(403).send({ error: "Kun aktive lærere kan hente elevrapporter." });
    try {
      return {
        generatedAt: new Date().toISOString(),
        rows: await buildReport(request.user.sub, request.query),
      };
    } catch (error) {
      if (error instanceof Error && (error.message.includes("date") || error.message.includes("before"))) {
        return reply.code(400).send({ error: error.message });
      }
      throw error;
    }
  });

  app.get<{ Querystring: ReportQuery }>("/teacher/reports/progress.csv", {
    preHandler: [app.authenticate],
    schema,
  }, async (request, reply) => {
    const user = await prisma.user.findUnique({ where: { id: request.user.sub }, select: { role: true } });
    if (user?.role !== "TEACHER") return reply.code(403).send({ error: "Kun aktive lærere kan eksportere elevrapporter." });
    try {
      const rows = await buildReport(request.user.sub, request.query);
      const header = [
        "elev",
        "e-mail",
        "aktuelt_niveau",
        "maal_niveau",
        "lektier",
        "oevesessioner",
        "afsluttede_sessioner",
        "delt_feedback",
        "seneste_oevesession",
      ];
      const lines = rows.map((row) => [
        csvCell(row.student.displayName),
        csvCell(row.student.email),
        csvCell(row.currentLevel ? `${row.currentLevel.number} – ${row.currentLevel.title}` : null),
        csvCell(row.targetLevel ? `${row.targetLevel.number} – ${row.targetLevel.title}` : null),
        row.assignmentCount,
        row.practiceSessionCount,
        row.completedPracticeSessionCount,
        row.feedbackCount,
        csvCell(row.lastPracticeAt ? row.lastPracticeAt.toISOString() : null),
      ].join(","));
      reply.header("content-type", "text/csv; charset=utf-8");
      reply.header("content-disposition", 'attachment; filename="pil-elevrapport.csv"');
      return [header.join(","), ...lines].join("\n") + "\n";
    } catch (error) {
      if (error instanceof Error && (error.message.includes("date") || error.message.includes("before"))) {
        return reply.code(400).send({ error: error.message });
      }
      throw error;
    }
  });
}
