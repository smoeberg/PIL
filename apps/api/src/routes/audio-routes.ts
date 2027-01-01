import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import type { SourceStorage } from "../source-storage.js";
import type { NormalizedMeasure } from "../musicxml.js";
import { AnchorValidationError, parseOptionalMusicalAnchor } from "../musical-anchor.js";
import { idParams, uuid, parseListPageParams, cursorPageWhere, encodeListCursor } from "./shared.js";
import { Prisma } from "@pil/database";

type CreateAudioAssetBody = {
  kind: "REFERENCE" | "STUDENT_RECORDING";
  assignmentId?: string;
  pieceVersionId?: string;
  anchor?: unknown;
  format: string;
  durationSec?: number;
  checksum?: string;
  provenance?: string;
  rightsStatus?: "UNKNOWN" | "OWN_WORK" | "LICENSED" | "THIRD_PARTY";
  sharingScope?: "PRIVATE" | "TEACHER" | "ASSIGNMENT";
};

type UpdateAudioAssetSharingBody = {
  sharingScope: "PRIVATE" | "TEACHER" | "ASSIGNMENT";
};

type CreateAnalysisJobBody = {
  engineName?: string;
  engineVersion?: string;
};

type InterpretationDecisionBody = {
  status: "ACCEPTED" | "ADJUSTED" | "REJECTED" | "REQUEST_MORE_EVIDENCE";
  expectedDecisionVersion: number;
  adjustedText?: string;
};

const idAndInterpretationParams = {
  type: "object",
  required: ["id", "interpretationId"],
  additionalProperties: false,
  properties: { id: uuid, interpretationId: uuid },
} as const;

const createAudioAssetSchema = {
  body: {
    type: "object",
    required: ["kind", "format"],
    additionalProperties: false,
    properties: {
      kind: { enum: ["REFERENCE", "STUDENT_RECORDING"] },
      assignmentId: uuid,
      pieceVersionId: uuid,
      anchor: { type: "object" },
      format: { type: "string", minLength: 1, maxLength: 20 },
      durationSec: { type: "integer", minimum: 1, maximum: 7200 },
      checksum: { type: "string", maxLength: 128 },
      provenance: { type: "string", maxLength: 200 },
      rightsStatus: { enum: ["UNKNOWN", "OWN_WORK", "LICENSED", "THIRD_PARTY"] },
      sharingScope: { enum: ["PRIVATE", "TEACHER", "ASSIGNMENT"] },
    },
  },
} as const;

const updateAudioAssetSharingSchema = {
  body: {
    type: "object",
    required: ["sharingScope"],
    additionalProperties: false,
    properties: {
      sharingScope: { enum: ["PRIVATE", "TEACHER", "ASSIGNMENT"] },
    },
  },
} as const;

const createAnalysisJobSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    properties: {
      engineName: { type: "string", maxLength: 100 },
      engineVersion: { type: "string", maxLength: 50 },
    },
  },
} as const;

const interpretationDecisionSchema = {
  body: {
    type: "object",
    required: ["status", "expectedDecisionVersion"],
    additionalProperties: false,
    properties: {
      status: { enum: ["ACCEPTED", "ADJUSTED", "REJECTED", "REQUEST_MORE_EVIDENCE"] },
      expectedDecisionVersion: { type: "integer", minimum: 0 },
      adjustedText: { type: "string", minLength: 1, maxLength: 4000 },
    },
  },
} as const;

function canAccessAnalysisJob(
  asset: {
    uploaderId: string;
    sharingScope: string;
    assignment?: { relationship?: { status: string; teacherId: string; studentId: string } | null } | null;
  } | null | undefined,
  sub: string,
): boolean {
  if (!asset) return false;
  if (asset.uploaderId === sub) return true;
  const link = asset.assignment?.relationship;
  return (
    link?.status === "ACTIVE" &&
    ((asset.sharingScope === "ASSIGNMENT" && (link.teacherId === sub || link.studentId === sub)) ||
      (asset.sharingScope === "TEACHER" && link.teacherId === sub))
  );
}

export function registerAudioRoutes(
  app: FastifyInstance,
  deps: { prisma: PrismaClient; audioStorage: SourceStorage; audioRetentionDays: number },
) {
  const { prisma, audioStorage, audioRetentionDays } = deps;

  app.get(
    "/audio-assets",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const page = parseListPageParams(request.query, reply);
      if (!page) return;
      const baseWhere: Prisma.AudioAssetWhereInput = {
          OR: [
            { uploaderId: request.user.sub },
            {
              sharingScope: "ASSIGNMENT",
              assignment: {
                relationship: {
                  status: "ACTIVE",
                  OR: [{ teacherId: request.user.sub }, { studentId: request.user.sub }],
                },
              },
            },
            {
              sharingScope: "TEACHER",
              assignment: { relationship: { status: "ACTIVE", teacherId: request.user.sub } },
            },
          ],
      };
      const rows = await prisma.audioAsset.findMany({
        where: page.cursor
          ? { AND: [baseWhere, cursorPageWhere(page.cursor, "createdAt") as Prisma.AudioAssetWhereInput] }
          : baseWhere,
        select: {
          id: true,
          kind: true,
          status: true,
          uploaderId: true,
          assignmentId: true,
          pieceVersionId: true,
          anchor: true,
          format: true,
          durationSec: true,
          checksum: true,
          provenance: true,
          rightsStatus: true,
          sharingScope: true,
          retentionUntil: true,
          createdAt: true,
          assignment: { select: { id: true, title: true } },
          pieceVersion: {
            select: { id: true, version: true, piece: { select: { id: true, title: true } } },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: page.limit + 1,
      });
      const hasMore = rows.length > page.limit;
      const items = hasMore ? rows.slice(0, page.limit) : rows;
      if (hasMore && items.length > 0) {
        const last = items[items.length - 1];
        reply.header("x-next-cursor", encodeListCursor(last.id, last.createdAt));
      }
      return items;
    },
  );

  app.post(
    "/audio-assets",
    { preHandler: [app.authenticate], schema: createAudioAssetSchema },
    async (request, reply) => {
      const body = request.body as CreateAudioAssetBody;
      const assignment = body.assignmentId
        ? await prisma.assignment.findUnique({
            where: { id: body.assignmentId },
            include: { relationship: true },
          })
        : null;
      if (body.assignmentId && !assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (assignment) {
        if (assignment.relationship.status !== "ACTIVE") {
          return reply.code(409).send({ error: "Teaching relationship is not active." });
        }
        const isTeacher = assignment.relationship.teacherId === request.user.sub;
        const isStudent = assignment.relationship.studentId === request.user.sub;
        if (!isTeacher && !isStudent) {
          return reply.code(403).send({ error: "You are not part of this assignment." });
        }
        if (body.kind === "REFERENCE" && !isTeacher) {
          return reply.code(403).send({ error: "Only the assigned teacher can add reference audio." });
        }
        if (body.kind === "STUDENT_RECORDING" && !isStudent) {
          return reply.code(403).send({ error: "Only the assigned student can add a student recording." });
        }
        if (body.pieceVersionId && body.pieceVersionId !== assignment.pieceVersionId) {
          return reply.code(400).send({ error: "Audio piece version must match the assignment." });
        }
      } else if (body.kind === "REFERENCE") {
        const teacherLink = await prisma.teachingRelationship.findFirst({
          where: { status: "ACTIVE", OR: [{ teacherId: request.user.sub }] },
        });
        if (!teacherLink) {
          return reply.code(403).send({ error: "Only a teacher with an active teaching relationship can add reference audio." });
        }
      }
      const pieceVersionId = body.pieceVersionId ?? assignment?.pieceVersionId;
      if (pieceVersionId) {
        const pieceVersion = await prisma.pieceVersion.findUnique({ where: { id: pieceVersionId } });
        if (!pieceVersion) {
          return reply.code(404).send({ error: "Piece version not found." });
        }
      }
      if (body.anchor !== undefined) {
        if (!pieceVersionId) {
          return reply.code(400).send({ error: "Et anker kræver en nodeversion (pieceVersionId eller lektie med noder)." });
        }
        const structure = await prisma.musicStructure.findUnique({ where: { pieceVersionId } });
        try {
          parseOptionalMusicalAnchor(
            body.anchor,
            structure ? { measures: structure.measures as unknown as NormalizedMeasure[] } : null,
            pieceVersionId,
          );
        } catch (error) {
          if (error instanceof AnchorValidationError) {
            return reply.code(400).send({ error: error.message });
          }
          throw error;
        }
      }
      const asset = await prisma.audioAsset.create({
        data: {
          kind: body.kind,
          uploaderId: request.user.sub,
          assignmentId: body.assignmentId,
          pieceVersionId,
          anchor: body.anchor === undefined ? undefined : (body.anchor as Prisma.InputJsonValue),
          format: body.format,
          durationSec: body.durationSec,
          checksum: body.checksum,
          provenance: body.provenance,
          rightsStatus: body.rightsStatus,
          sharingScope: body.sharingScope,
          retentionUntil: new Date(Date.now() + audioRetentionDays * 24 * 60 * 60 * 1000),
        },
      });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "audio_asset.created", resource: "AudioAsset", resourceId: asset.id },
      });
      const { storageKey: _storageKey, ...safeAsset } = asset;
      return reply.code(201).send(safeAsset);
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/audio-assets/:id",
    { preHandler: [app.authenticate], schema: { ...updateAudioAssetSharingSchema, params: idParams } },
    async (request, reply) => {
      const body = request.body as UpdateAudioAssetSharingBody;
      const asset = await prisma.audioAsset.findUnique({
        where: { id: request.params.id },
        include: { assignment: { include: { relationship: true } } },
      });
      if (!asset) {
        return reply.code(404).send({ error: "Audio asset not found." });
      }
      if (asset.uploaderId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the uploader can change sharing for this audio asset." });
      }
      if (body.sharingScope !== "PRIVATE") {
        const relationship = asset.assignment?.relationship;
        const isParticipant = relationship?.studentId === request.user.sub || relationship?.teacherId === request.user.sub;
        const hasValidOwnerRole = asset.kind === "STUDENT_RECORDING"
          ? relationship?.studentId === request.user.sub
          : relationship?.teacherId === request.user.sub;
        if (!asset.assignmentId || relationship?.status !== "ACTIVE" || !isParticipant || !hasValidOwnerRole) {
          return reply.code(409).send({ error: "Sharing requires an active teaching relationship for this audio asset." });
        }
      }
      const result = await prisma.$transaction(async (tx) => {
        const currentUser = await tx.user.findUnique({ where: { id: request.user.sub }, select: { status: true } });
        const currentAsset = await tx.audioAsset.findUnique({
          where: { id: asset.id },
          include: { assignment: { include: { relationship: true } } },
        });
        if (!currentAsset) return { kind: "not-found" as const };
        if (currentUser?.status !== "ACTIVE" || currentAsset.uploaderId !== request.user.sub) {
          return { kind: "forbidden" as const };
        }
        if (body.sharingScope !== "PRIVATE") {
          const relationship = currentAsset.assignment?.relationship;
          const isParticipant = relationship?.studentId === request.user.sub || relationship?.teacherId === request.user.sub;
          const hasValidOwnerRole = currentAsset.kind === "STUDENT_RECORDING"
            ? relationship?.studentId === request.user.sub
            : relationship?.teacherId === request.user.sub;
          if (!currentAsset.assignmentId || relationship?.status !== "ACTIVE" || !isParticipant || !hasValidOwnerRole) {
            return { kind: "relationship-inactive" as const };
          }
          if (relationship?.id) {
            const locked = await tx.$queryRaw<Array<{ id: string; status: string }>>`SELECT "id", "status" FROM "TeachingRelationship" WHERE "id" = ${relationship.id}::uuid FOR UPDATE`;
            const lockedRelationship = locked[0];
            if (!lockedRelationship || lockedRelationship.status !== "ACTIVE") {
              return { kind: "relationship-inactive" as const };
            }
          }
        }
        const updated = await tx.audioAsset.update({
          where: { id: currentAsset.id },
          data: { sharingScope: body.sharingScope },
        });
        await tx.auditEvent.create({
          data: {
            actorId: request.user.sub,
            action: "audio_asset.sharing_updated",
            resource: "AudioAsset",
            resourceId: currentAsset.id,
            metadata: { previousSharingScope: currentAsset.sharingScope, sharingScope: body.sharingScope },
          },
        });
        return { kind: "updated" as const, asset: updated };
      });
      if (result.kind === "not-found") return reply.code(404).send({ error: "Audio asset not found." });
      if (result.kind === "forbidden") return reply.code(403).send({ error: "Only the uploader can change sharing for this audio asset." });
      if (result.kind === "relationship-inactive") {
        return reply.code(409).send({ error: "Sharing requires an active teaching relationship for this audio asset." });
      }
      const { storageKey: _storageKey, ...safeAsset } = result.asset;
      return safeAsset;
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/audio-assets/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const asset = await prisma.audioAsset.findUnique({ where: { id: request.params.id } });
      if (!asset) {
        return reply.code(404).send({ error: "Audio asset not found." });
      }
      if (asset.uploaderId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the uploader can delete this audio asset." });
      }
      const storageKey = asset.storageKey;
      await prisma.$transaction(async (tx) => {
        if (storageKey) {
          await tx.storageDeletionJob.createMany({ data: [{ storageKey }], skipDuplicates: true });
        }
        await tx.audioAsset.delete({ where: { id: asset.id } });
      });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "audio_asset.deleted", resource: "AudioAsset", resourceId: asset.id },
      });
      reply.code(204);
      return null;
    },
  );

  app.post<{ Params: { id: string } }>(
    "/audio-assets/:id/analysis-jobs",
    { preHandler: [app.authenticate], schema: { ...createAnalysisJobSchema, params: idParams } },
    async (request, reply) => {
      const body = (request.body ?? {}) as CreateAnalysisJobBody;
      const asset = await prisma.audioAsset.findUnique({
        where: { id: request.params.id },
      });
      if (!asset) {
        return reply.code(404).send({ error: "Audio asset not found." });
      }
      if (asset.uploaderId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the uploader can start an analysis." });
      }
      if (asset.kind !== "STUDENT_RECORDING") {
        return reply.code(409).send({ error: "Only student recordings can be analyzed." });
      }
      if (asset.status !== "UPLOADED" || !asset.storageKey) {
        return reply.code(409).send({ error: "The recording must be uploaded before analysis can start." });
      }
      const activeJob = await prisma.audioAnalysisJob.findFirst({
        where: { audioAssetId: asset.id, status: { in: ["PENDING", "RUNNING"] } },
        orderBy: { createdAt: "desc" },
        select: { id: true, status: true, phase: true },
      });
      if (activeJob) {
        return reply.code(409).send({ error: "This recording already has an active analysis job.", jobId: activeJob.id, status: activeJob.status, phase: activeJob.phase });
      }
      const snapshot = await prisma.$transaction(async (tx) => {
        if (!asset.assignmentId) {
          const job = await tx.audioAnalysisJob.create({
            data: {
              audioAssetId: asset.id,
              basePieceVersionId: asset.pieceVersionId,
              studentScoreLayerRevisionId: null,
              engineName: body.engineName,
              engineVersion: body.engineVersion,
            },
          });
          return { job, error: null };
        }

        // Lock the STUDENT layer row so a concurrent revision write cannot
        // change the active revision between snapshot selection and job creation.
        const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "ScoreLayer" WHERE "assignmentId" = ${asset.assignmentId}::uuid AND "kind" = 'STUDENT' FOR UPDATE`;
        if (locked.length !== 1) return { job: null, error: "Student score layer is unavailable for this assignment." };

        const layer = await tx.scoreLayer.findFirst({
          where: { id: locked[0]!.id, assignmentId: asset.assignmentId, kind: "STUDENT" },
          include: { revisions: { orderBy: { revision: "desc" }, take: 1 } },
        });
        const currentRevision = layer?.revisions[0];
        if (!layer || !currentRevision || currentRevision.revision !== layer.currentRevision ||
            layer.basePieceVersionId !== asset.pieceVersionId) {
          return { job: null, error: "The assignment's current student score revision is unavailable or does not match the recording's base score." };
        }

        const job = await tx.audioAnalysisJob.create({
          data: {
            audioAssetId: asset.id,
            basePieceVersionId: layer.basePieceVersionId,
            studentScoreLayerRevisionId: currentRevision.id,
            engineName: body.engineName,
            engineVersion: body.engineVersion,
          },
        });
        return { job, error: null };
      }).catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null;
        throw error;
      });
      if (!snapshot) {
        const conflictingJob = await prisma.audioAnalysisJob.findFirst({
          where: { audioAssetId: asset.id, status: { in: ["PENDING", "RUNNING"] } },
          orderBy: { createdAt: "desc" },
          select: { id: true, status: true, phase: true },
        });
        return reply.code(409).send({
          error: "This recording already has an active analysis job.",
          ...(conflictingJob ? { jobId: conflictingJob.id, status: conflictingJob.status, phase: conflictingJob.phase } : {}),
        });
      }
      if (!snapshot.job) {
        return reply.code(409).send({ error: snapshot.error ?? "Could not pin the score revision for this analysis." });
      }
      const job = snapshot.job;
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "audio_analysis_job.created", resource: "AudioAnalysisJob", resourceId: job.id },
      });
      return reply.code(202).send(job);
    },
  );

  // Student-facing projection: never expose unreviewed AI suggestions or raw observations.
  // The authenticated student can see only their own recordings and interpretations
  // explicitly accepted or adjusted by their active teacher.
  app.get(
    "/student/analysis-jobs",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const student = await prisma.user.findUnique({
        where: { id: request.user.sub },
        select: { role: true },
      });
      if (student?.role !== "STUDENT") {
        return reply.code(403).send({ error: "Kun elever kan hente deres godkendte analysefeedback." });
      }
      const page = parseListPageParams(request.query, reply);
      if (!page) return;
      const baseWhere: Prisma.AudioAnalysisJobWhereInput = {
        audioAsset: {
          uploaderId: request.user.sub,
          kind: "STUDENT_RECORDING",
        },
      };
      const rows = await prisma.audioAnalysisJob.findMany({
        where: page.cursor
          ? { AND: [baseWhere, cursorPageWhere(page.cursor, "createdAt") as Prisma.AudioAnalysisJobWhereInput] }
          : baseWhere,
        select: {
          id: true,
          status: true,
          phase: true,
          createdAt: true,
          audioAsset: {
            select: {
              id: true,
              assignmentId: true,
              format: true,
              durationSec: true,
              createdAt: true,
              assignment: { select: { id: true, title: true } },
            },
          },
          interpretations: {
            where: {
              OR: [
                { status: "ACCEPTED" },
                { status: "ADJUSTED", adjustedSuggestion: { not: null } },
              ],
            },
            select: {
              id: true,
              suggestion: true,
              adjustedSuggestion: true,
              status: true,
              createdAt: true,
              readAt: true,
            },
            orderBy: { createdAt: "asc" },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: page.limit + 1,
      });
      const hasMore = rows.length > page.limit;
      const jobs = hasMore ? rows.slice(0, page.limit) : rows;
      if (hasMore && jobs.length > 0) {
        const last = jobs[jobs.length - 1];
        reply.header("x-next-cursor", encodeListCursor(last.id, last.createdAt));
      }
      return jobs.map((job) => ({
        ...job,
        interpretations: job.interpretations.flatMap((interpretation) => {
          const content = interpretation.status === "ADJUSTED"
            ? interpretation.adjustedSuggestion
            : interpretation.suggestion;
          return content ? [{
            id: interpretation.id,
            content,
            status: interpretation.status,
            createdAt: interpretation.createdAt,
            readAt: interpretation.readAt,
          }] : [];
        }),
      }));
    },
  );

  app.post(
    "/analysis-jobs/:jobId/interpretations/:interpretationId/read",
    {
      preHandler: [app.authenticate],
      schema: {
        params: {
          type: "object",
          required: ["jobId", "interpretationId"],
          additionalProperties: false,
          properties: {
            jobId: { type: "string", format: "uuid" },
            interpretationId: { type: "string", format: "uuid" },
          },
        },
      },
    },
    async (request, reply) => {
      const { jobId, interpretationId } = request.params as { jobId: string; interpretationId: string };
      const interpretation = await prisma.aIInterpretation.findFirst({
        where: {
          id: interpretationId,
          jobId,
          status: { in: ["ACCEPTED", "ADJUSTED"] },
          job: { audioAsset: { uploaderId: request.user.sub, kind: "STUDENT_RECORDING" } },
        },
        select: { id: true, readAt: true },
      });
      if (!interpretation) return reply.code(404).send({ error: "Analysis feedback not found." });
      if (interpretation.readAt) return { id: interpretation.id, readAt: interpretation.readAt };
      const readAt = new Date();
      await prisma.aIInterpretation.update({
        where: { id: interpretation.id },
        data: { readAt },
      });
      return { id: interpretation.id, readAt };
    },
  );

  // Teacher-only queue: return analyses only for students with an active
  // teaching relationship to the authenticated teacher. Never expose storage keys.
  app.get(
    "/teacher/analysis-jobs",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const teacher = await prisma.user.findUnique({
        where: { id: request.user.sub },
        select: { role: true },
      });
      if (teacher?.role !== "TEACHER") {
        return reply.code(403).send({ error: "Kun undervisere kan hente analyseoversigten." });
      }
      const page = parseListPageParams(request.query, reply);
      if (!page) return;
      const baseWhere: Prisma.AudioAnalysisJobWhereInput = {
        audioAsset: {
          kind: "STUDENT_RECORDING",
          sharingScope: { in: ["TEACHER", "ASSIGNMENT"] },
          assignment: {
            relationship: { status: "ACTIVE", teacherId: request.user.sub },
          },
        },
      };
      const rows = await prisma.audioAnalysisJob.findMany({
        where: page.cursor
          ? { AND: [baseWhere, cursorPageWhere(page.cursor, "createdAt") as Prisma.AudioAnalysisJobWhereInput] }
          : baseWhere,
        include: {
          audioAsset: {
            select: {
              id: true,
              kind: true,
              assignmentId: true,
              format: true,
              durationSec: true,
              createdAt: true,
              assignment: {
                select: {
                  id: true,
                  title: true,
                  relationship: {
                    select: { student: { select: { id: true, displayName: true } } },
                  },
                },
              },
            },
          },
          observations: { orderBy: { createdAt: "asc" } },
          interpretations: {
            orderBy: { createdAt: "asc" },
            include: { observations: true },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: page.limit + 1,
      });
      const hasMore = rows.length > page.limit;
      const jobs = hasMore ? rows.slice(0, page.limit) : rows;
      if (hasMore && jobs.length > 0) {
        const last = jobs[jobs.length - 1];
        reply.header("x-next-cursor", encodeListCursor(last.id, last.createdAt));
      }
      return jobs;
    },
  );

  app.get<{ Params: { id: string } }>(
    "/analysis-jobs/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const job = await prisma.audioAnalysisJob.findUnique({
        where: { id: request.params.id },
        include: {
          audioAsset: { include: { assignment: { include: { relationship: true } } } },
          observations: { orderBy: { createdAt: "asc" } },
          interpretations: { orderBy: { createdAt: "asc" } },
        },
      });
      if (!job) {
        return reply.code(404).send({ error: "Analysis job not found." });
      }
      const actor = await prisma.user.findUnique({
        where: { id: request.user.sub },
        select: { role: true },
      });
      const relationship = job.audioAsset.assignment?.relationship;
      const isActiveTeacher =
        actor?.role === "TEACHER" &&
        relationship?.status === "ACTIVE" &&
        relationship.teacherId === request.user.sub;
      const isShared = job.audioAsset.sharingScope === "TEACHER" || job.audioAsset.sharingScope === "ASSIGNMENT";
      if (!isActiveTeacher || !isShared) {
        return reply.code(403).send({ error: "Kun den aktive underviser kan se den fulde analyse." });
      }
      const { storageKey: _storageKey, ...safeAudioAsset } = job.audioAsset;
      return { ...job, audioAsset: safeAudioAsset };
    },
  );

  app.post<{ Params: { id: string; interpretationId: string } }>(
    "/analysis-jobs/:id/interpretations/:interpretationId/decision",
    { preHandler: [app.authenticate], schema: { ...interpretationDecisionSchema, params: idAndInterpretationParams } },
    async (request, reply) => {
      const body = request.body as InterpretationDecisionBody;
      const interpretation = await prisma.aIInterpretation.findUnique({
        where: { id: request.params.interpretationId },
        include: {
          job: { include: { audioAsset: { include: { assignment: { include: { relationship: true } } } } } },
        },
      });
      if (!interpretation || interpretation.jobId !== request.params.id) {
        return reply.code(404).send({ error: "AI interpretation not found." });
      }
      if (!canAccessAnalysisJob(interpretation.job.audioAsset, request.user.sub)) {
        return reply.code(403).send({ error: "You are not allowed to access this analysis." });
      }
      if (interpretation.status === "ACCEPTED" || interpretation.status === "REJECTED" || interpretation.status === "REQUEST_MORE_EVIDENCE") {
        return reply.code(409).send({ error: "This interpretation is already finally decided." });
      }
      if (
        interpretation.status === "ADJUSTED" &&
        body.status !== "ADJUSTED" &&
        body.status !== "ACCEPTED"
      ) {
        return reply.code(409).send({ error: "An adjusted interpretation is already student-visible and cannot be withdrawn." });
      }
      const assetForRule = interpretation.job.audioAsset;
      const link = assetForRule?.assignment?.relationship;
      const actor = await prisma.user.findUnique({
        where: { id: request.user.sub },
        select: { role: true },
      });
      const isTeacher = actor?.role === "TEACHER" && link?.status === "ACTIVE" && link.teacherId === request.user.sub;
      if (!isTeacher) {
        return reply.code(403).send({ error: "Kun elevens aktive underviser kan beslutte over et AI-forslag." });
      }
      if (body.status === "ADJUSTED" && !body.adjustedText) {
        return reply.code(400).send({ error: "En justering kræver en justeret tekst (adjustedText)." });
      }
      if (body.status !== "ADJUSTED" && body.adjustedText !== undefined) {
        return reply.code(400).send({ error: "adjustedText må kun bruges ved en ADJUSTED-beslutning." });
      }
      const decisionResult = await prisma.$transaction(async (tx) => {
        // Serialize the decision with relationship termination. The relationship row
        // must be locked and revalidated in this transaction; the earlier read above
        // is only a fast authorization check and can become stale before this write.
        const relationshipId = link?.id;
        if (!relationshipId) return { kind: "relationship-ended" as const };
        const lockedRelationship = await tx.$queryRaw<Array<{ id: string; teacherId: string; status: string }>>`SELECT "id", "teacherId", "status" FROM "TeachingRelationship" WHERE "id" = ${relationshipId}::uuid FOR UPDATE`;
        if (
          lockedRelationship.length !== 1 ||
          lockedRelationship[0]!.status !== "ACTIVE" ||
          lockedRelationship[0]!.teacherId !== request.user.sub
        ) {
          return { kind: "relationship-ended" as const };
        }

        // Compare-and-set against the version the teacher actually saw.
        // Reading the current version inside this request would allow an old view to overwrite
        // a newer decision when requests arrive sequentially.
        const decisionUpdate = await tx.aIInterpretation.updateMany({
          where: { id: interpretation.id, decisionVersion: body.expectedDecisionVersion },
          data: {
            status: body.status,
            adjustedSuggestion: body.status === "ADJUSTED" ? body.adjustedText : undefined,
            decisionVersion: { increment: 1 },
          },
        });
        if (decisionUpdate.count !== 1) return { kind: "decision-conflict" as const };
        const interpretationUpdate = await tx.aIInterpretation.findUnique({
          where: { id: interpretation.id },
        });
        if (!interpretationUpdate) return { kind: "decision-conflict" as const };
        const asset = interpretation.job.audioAsset;
        await tx.empiricalEvent.create({
          data: {
            studentRef: asset?.assignment?.relationship?.studentId ?? asset?.uploaderId ?? "unknown",
            action: `ai_interpretation.${body.status.toLowerCase()}`,
            context: {
              jobId: interpretation.jobId,
              modelVersion: interpretation.modelVersion,
              promptVersion: interpretation.promptVersion,
              confidence: interpretation.confidence,
              adjusted: body.status === "ADJUSTED",
            } as Prisma.InputJsonValue,
            sourceRef: interpretation.id,
            occurredAt: new Date(),
            interpretationId: interpretation.id,
          },
        });
        await tx.auditEvent.create({
          data: {
            actorId: request.user.sub,
            action: `ai_interpretation.${body.status.toLowerCase()}`,
            resource: "AIInterpretation",
            resourceId: interpretation.id,
          },
        });
        return { kind: "updated" as const, interpretation: interpretationUpdate };
      });
      if (decisionResult.kind === "relationship-ended") {
        return reply.code(409).send({ error: "The teaching relationship is no longer active; the AI decision was not saved." });
      }
      if (decisionResult.kind === "decision-conflict") {
        return reply.code(409).send({ error: "This interpretation was decided by another request. Reload before trying again." });
      }
      return decisionResult.interpretation;
    },
  );

  app.post<{ Params: { id: string } }>(
    "/audio-assets/:id/file",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const asset = await prisma.audioAsset.findUnique({ where: { id: request.params.id } });
      if (!asset) {
        return reply.code(404).send({ error: "Audio asset not found." });
      }
      if (asset.uploaderId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the uploader can attach a file to this audio asset." });
      }
      if (asset.assignmentId) {
        const assetAssignment = await prisma.assignment.findUnique({
          where: { id: asset.assignmentId },
          include: { relationship: true },
        });
        if (!assetAssignment) {
          return reply.code(404).send({ error: "Assignment not found." });
        }
        if (assetAssignment.relationship.status !== "ACTIVE") {
          return reply.code(409).send({ error: "Teaching relationship is not active." });
        }
      }
      const bytes = request.body as Buffer | undefined;
      if (!bytes || bytes.byteLength === 0) {
        return reply.code(400).send({ error: "An audio file body is required." });
      }
      const reservation = await prisma.$transaction(async (tx) => {
        // Upload reservation and account deletion serialize on the same user row.
        await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "User" WHERE "id" = ${request.user.sub}::uuid FOR UPDATE`;
        const currentUser = await tx.user.findUnique({ where: { id: request.user.sub }, select: { status: true } });
        if (currentUser?.status !== "ACTIVE") return { kind: "inactive" as const };
        const currentAsset = await tx.audioAsset.findUnique({ where: { id: asset.id } });
        if (!currentAsset || currentAsset.uploaderId !== request.user.sub) return { kind: "missing" as const };
        if (currentAsset.status === "UPLOADED" && currentAsset.storageKey) {
          return { kind: "uploaded" as const, storageKey: currentAsset.storageKey, checksum: currentAsset.checksum };
        }

        // Persist the key before touching object storage. If this process crashes
        // after PUT, account deletion can still enqueue the exact object for removal.
        const storageKey = randomUUID();
        if (currentAsset.storageKey) {
          await tx.storageDeletionJob.upsert({
            where: { storageKey: currentAsset.storageKey },
            create: { storageKey: currentAsset.storageKey },
            update: { status: "PENDING", nextAttemptAt: new Date(), lockedBy: null, leaseUntil: null, completedAt: null },
          });
        }
        await tx.audioAsset.update({
          where: { id: currentAsset.id },
          data: { storageKey, checksum: null, status: "DRAFT" },
        });
        return { kind: "reserved" as const, storageKey };
      });

      if (reservation.kind === "inactive") {
        return reply.code(404).send({ error: "User not found." });
      }
      if (reservation.kind === "missing") {
        return reply.code(404).send({ error: "Audio asset not found." });
      }
      if (reservation.kind === "uploaded") {
        const existing = await audioStorage.get(reservation.storageKey).catch(() => null);
        if (existing?.equals(bytes)) {
          return { id: asset.id, checksum: reservation.checksum, byteSize: bytes.byteLength };
        }
        return reply.code(409).send({ error: "This audio asset already has a different file." });
      }

      let stored: Awaited<ReturnType<SourceStorage["put"]>>;
      try {
        stored = await audioStorage.put(bytes, reservation.storageKey);
      } catch (error) {
        await prisma.storageDeletionJob.upsert({
          where: { storageKey: reservation.storageKey },
          create: { storageKey: reservation.storageKey },
          update: { status: "PENDING", nextAttemptAt: new Date(), lockedBy: null, leaseUntil: null, completedAt: null },
        });
        await prisma.audioAsset.updateMany({
          where: { id: asset.id, uploaderId: request.user.sub, storageKey: reservation.storageKey, status: "DRAFT" },
          data: { storageKey: null, checksum: null },
        });
        throw error;
      }

      const finalized = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "User" WHERE "id" = ${request.user.sub}::uuid FOR UPDATE`;
        const [currentUser, currentAsset] = await Promise.all([
          tx.user.findUnique({ where: { id: request.user.sub }, select: { status: true } }),
          tx.audioAsset.findUnique({ where: { id: asset.id } }),
        ]);
        if (
          currentUser?.status === "ACTIVE" &&
          currentAsset?.uploaderId === request.user.sub &&
          currentAsset.storageKey === reservation.storageKey
        ) {
          const updated = await tx.audioAsset.updateMany({
            where: { id: asset.id, uploaderId: request.user.sub, storageKey: reservation.storageKey, status: "DRAFT" },
            data: { checksum: stored.checksum, status: "UPLOADED" },
          });
          if (updated.count === 1) {
            await tx.auditEvent.create({
              data: { actorId: request.user.sub, action: "audio_asset.uploaded", resource: "AudioAsset", resourceId: asset.id },
            });
            return true;
          }
        }
        // Account deletion may have won after reservation but before PUT completed.
        // Re-open even a completed deletion job: a late PUT must be deleted again.
        await tx.storageDeletionJob.upsert({
          where: { storageKey: reservation.storageKey },
          create: { storageKey: reservation.storageKey },
          update: { status: "PENDING", nextAttemptAt: new Date(), lockedBy: null, leaseUntil: null, completedAt: null },
        });
        return false;
      });
      if (!finalized) {
        return reply.code(409).send({ error: "The account or audio asset changed during upload. The uploaded file has been queued for deletion." });
      }
      return { id: asset.id, checksum: stored.checksum, byteSize: stored.byteSize };
    },
  );

  app.get<{ Params: { id: string } }>(
    "/audio-assets/:id/file",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const asset = await prisma.audioAsset.findUnique({
        where: { id: request.params.id },
        include: { assignment: { include: { relationship: true } } },
      });
      if (!asset) {
        return reply.code(404).send({ error: "Audio asset not found." });
      }
      if (!canAccessAnalysisJob(asset, request.user.sub)) {
        return reply.code(403).send({ error: "You are not allowed to access this audio file." });
      }
      if (!asset.storageKey) {
        return reply.code(404).send({ error: "No file has been uploaded for this audio asset." });
      }
      let bytes: Buffer;
      try {
        bytes = await audioStorage.get(asset.storageKey);
      } catch {
        return reply.code(404).send({ error: "The audio file is no longer available." });
      }
      const [currentUser, currentAsset] = await Promise.all([
        prisma.user.findUnique({ where: { id: request.user.sub }, select: { status: true } }),
        prisma.audioAsset.findUnique({
          where: { id: asset.id },
          include: { assignment: { include: { relationship: true } } },
        }),
      ]);
      if (
        currentUser?.status !== "ACTIVE" ||
        currentAsset?.storageKey !== asset.storageKey ||
        !canAccessAnalysisJob(currentAsset, request.user.sub)
      ) {
        return reply.code(403).send({ error: "You are not allowed to access this audio file." });
      }
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "audio_asset.downloaded", resource: "AudioAsset", resourceId: asset.id },
      });
      return reply
        .header("content-type", asset.format.startsWith("audio/") ? asset.format : "application/octet-stream")
        .header("cache-control", "private, no-store")
        .send(bytes);
    },
  );
}
