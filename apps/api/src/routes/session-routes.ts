import type { FastifyInstance } from "fastify";
import { Prisma, type PrismaClient } from "@pil/database";
import { idParams, uuid, parseListPageParams, cursorPageWhere, encodeListCursor } from "./shared.js";

type CreateSessionBody = {
  assignmentId: string;
};

type UpdateSessionBody = {
  endedAt?: string;
  reflection?: string;
  reflectionShared?: boolean;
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
      reflectionShared: { type: "boolean" },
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

      const result = await prisma.$transaction(async (tx) => {
        // Serialize session creation with relationship termination.
        const locked = await tx.$queryRaw<Array<{ id: string; studentId: string; status: string }>>`SELECT "id", "studentId", "status" FROM "TeachingRelationship" WHERE "id" = ${assignment.relationshipId}::uuid FOR UPDATE`;
        const relationship = locked[0];
        if (!relationship || relationship.studentId !== request.user.sub) return { kind: "forbidden" as const };
        if (relationship.status !== "ACTIVE") return { kind: "inactive" as const };
        const openSession = await tx.practiceSession.findFirst({
          where: { assignmentId: body.assignmentId, studentId: request.user.sub, endedAt: null },
          select: { id: true },
        });
        if (openSession) return { kind: "open-session" as const };
        const session = await tx.practiceSession.create({
          data: { assignmentId: body.assignmentId, studentId: request.user.sub },
        });
        return { kind: "created" as const, session };
      });
      if (result.kind === "forbidden") return reply.code(403).send({ error: "Only the assigned student can start a practice session." });
      if (result.kind === "inactive") return reply.code(409).send({ error: "Teaching relationship is not active." });
      if (result.kind === "open-session") {
        return reply.code(409).send({ error: "An open practice session already exists for this assignment. Finish it before starting a new one." });
      }
      return reply.code(201).send(result.session);
    },
  );

  app.get(
    "/practice-sessions",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const page = parseListPageParams(request.query, reply);
      if (!page) return;
      // Godkendte historikadgange udvider den aktive undervisers liste med
      // elevens tidligere øvesessioner (ADR 0007).
      const granted = await prisma.accessGrant.findMany({
        where: { teacherId: request.user.sub, status: "GRANTED" },
        select: { studentId: true },
      });
      const grantedIds = granted.map((row: { studentId: string }) => row.studentId);
      const activeRelationships = await prisma.teachingRelationship.findMany({
        where: {
          status: "ACTIVE",
          OR: [{ teacherId: request.user.sub }, { studentId: request.user.sub }],
        },
      });
      const teacherRelationshipIds = activeRelationships
        .filter((item: { id: string; teacherId: string; studentId: string }) => item.teacherId === request.user.sub)
        .map((item: { id: string }) => item.id);
      const baseWhere: Prisma.PracticeSessionWhereInput = {
        OR: [
          // Elevens egen øvehistorik følger eleven på tværs af afsluttede relationer (ADR 0007).
          { studentId: request.user.sub },
          { assignment: { relationship: { teacherId: request.user.sub, status: "ACTIVE" } } },
          ...(grantedIds.length ? [{ studentId: { in: grantedIds } }] : []),
          ...(teacherRelationshipIds.length ? [{ reflectionSharedWithRelationshipId: { in: teacherRelationshipIds } }] : []),
        ],
      };
      const rows = await prisma.practiceSession.findMany({
        where: page.cursor
          ? { AND: [baseWhere, cursorPageWhere(page.cursor, "startedAt") as Prisma.PracticeSessionWhereInput] }
          : baseWhere,
        include: {
          progress: true,
          assignment: { include: { steps: { orderBy: { position: "asc" } }, relationship: true } },
        },
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        take: page.limit + 1,
      });
      const hasMore = rows.length > page.limit;
      const sessions = hasMore ? rows.slice(0, page.limit) : rows;
      if (hasMore && sessions.length > 0) {
        const last = sessions[sessions.length - 1];
        reply.header("x-next-cursor", encodeListCursor(last.id, last.startedAt));
      }

      // En refleksion deles med én konkret aktiv relation – aldrig automatisk via
      // en aktiv lærerrelation eller et historiktilskud.
      return sessions.map((session) => {
        const isStudent = session.studentId === request.user.sub;
        const activeRelationship = isStudent
          ? activeRelationships.find((item: { id: string; teacherId: string; studentId: string }) => item.studentId === session.studentId)
          : activeRelationships.find((item: { id: string; teacherId: string; studentId: string }) =>
              item.teacherId === request.user.sub && item.studentId === session.studentId);
        const sharedWithCurrentRelationship = Boolean(
          activeRelationship && session.reflectionSharedWithRelationshipId === activeRelationship.id,
        );
        const currentTeacherAssignment = !isStudent &&
          session.assignment.relationship.teacherId === request.user.sub &&
          session.assignment.relationship.status === "ACTIVE";
        const hasHistoryGrant = grantedIds.includes(session.studentId);
        const sharedHistoricalOnly = !isStudent && sharedWithCurrentRelationship &&
          !currentTeacherAssignment && !hasHistoryGrant;
        const { reflectionSharedWithRelationshipId: _shareTarget, ...sessionWithoutShareTarget } = session;
        const { relationship: _assignmentRelationship, ...safeAssignment } = sessionWithoutShareTarget.assignment;
        return {
          ...sessionWithoutShareTarget,
          assignment: { ...safeAssignment, steps: sharedHistoricalOnly ? [] : safeAssignment.steps },
          progress: sharedHistoricalOnly ? [] : session.progress,
          reflection: isStudent || sharedWithCurrentRelationship ? session.reflection : null,
          reflectionShared: sharedWithCurrentRelationship,
        };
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
      let endedAt: Date | undefined;
      if (body.endedAt !== undefined) {
        if (existing.endedAt !== null) {
          return reply.code(409).send({ error: "Practice session is already ended." });
        }
        const parsed = new Date(body.endedAt);
        if (parsed.getTime() <= existing.startedAt.getTime()) {
          return reply.code(400).send({ error: "endedAt must be after the session's startedAt." });
        }
        const now = Date.now();
        if (parsed.getTime() > now + 60_000) {
          return reply.code(400).send({ error: "endedAt must not be in the future." });
        }
        endedAt = new Date(Math.min(parsed.getTime(), now));
      }
      if (body.endedAt !== undefined || body.reflection !== undefined) {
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
      }

      let shareTargetId: string | null | undefined;
      if (body.reflectionShared === true) {
        const reflection = body.reflection ?? existing.reflection;
        if (!reflection?.trim()) {
          return reply.code(409).send({ error: "Save a reflection before sharing it." });
        }
        const sessionAssignment = await prisma.assignment.findUnique({
          where: { id: existing.assignmentId },
          include: { relationship: true },
        });
        if (!sessionAssignment || sessionAssignment.relationship.studentId !== existing.studentId) {
          return reply.code(409).send({ error: "The session's teaching relationship is unavailable." });
        }
        if (sessionAssignment.relationship.status === "ACTIVE") {
          shareTargetId = sessionAssignment.relationshipId;
        } else {
          // A student may explicitly share a historical reflection with a new teacher.
          // Only allow this fallback when there is exactly one active relationship;
          // multiple active teachers require an explicit target rather than findFirst.
          const activeRelationships = await prisma.teachingRelationship.findMany({
            where: { studentId: existing.studentId, status: "ACTIVE" },
            select: { id: true },
          });
          if (activeRelationships.length !== 1) {
            return reply.code(409).send({
              error: activeRelationships.length === 0
                ? "An active teaching relationship is required to share a reflection."
                : "Choose a specific teacher before sharing this historical reflection.",
            });
          }
          shareTargetId = activeRelationships[0].id;
        }
      } else if (body.reflectionShared === false) {
        shareTargetId = null;
      }

      const updateResult = await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`SELECT "id", "status" FROM "TeachingRelationship" WHERE "id" = (SELECT "relationshipId" FROM "Assignment" WHERE "id" = ${existing.assignmentId}::uuid) FOR UPDATE`;
        const originalRelationship = locked[0];
        if (!originalRelationship) return { kind: "missing-relationship" as const };
        if ((body.endedAt !== undefined || body.reflection !== undefined) && originalRelationship.status !== "ACTIVE") {
          return { kind: "inactive" as const };
        }
        if (shareTargetId) {
          const target = await tx.$queryRaw<Array<{ id: string; studentId: string; status: string }>>`SELECT "id", "studentId", "status" FROM "TeachingRelationship" WHERE "id" = ${shareTargetId}::uuid FOR UPDATE`;
          if (!target[0] || target[0].studentId !== existing.studentId || target[0].status !== "ACTIVE") {
            return { kind: "share-target-inactive" as const };
          }
        }
        const updated = await tx.practiceSession.update({
          where: { id: request.params.id },
          data: {
            endedAt,
            reflection: body.reflection,
            ...(shareTargetId !== undefined ? { reflectionSharedWithRelationshipId: shareTargetId } : {}),
          },
        });
        return { kind: "updated" as const, updated };
      });
      if (updateResult.kind === "inactive") return reply.code(409).send({ error: "Teaching relationship is not active." });
      if (updateResult.kind === "missing-relationship") return reply.code(404).send({ error: "Assignment not found." });
      if (updateResult.kind === "share-target-inactive") return reply.code(409).send({ error: "The session's teaching relationship is unavailable." });
      const updated = updateResult.updated;
      const { reflectionSharedWithRelationshipId: _shareTarget, ...safeUpdated } = updated;
      return safeUpdated;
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

      const result = await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`SELECT "id", "status" FROM "TeachingRelationship" WHERE "id" = (SELECT "relationshipId" FROM "Assignment" WHERE "id" = ${session.assignmentId}::uuid) FOR UPDATE`;
        if (!locked[0]) return { kind: "missing-relationship" as const };
        if (locked[0].status !== "ACTIVE") return { kind: "inactive" as const };
        const step = await tx.practiceStep.findUnique({ where: { id: body.stepId } });
        if (!step || step.assignmentId !== session.assignmentId) return { kind: "invalid-step" as const };
        const progress = await tx.stepProgress.upsert({
          where: { sessionId_stepId: { sessionId: session.id, stepId: body.stepId } },
          update: { completed },
          create: { sessionId: session.id, stepId: body.stepId, completed },
        });
        return { kind: "updated" as const, progress };
      });
      if (result.kind === "missing-relationship") return reply.code(404).send({ error: "Assignment not found." });
      if (result.kind === "inactive") return reply.code(409).send({ error: "Teaching relationship is not active." });
      if (result.kind === "invalid-step") return reply.code(400).send({ error: "Step does not belong to this session's assignment." });
      return result.progress;
    },
  );
}
