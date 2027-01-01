import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import { AnchorValidationError, parseMusicalAnchor, parseOptionalMusicalAnchor } from "../musical-anchor.js";
import type { NormalizedMeasure } from "../musicxml.js";
import { Prisma } from "@pil/database";
import { idParams, uuid } from "./shared.js";

type CreateAssignmentBody = {
  relationshipId: string;
  pieceVersionId: string;
  levelGoalId?: string;
  title: string;
  instructions?: string;
  dueAt?: string;
  lessonId?: string;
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

type CreateFeedbackBody = {
  content: string;
  status?: "DRAFT" | "SHARED";
  interpretationId?: string;
  audioAssetId?: string;
  positionSec?: number | null;
  anchor?: unknown;
};

const createAssignmentSchema = {
  body: {
    type: "object",
    required: ["relationshipId", "pieceVersionId", "title"],
    additionalProperties: false,
    properties: {
      relationshipId: uuid,
      pieceVersionId: uuid,
      levelGoalId: uuid,
      title: { type: "string", minLength: 1, maxLength: 200 },
      instructions: { type: "string", maxLength: 2000 },
      dueAt: { type: "string", format: "date-time" },
      lessonId: uuid,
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

const createFeedbackSchema = {
  body: {
    type: "object",
    required: ["content"],
    additionalProperties: false,
    properties: {
      content: { type: "string", minLength: 1, maxLength: 4000 },
      status: { enum: ["DRAFT", "SHARED"] },
      interpretationId: uuid,
      audioAssetId: uuid,
      positionSec: { type: ["integer", "null"], minimum: 0, maximum: 86400 },
      anchor: { type: ["object", "null"] },
    },
  },
} as const;

const updateAssignmentSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    minProperties: 1,
    properties: {
      title: { type: "string", minLength: 1, maxLength: 200 },
      instructions: { type: ["string", "null"], maxLength: 2000 },
      dueAt: { type: ["string", "null"], format: "date-time" },
      levelGoalId: { type: ["string", "null"], format: "uuid" },
      lessonId: { type: ["string", "null"], format: "uuid" },
    },
  },
} as const;

const updateFeedbackSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    minProperties: 1,
    properties: {
      content: { type: "string", minLength: 1, maxLength: 4000 },
      status: { enum: ["DRAFT", "SHARED"] },
      positionSec: { type: ["integer", "null"], minimum: 0, maximum: 86400 },
    },
  },
} as const;

export function registerAssignmentRoutes(
  app: FastifyInstance,
  deps: { prisma: PrismaClient; scoreLayerRetentionDays: number | null },
) {
  const { prisma, scoreLayerRetentionDays } = deps;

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

      if (body.lessonId) {
        const lesson = await prisma.scheduledLesson.findUnique({
          where: { id: body.lessonId },
          select: { id: true, relationshipId: true, status: true },
        });
        if (!lesson) return reply.code(404).send({ error: "Lesson not found." });
        if (lesson.relationshipId !== relationship.id) {
          return reply.code(400).send({ error: "Homework must belong to a lesson in the same teaching relationship." });
        }
        if (lesson.status !== "SCHEDULED") {
          return reply.code(409).send({ error: "Homework can only be linked to a scheduled lesson." });
        }
      }

      const pieceVersion = await prisma.pieceVersion.findUnique({
        where: { id: body.pieceVersionId },
      });
      if (!pieceVersion) {
        return reply.code(404).send({ error: "Piece version not found." });
      }

      const musicStructure = await prisma.musicStructure.findUnique({
        where: { pieceVersionId: body.pieceVersionId },
      });
      try {
        const anchorStructure = musicStructure
          ? { measures: musicStructure.measures as unknown as NormalizedMeasure[] }
          : null;
        for (const passage of body.passages ?? []) {
          parseMusicalAnchor(passage.anchor, anchorStructure!, body.pieceVersionId);
        }
        for (const step of body.steps ?? []) {
          parseOptionalMusicalAnchor(step.anchor, anchorStructure, body.pieceVersionId);
        }
      } catch (error) {
        if (error instanceof AnchorValidationError) {
          return reply.code(400).send({ error: error.message });
        }
        throw error;
      }

      if (body.levelGoalId) {
        const goal = await prisma.levelGoal.findUnique({
          where: { id: body.levelGoalId },
          include: { area: { select: { levelId: true } } },
        });
        if (!goal) {
          return reply.code(404).send({ error: "Level goal not found." });
        }
        const profile = await prisma.studentLevelProfile.findUnique({
          where: { studentId: relationship.studentId },
        });
        if (!profile) {
          return reply.code(409).send({ error: "The student has no progression profile yet." });
        }
        if (goal.area.levelId !== profile.currentLevelId && goal.area.levelId !== profile.targetLevelId) {
          return reply.code(409).send({ error: "Level goal is not within the student's current or target level." });
        }
      }

      const assignmentResult = await prisma.$transaction(async (tx) => {
        // Serialize assignment creation with relationship termination. The
        // initial read above is only a fast failure; authorization is decided
        // again while holding the relationship row lock.
        const lockedRelationship = await tx.$queryRaw<Array<{ id: string; teacherId: string; studentId: string; status: string }>>`SELECT "id", "teacherId", "studentId", "status" FROM "TeachingRelationship" WHERE "id" = ${body.relationshipId}::uuid FOR UPDATE`;
        const currentRelationship = lockedRelationship[0];
        if (!currentRelationship) return { kind: "relationship-not-found" as const };
        if (currentRelationship.teacherId !== request.user.sub) return { kind: "relationship-forbidden" as const };
        if (currentRelationship.status !== "ACTIVE") return { kind: "relationship-inactive" as const };

        // This row lock is shared with score uploads: whichever operation wins
        // defines whether the base version is still editable.
        const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "PieceVersion" WHERE "id" = ${body.pieceVersionId}::uuid FOR UPDATE`;
        if (!locked.length) return { kind: "piece-version-not-found" as const };

        // Revalidate anchors against the structure protected by this lock. The
        // earlier validation is only a fast failure; it cannot guard a race.
        const lockedStructure = await tx.musicStructure.findUnique({
          where: { pieceVersionId: body.pieceVersionId },
        });
        try {
          const anchorStructure = lockedStructure
            ? { measures: lockedStructure.measures as unknown as NormalizedMeasure[] }
            : null;
          for (const passage of body.passages ?? []) {
            parseMusicalAnchor(passage.anchor, anchorStructure!, body.pieceVersionId);
          }
          for (const step of body.steps ?? []) {
            parseOptionalMusicalAnchor(step.anchor, anchorStructure, body.pieceVersionId);
          }
        } catch (error) {
          if (error instanceof AnchorValidationError) return { kind: "invalid-anchor" as const, message: error.message };
          throw error;
        }

        const assignment = await tx.assignment.create({
          data: {
            scoreLayers: {
              create: (["TEACHER", "STUDENT"] as const).map((kind) => ({
                kind,
                basePieceVersionId: body.pieceVersionId,
                currentRevision: 1,
                createdById: request.user.sub,
                // Kun elevlaget får retention (ADR 0007); lærerlaget bevares.
                retentionUntil:
                  kind === "STUDENT" && scoreLayerRetentionDays
                    ? new Date(Date.now() + scoreLayerRetentionDays * 24 * 60 * 60 * 1000)
                    : undefined,
                revisions: {
                  create: {
                    revision: 1,
                    content: { schema: "pil.score-layer-content", version: 1, entries: [] },
                    createdById: request.user.sub,
                  },
                },
              })),
            },
            relationshipId: body.relationshipId,
            pieceVersionId: body.pieceVersionId,
            levelGoalId: body.levelGoalId,
            createdById: request.user.sub,
            title: body.title,
            instructions: body.instructions,
            dueAt: body.dueAt ? new Date(body.dueAt) : undefined,
            lessonId: body.lessonId,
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
            levelGoal: { include: { area: { select: { id: true, code: true, title: true } } } },
          },
        });
        await tx.notification.create({
          data: {
            userId: currentRelationship.studentId ?? relationship.studentId,
            type: "ASSIGNMENT_CREATED",
            title: "Ny øveopgave fra din underviser",
            body: "Din underviser har oprettet en ny øveopgave. Åbn dine lektier for at se den.",
            href: "/student#mine-lektier",
          },
        });
        return { kind: "created" as const, assignment };
      });
      if (assignmentResult.kind === "relationship-not-found") {
        return reply.code(404).send({ error: "Teaching relationship not found." });
      }
      if (assignmentResult.kind === "relationship-forbidden") {
        return reply.code(403).send({ error: "Only the assigned teacher can create assignments." });
      }
      if (assignmentResult.kind === "relationship-inactive") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      if (assignmentResult.kind === "piece-version-not-found") {
        return reply.code(404).send({ error: "Piece version not found." });
      }
      if (assignmentResult.kind === "invalid-anchor") {
        return reply.code(400).send({ error: assignmentResult.message });
      }
      const assignment = assignmentResult.assignment;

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
      // Godkendte historikadgange udvider den aktive undervisers liste med
      // elevens tidligere lektier (ADR 0007).
      const granted = await prisma.accessGrant.findMany({
        where: { teacherId: request.user.sub, status: "GRANTED" },
        select: { studentId: true },
      });
      const grantedIds = granted.map((row: { studentId: string }) => row.studentId);
      return prisma.assignment.findMany({
        where: {
          OR: [
            { relationship: { teacherId: request.user.sub, status: "ACTIVE" } },
            // Elevens lektiehistorik følger eleven på tværs af afsluttede relationer (ADR 0007).
            { relationship: { studentId: request.user.sub } },
            ...(grantedIds.length ? [{ relationship: { studentId: { in: grantedIds } } }] : []),
          ],
        },
        include: {
          relationship: { select: { id: true } },
          pieceVersion: { include: { piece: true } },
          levelGoal: { include: { area: { select: { id: true, code: true, title: true } } } },
          passages: true,
          steps: { orderBy: { position: "asc" } },
        },
        orderBy: { createdAt: "desc" },
      });
    },
  );

  app.get<{ Params: { id: string } }>(
    "/assignments/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const assignment = await prisma.assignment.findUnique({
        where: { id: request.params.id },
        include: {
          relationship: true,
          pieceVersion: { include: { piece: true } },
          levelGoal: { include: { area: { select: { id: true, code: true, title: true } } } },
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
        // En underviser med elevgodkendt historikadgang kan læse lektien (ADR 0007).
        const grant = await prisma.accessGrant.findFirst({
          where: { studentId: assignment.relationship.studentId, teacherId: request.user.sub, status: "GRANTED" },
        });
        if (!grant) {
          return reply.code(403).send({ error: "You are not part of this assignment." });
        }
        return assignment;
      }
      // En afsluttet relation lukker lærerens adgang; eleven beholder sin historik,
      // og en tidligere underviser ser lektien igen kun efter en ny godkendelse (ADR 0007).
      if (assignment.relationship.status !== "ACTIVE" && assignment.relationship.studentId !== request.user.sub) {
        const grant = await prisma.accessGrant.findFirst({
          where: { studentId: assignment.relationship.studentId, teacherId: request.user.sub, status: "GRANTED" },
        });
        if (!grant) {
          return reply.code(404).send({ error: "Assignment not found." });
        }
      }
      return assignment;
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/assignments/:id",
    { preHandler: [app.authenticate], schema: { ...updateAssignmentSchema, params: idParams } },
    async (request, reply) => {
      const body = request.body as { title?: string; instructions?: string | null; dueAt?: string | null; levelGoalId?: string | null; lessonId?: string | null };
      const assignment = await prisma.assignment.findUnique({
        where: { id: request.params.id },
        include: { relationship: true },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (assignment.createdById !== request.user.sub) {
        return reply.code(403).send({ error: "Only the teacher who created the assignment can edit it." });
      }
      if (assignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      if (body.lessonId) {
        const lesson = await prisma.scheduledLesson.findUnique({
          where: { id: body.lessonId },
          select: { id: true, relationshipId: true, status: true },
        });
        if (!lesson) return reply.code(404).send({ error: "Lesson not found." });
        if (lesson.relationshipId !== assignment.relationshipId) {
          return reply.code(400).send({ error: "Homework must belong to a lesson in the same teaching relationship." });
        }
        if (lesson.status !== "SCHEDULED") {
          return reply.code(409).send({ error: "Homework can only be linked to a scheduled lesson." });
        }
      }
      if (body.levelGoalId) {
        const goal = await prisma.levelGoal.findUnique({
          where: { id: body.levelGoalId },
          include: { area: { select: { levelId: true } } },
        });
        if (!goal) {
          return reply.code(404).send({ error: "Level goal not found." });
        }
        const profile = await prisma.studentLevelProfile.findUnique({
          where: { studentId: assignment.relationship.studentId },
        });
        if (!profile) {
          return reply.code(409).send({ error: "The student has no progression profile yet." });
        }
        if (goal.area.levelId !== profile.currentLevelId && goal.area.levelId !== profile.targetLevelId) {
          return reply.code(409).send({ error: "Level goal is not within the student's current or target level." });
        }
      }
      const result = await prisma.$transaction(async (tx) => {
        // Serialize edits with relationship termination; the earlier read is only a fast failure.
        const locked = await tx.$queryRaw<Array<{ id: string; teacherId: string; studentId: string; status: string }>>`SELECT "id", "teacherId", "studentId", "status" FROM "TeachingRelationship" WHERE "id" = ${assignment.relationshipId}::uuid FOR UPDATE`;
        const relationship = locked[0];
        if (!relationship || relationship.status !== "ACTIVE") return { kind: "relationship-inactive" as const };
        if (relationship.teacherId !== request.user.sub || relationship.studentId !== assignment.relationship.studentId) {
          return { kind: "relationship-forbidden" as const };
        }
        const updated = await tx.assignment.update({
          where: { id: assignment.id },
          data: {
            title: body.title,
            instructions: body.instructions,
            dueAt: body.dueAt === undefined ? undefined : body.dueAt === null ? null : new Date(body.dueAt),
            levelGoalId: body.levelGoalId,
            lessonId: body.lessonId,
          },
          include: {
            relationship: true,
            pieceVersion: { include: { piece: true } },
            levelGoal: { include: { area: { select: { id: true, code: true, title: true } } } },
            passages: true,
            steps: { orderBy: { position: "asc" } },
          },
        });
        await tx.auditEvent.create({
          data: { actorId: request.user.sub, action: "assignment.updated", resource: "Assignment", resourceId: assignment.id },
        });
        return { kind: "updated" as const, assignment: updated };
      });
      if (result.kind === "relationship-inactive") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      if (result.kind === "relationship-forbidden") {
        return reply.code(403).send({ error: "Only the assigned teacher can edit this assignment." });
      }
      return result.assignment;
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/assignments/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const assignment = await prisma.assignment.findUnique({
        where: { id: request.params.id },
        include: { relationship: true },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (assignment.createdById !== request.user.sub) {
        return reply.code(403).send({ error: "Only the teacher who created the assignment can delete it." });
      }
      if (assignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      const result = await prisma.$transaction(async (tx) => {
        // Serialize deletion with relationship termination and keep the audit event atomic.
        const locked = await tx.$queryRaw<Array<{ id: string; teacherId: string; studentId: string; status: string }>>`SELECT "id", "teacherId", "studentId", "status" FROM "TeachingRelationship" WHERE "id" = ${assignment.relationshipId}::uuid FOR UPDATE`;
        const relationship = locked[0];
        if (!relationship || relationship.status !== "ACTIVE") return { kind: "relationship-inactive" as const };
        if (relationship.teacherId !== request.user.sub || relationship.studentId !== assignment.relationship.studentId) {
          return { kind: "relationship-forbidden" as const };
        }
        // Lock the assignment row before checking sessions. A concurrent session
        // insert must acquire a foreign-key key-share lock and cannot slip past this check.
        const lockedAssignment = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Assignment" WHERE "id" = ${assignment.id}::uuid FOR UPDATE`;
        if (!lockedAssignment.length) return { kind: "not-found" as const };
        const sessionCount = await tx.practiceSession.count({ where: { assignmentId: assignment.id } });
        if (sessionCount > 0) return { kind: "has-sessions" as const };
        await tx.assignment.delete({ where: { id: assignment.id } });
        await tx.auditEvent.create({
          data: { actorId: request.user.sub, action: "assignment.deleted", resource: "Assignment", resourceId: assignment.id },
        });
        return { kind: "deleted" as const };
      });
      if (result.kind === "relationship-inactive") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      if (result.kind === "relationship-forbidden") {
        return reply.code(403).send({ error: "Only the assigned teacher can delete this assignment." });
      }
      if (result.kind === "has-sessions") {
        return reply.code(409).send({ error: "Assignment has practice sessions and cannot be deleted." });
      }
      if (result.kind === "not-found") {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      reply.code(204);
      return null;
    },
  );

  app.post<{ Params: { id: string } }>(
    "/assignments/:id/feedback",
    { preHandler: [app.authenticate], schema: { ...createFeedbackSchema, params: idParams } },
    async (request, reply) => {
      const body = request.body as CreateFeedbackBody;
      const assignment = await prisma.assignment.findUnique({
        where: { id: request.params.id },
        include: { relationship: true },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (assignment.relationship.teacherId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the assignment's teacher can give feedback." });
      }
      if (assignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      let source: "TEACHER" | "AI_SUGGESTION" = "TEACHER";
      if (body.interpretationId) {
        const interpretation = await prisma.aIInterpretation.findUnique({
          where: { id: body.interpretationId },
          include: { job: { include: { audioAsset: { select: { assignmentId: true } } } } },
        });
        if (!interpretation || interpretation.job.audioAsset?.assignmentId !== assignment.id) {
          return reply.code(400).send({ error: "AI interpretation does not belong to this assignment." });
        }
        if (interpretation.status !== "ACCEPTED" && interpretation.status !== "ADJUSTED") {
          return reply.code(409).send({ error: "AI feedback requires an accepted or adjusted teacher decision." });
        }
        source = "AI_SUGGESTION";
      }
      if (body.audioAssetId !== undefined) {
        const asset = await prisma.audioAsset.findUnique({ where: { id: body.audioAssetId } });
        if (!asset) {
          return reply.code(404).send({ error: "Audio asset not found." });
        }
        if (asset.assignmentId !== assignment.id) {
          return reply.code(400).send({ error: "Optagelsen hører til en anden lektie." });
        }
        if (asset.sharingScope === "PRIVATE" && asset.uploaderId !== request.user.sub) {
          return reply.code(403).send({ error: "Optagelsen er privat og kan ikke bruges i feedback." });
        }
        if (body.positionSec != null && asset.durationSec != null && body.positionSec > asset.durationSec) {
          return reply.code(400).send({ error: "Stedet i optagelsen ligger uden for optagelsens længde." });
        }
      }
      let anchor: Prisma.InputJsonValue | null = null;
      if (body.anchor !== undefined && body.anchor !== null) {
        if (!assignment.pieceVersionId) {
          return reply.code(400).send({ error: "Lektien har ingen nodeversion, så anker kan ikke bruges." });
        }
        const structure = await prisma.musicStructure.findUnique({
          where: { pieceVersionId: assignment.pieceVersionId },
        });
        try {
          anchor = parseOptionalMusicalAnchor(
            body.anchor,
            structure ? { measures: structure.measures as unknown as NormalizedMeasure[] } : null,
            assignment.pieceVersionId,
          );
        } catch (error) {
          if (error instanceof AnchorValidationError) {
            return reply.code(400).send({ error: error.message });
          }
          throw error;
        }
        anchor = anchor as Prisma.InputJsonValue;
      }
      const result = await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<Array<{ id: string; teacherId: string; studentId: string; status: string }>>`SELECT "id", "teacherId", "studentId", "status" FROM "TeachingRelationship" WHERE "id" = ${assignment.relationshipId}::uuid FOR UPDATE`;
        const relationship = locked[0];
        if (
          !relationship ||
          relationship.teacherId !== request.user.sub ||
          relationship.studentId !== assignment.relationship.studentId ||
          relationship.status !== "ACTIVE"
        ) {
          return null;
        }
        const feedback = await tx.feedback.create({
          data: {
            studentId: relationship.studentId,
            assignmentId: assignment.id,
            createdById: request.user.sub,
            content: body.content,
            status: body.status,
            source,
            interpretationId: body.interpretationId,
            audioAssetId: body.audioAssetId,
            positionSec: body.positionSec ?? null,
            anchor: anchor ?? Prisma.JsonNull,
          },
          include: { audioAsset: { select: { id: true, format: true, durationSec: true } } },
        });
        await tx.auditEvent.create({
          data: { actorId: request.user.sub, action: "teacher_feedback.created", resource: "Feedback", resourceId: feedback.id },
        });
        if (feedback.status === "SHARED") {
          await tx.notification.create({
            data: {
              userId: relationship.studentId,
              type: "TEACHER_FEEDBACK_SHARED",
              title: "Ny feedback fra din underviser",
              body: "Din underviser har delt feedback på en øveopgave.",
              href: "/student",
            },
          });
        }
        return feedback;
      });
      if (!result) {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      return reply.code(201).send(result);
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/feedback/:id",
    { preHandler: [app.authenticate], schema: { ...updateFeedbackSchema, params: idParams } },
    async (request, reply) => {
      const body = request.body as { content?: string; status?: "DRAFT" | "SHARED"; positionSec?: number | null };
      const feedback = await prisma.feedback.findUnique({
        where: { id: request.params.id },
        include: { assignment: { include: { relationship: true } } },
      });
      if (!feedback) {
        return reply.code(404).send({ error: "Feedback not found." });
      }
      if (feedback.createdById !== request.user.sub) {
        return reply.code(403).send({ error: "Only the feedback's author can edit it." });
      }
      if (feedback.assignment && feedback.assignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      if (body.status === "SHARED" && feedback.source === "AI_SUGGESTION") {
        if (!feedback.interpretationId) {
          return reply.code(409).send({ error: "AI feedback requires an accepted or adjusted teacher decision." });
        }
        const interpretation = await prisma.aIInterpretation.findUnique({
          where: { id: feedback.interpretationId },
          select: { status: true },
        });
        if (interpretation?.status !== "ACCEPTED" && interpretation?.status !== "ADJUSTED") {
          return reply.code(409).send({ error: "AI feedback requires an accepted or adjusted teacher decision." });
        }
      }
      if (body.status && body.status === "DRAFT" && feedback.status !== "DRAFT") {
        return reply.code(409).send({ error: "Shared feedback cannot be moved back to draft." });
      }
      const updated = await prisma.$transaction(async (tx) => {
        if (feedback.assignment) {
          const locked = await tx.$queryRaw<Array<{ id: string; teacherId: string; studentId: string; status: string }>>`SELECT "id", "teacherId", "studentId", "status" FROM "TeachingRelationship" WHERE "id" = ${feedback.assignment.relationshipId}::uuid FOR UPDATE`;
          const relationship = locked[0];
          if (
            !relationship ||
            relationship.teacherId !== request.user.sub ||
            relationship.studentId !== feedback.studentId ||
            relationship.status !== "ACTIVE"
          ) {
            return null;
          }
        }
        const changed = await tx.feedback.updateMany({
          where: {
            id: feedback.id,
            createdById: request.user.sub,
            ...(body.status === "SHARED" ? { status: "DRAFT" } : {}),
          },
          data: {
            content: body.content,
            status: body.status,
            positionSec: body.positionSec === undefined ? undefined : body.positionSec,
          },
        });
        if (changed.count !== 1) return null;
        const current = await tx.feedback.findUnique({
          where: { id: feedback.id },
          include: {
            assignment: { select: { id: true, title: true } },
            createdBy: { select: { id: true, displayName: true } },
            audioAsset: { select: { id: true, format: true, durationSec: true } },
          },
        });
        if (!current) throw new Error("Feedback disappeared during update.");
        await tx.auditEvent.create({
          data: {
            actorId: request.user.sub,
            action: body.status === "SHARED" && feedback.status === "DRAFT" ? "teacher_feedback.published" : "teacher_feedback.updated",
            resource: "Feedback",
            resourceId: feedback.id,
          },
        });
        if (body.status === "SHARED" && feedback.status === "DRAFT") {
          await tx.notification.create({
            data: {
              userId: feedback.studentId,
              type: "TEACHER_FEEDBACK_SHARED",
              title: "Ny feedback fra din underviser",
              body: "Din underviser har delt feedback på en øveopgave.",
              href: "/student",
            },
          });
        }
        return current;
      });
      if (!updated) {
        return reply.code(409).send({ error: "Feedback or teaching relationship changed before the update." });
      }
      return updated;
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/feedback/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const feedback = await prisma.feedback.findUnique({ where: { id: request.params.id } });
      if (!feedback) {
        return reply.code(404).send({ error: "Feedback not found." });
      }
      if (feedback.createdById !== request.user.sub) {
        return reply.code(403).send({ error: "Only the feedback's author can delete it." });
      }
      if (feedback.status !== "DRAFT") {
        return reply.code(409).send({ error: "Only draft feedback can be deleted." });
      }
      await prisma.feedback.delete({ where: { id: feedback.id } });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "teacher_feedback.deleted", resource: "Feedback", resourceId: feedback.id },
      });
      reply.code(204);
      return null;
    },
  );

  app.post(
    "/feedback/:id/acknowledge",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const result = await prisma.feedback.updateMany({
        where: {
          id,
          studentId: request.user.sub,
          status: { in: ["SHARED", "ACKNOWLEDGED"] },
        },
        data: { status: "ACKNOWLEDGED" },
      });
      if (result.count !== 1) return reply.code(404).send({ error: "Feedback not found." });
      return { id, status: "ACKNOWLEDGED" };
    },
  );

  app.get(
    "/feedback",
    { preHandler: [app.authenticate] },
    async (request) => {
      return prisma.feedback.findMany({
        where: {
          OR: [
            { studentId: request.user.sub, status: { in: ["SHARED", "ACKNOWLEDGED"] } },
            { createdById: request.user.sub },
          ],
        },
        include: {
          assignment: { select: { id: true, title: true } },
          createdBy: { select: { id: true, displayName: true } },
          audioAsset: { select: { id: true, format: true, durationSec: true } },
        },
        orderBy: { createdAt: "desc" },
      });
    },
  );
}
