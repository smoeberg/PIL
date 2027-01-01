import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Prisma, type PrismaClient } from "@pil/database";
import type { SourceStorage } from "./source-storage.js";
import { canTransitionAnalysisJobPhase, type AnalysisJobPhase } from "./analysis-job-phase.js";

export const VALIDATED_OBSERVATION_KINDS = [
  "note_accuracy",
  "rhythm",
  "tempo",
] as const;

export type ValidatedObservationKind = (typeof VALIDATED_OBSERVATION_KINDS)[number];

export type BridgeObservationEvidence = {
  id: string;
  kind: string;
  confidence: number | null;
};

export function isValidatedObservationEvidence(observation: BridgeObservationEvidence): boolean {
  return VALIDATED_OBSERVATION_KINDS.includes(observation.kind as ValidatedObservationKind) &&
    observation.confidence !== null &&
    Number.isFinite(observation.confidence) &&
    observation.confidence >= 0.5 &&
    observation.confidence <= 1;
}

export function validateInterpretationEvidence(
  observationIds: string[] | undefined,
  observations: BridgeObservationEvidence[],
): string | null {
  if (!observationIds || observationIds.length === 0) {
    return "An AI interpretation requires at least one referenced Muse observation.";
  }
  if (new Set(observationIds).size !== observationIds.length) {
    return "AI interpretation observation references must be unique.";
  }
  const byId = new Map(observations.map((observation) => [observation.id, observation]));
  for (const id of observationIds) {
    const observation = byId.get(id);
    if (!observation) return "All referenced observations must belong to this analysis job.";
    if (!isValidatedObservationEvidence(observation)) {
      return "AI interpretations may only reference validated Muse observations with confidence >= 0.50.";
    }
  }
  return null;
}

export type MuseBridgeOptions = {
  prisma: PrismaClient;
  apiKey: string | undefined;
  audioStorage: SourceStorage;
  leaseSeconds?: number;
  maxAttempts?: number;
};

export function registerMuseBridgeRoutes(app: FastifyInstance, options: MuseBridgeOptions) {
  const { prisma, apiKey, audioStorage } = options;
  const leaseSeconds = Math.max(30, options.leaseSeconds ?? 900);
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const requireLease = async (request: FastifyRequest, reply: FastifyReply, jobId: string) => {
    const token = request.headers["x-worker-lease-token"];
    if (typeof token !== "string" || token.length < 16) { reply.code(409).send({ error: "A valid worker lease token is required." }); return null; }
    const owned = await prisma.audioAnalysisJob.findFirst({ where: { id: jobId, status: "RUNNING", leaseToken: token, leaseUntil: { gt: new Date() } }, select: { id: true } });
    if (!owned) { reply.code(409).send({ error: "Worker lease is expired or no longer owned by this worker." }); return null; }
    return token;
  };

  const createAnalysisNotification = async (
    tx: Prisma.TransactionClient,
    userId: string | null,
    status: "COMPLETED" | "FAILED",
  ) => {
    if (!userId) return;
    await tx.notification.create({
      data: status === "COMPLETED"
        ? {
            userId,
            type: "ANALYSIS_COMPLETED",
            title: "Gennemgang er færdig",
            body: "Din optagelse er blevet behandlet. Åbn dit øverum for at se status.",
            href: "/student#mine-optagelser",
          }
        : {
            userId,
            type: "ANALYSIS_FAILED",
            title: "Gennemgangen kunne ikke færdiggøres",
            body: "Der opstod en teknisk fejl. Prøv igen senere eller kontakt din underviser.",
            href: "/student#mine-optagelser",
          },
    });
  };

  // Genopretter jobs, hvor en worker er gået ned under behandlingen: en
  // udløbet lease sendes tilbage til PENDING, medmindre forsøgsgrænsen er
  // nået – så markeres jobbet som FAILED med en tydelig fejlbesked.
  const recoverStaleJobs = async () => {
    const now = new Date();
    const staleJobs = await prisma.audioAnalysisJob.findMany({
      where: { status: "RUNNING", leaseUntil: { lt: now } },
      include: {
        audioAsset: {
          select: {
            uploaderId: true,
            kind: true,
            assignment: { select: { relationship: { select: { studentId: true } } } },
          },
        },
      },
    });
    for (const job of staleJobs) {
      const exhausted = job.attempts >= maxAttempts;
      const recipientId = job.audioAsset?.kind === "STUDENT_RECORDING"
        ? job.audioAsset.assignment?.relationship?.studentId ?? job.audioAsset.uploaderId ?? null
        : null;
      await prisma.$transaction(async (tx) => {
        const updated = await tx.audioAnalysisJob.updateMany({
          where: {
            id: job.id,
            status: "RUNNING",
            leaseUntil: { lt: now },
            attempts: exhausted ? { gte: maxAttempts } : { lt: maxAttempts },
          },
          data: exhausted
            ? {
                status: "FAILED",
                phase: "FAILED",
                error: `Maksimalt antal forsøg (${maxAttempts}) overskredet efter udløbet lease.`,
                finishedAt: now,
                leaseToken: null,
                leaseUntil: null,
                nextAttemptAt: null,
              }
            : { status: "PENDING", phase: "QUEUED", lastQueuedAt: now, lastStartedAt: null, leaseUntil: null, leaseToken: null, nextAttemptAt: null },
        });
        if (updated.count === 0) return;
        if (exhausted) await createAnalysisNotification(tx, recipientId, "FAILED");
      });
    }
  };

  const jobIdParams = {
    type: "object",
    required: ["id"],
    additionalProperties: false,
    properties: { id: { type: "string", format: "uuid" } },
  } as const;

  const requireBridgeKey = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!apiKey) {
      return reply.code(503).send({ error: "Muse-bridge is not configured." });
    }
    const provided = request.headers["x-api-key"];
    const expectedBytes = Buffer.from(apiKey, "utf8");
    const providedBytes = typeof provided === "string" ? Buffer.from(provided, "utf8") : Buffer.alloc(0);
    if (providedBytes.length !== expectedBytes.length || !timingSafeEqual(providedBytes, expectedBytes)) {
      return reply.code(401).send({ error: "Invalid bridge API key." });
    }
  };

  app.get(
    "/bridge/analysis-jobs",
    { preHandler: [requireBridgeKey], schema: listBridgeJobsSchema },
    async (request) => {
      await recoverStaleJobs();
      const query = request.query as { status?: "PENDING" | "RUNNING" };
      const status = query.status ?? undefined;
      return prisma.audioAnalysisJob.findMany({
        where: status
          ? { status }
          : { status: { in: ["PENDING", "RUNNING"] } },
        select: {
          id: true,
          audioAssetId: true,
          engineName: true,
          engineVersion: true,
          status: true,
          phase: true,
          attempts: true,
          leaseUntil: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
        take: 50,
      });
    },
  );

  app.post<{ Params: { id: string } }>(
    "/bridge/analysis-jobs/:id/claim",
    { preHandler: [requireBridgeKey], schema: { params: jobIdParams } },
    async (request, reply) => {
      const leaseToken = randomUUID();
      const claimed = await prisma.audioAnalysisJob.updateMany({
        where: {
          id: request.params.id,
          status: "PENDING",
          OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: new Date() } }],
        },
        data: {
          status: "RUNNING",
          phase: "RUNNING",
          attempts: { increment: 1 },
          lastStartedAt: new Date(),
          finishedAt: null,
          leaseUntil: new Date(Date.now() + leaseSeconds * 1000),
          leaseToken,
          nextAttemptAt: null,
        },
      });
      if (claimed.count === 0) {
        return reply.code(409).send({ error: "Analysis job is not claimable." });
      }
      const job = await prisma.audioAnalysisJob.findUnique({ where: { id: request.params.id } });
      if (job && job.attempts > 1) {
        await prisma.analysisObservation.deleteMany({ where: { jobId: job.id } });
        await prisma.analysisObservationRequest.deleteMany({ where: { jobId: job.id } });
        await prisma.aIInterpretation.deleteMany({ where: { jobId: job.id, status: "SUGGESTED" } });
      }
      await prisma.auditEvent.create({
        data: {
          actorId: null,
          action: "analysis_job.claimed",
          resource: "AudioAnalysisJob",
          resourceId: request.params.id,
        },
      });
      return {
        id: job?.id ?? request.params.id,
        audioAssetId: job?.audioAssetId,
        basePieceVersionId: job?.basePieceVersionId,
        studentScoreLayerRevisionId: job?.studentScoreLayerRevisionId,
        engineName: job?.engineName,
        engineVersion: job?.engineVersion,
        status: job?.status,
        leaseToken,
        leaseUntil: job?.leaseUntil,
        updatedAt: job?.updatedAt,
      };
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/bridge/analysis-jobs/:id/lease",
    { preHandler: [requireBridgeKey], schema: { params: jobIdParams } },
    async (request, reply) => {
      const token = request.headers["x-worker-lease-token"];
      if (typeof token !== "string" || token.length < 16) return reply.code(409).send({ error: "A valid worker lease token is required." });
      const leaseUntil = new Date(Date.now() + leaseSeconds * 1000);
      const renewed = await prisma.audioAnalysisJob.updateMany({ where: { id: request.params.id, status: "RUNNING", leaseToken: token, leaseUntil: { gt: new Date() } }, data: { leaseUntil } });
      if (renewed.count === 0) return reply.code(409).send({ error: "Worker lease expired or was taken over." });
      return { id: request.params.id, leaseUntil: leaseUntil.toISOString() };
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/bridge/analysis-jobs/:id/phase",
    { preHandler: [requireBridgeKey], schema: { ...updateJobPhaseSchema, params: jobIdParams } },
    async (request, reply) => {
      const body = request.body as { phase: AnalysisJobPhase };
      if (!await requireLease(request, reply, request.params.id)) return;
      const job = await prisma.audioAnalysisJob.findUnique({ where: { id: request.params.id } });
      if (!job) return reply.code(404).send({ error: "Analysis job not found." });
      if (job.status === "COMPLETED" || job.status === "FAILED") {
        return reply.code(409).send({ error: "Analysis job is already finished." });
      }
      if (job.status !== "RUNNING") {
        return reply.code(409).send({ error: "Analysis job must be RUNNING before its phase can advance." });
      }
      const currentPhase = (job.phase ?? "RUNNING") as AnalysisJobPhase;
      if (!canTransitionAnalysisJobPhase(currentPhase, body.phase)) {
        return reply.code(409).send({
          error: `Invalid analysis phase transition: ${job.phase} -> ${body.phase}.`,
        });
      }
      const updated = await prisma.audioAnalysisJob.updateMany({
        where: { id: job.id, status: "RUNNING", leaseToken: request.headers["x-worker-lease-token"] as string, leaseUntil: { gt: new Date() } },
        data: { phase: body.phase },
      });
      if (updated.count === 0) return reply.code(409).send({ error: "Worker lease was lost before phase update." });
      await prisma.auditEvent.create({
        data: {
          actorId: null,
          action: `analysis_job.phase.${body.phase.toLowerCase()}`,
          resource: "AudioAnalysisJob",
          resourceId: job.id,
          metadata: { phase: body.phase },
        },
      });
      return { id: job.id, status: "RUNNING", phase: body.phase };
    },
  );

  app.get<{ Params: { id: string } }>(
    "/bridge/analysis-jobs/:id/score-snapshot",
    { preHandler: [requireBridgeKey], schema: { params: jobIdParams } },
    async (request, reply) => {
      if (!await requireLease(request, reply, request.params.id)) return;
      const job = await prisma.audioAnalysisJob.findUnique({ where: { id: request.params.id } });
      if (!job) return reply.code(404).send({ error: "Analysis job not found." });
      if (job.status !== "RUNNING") {
        return reply.code(409).send({ error: "Analysis job must be RUNNING before its score snapshot can be read." });
      }
      if (!job.basePieceVersionId || !job.studentScoreLayerRevisionId) {
        return reply.code(409).send({ error: "This analysis job has no pinned student score snapshot." });
      }

      const asset = await prisma.audioAsset.findUnique({ where: { id: job.audioAssetId } });
      if (!asset?.assignmentId || asset.pieceVersionId !== job.basePieceVersionId) {
        return reply.code(409).send({ error: "The recording and pinned base score do not match an assignment." });
      }
      const revision = await prisma.scoreLayerRevision.findUnique({
        where: { id: job.studentScoreLayerRevisionId },
        include: { layer: true },
      });
      if (!revision || revision.layer.kind !== "STUDENT" ||
          revision.layer.assignmentId !== asset.assignmentId ||
          revision.layer.basePieceVersionId !== job.basePieceVersionId) {
        return reply.code(409).send({ error: "The pinned revision is not a student revision for this assignment and base score." });
      }
      const structure = await prisma.musicStructure.findUnique({
        where: { pieceVersionId: job.basePieceVersionId },
      });
      if (!structure || !Array.isArray(structure.measures) || !Array.isArray(structure.events)) {
        return reply.code(409).send({ error: "The pinned base score has no valid normalized MusicXML structure." });
      }

      return {
        schema: "pil.analysis-score-snapshot",
        version: 1,
        jobId: job.id,
        basePieceVersionId: job.basePieceVersionId,
        studentScoreLayerRevisionId: revision.id,
        studentLayerRevision: revision.revision,
        studentLayerContent: revision.content,
        measures: structure.measures,
        baseScoreEvents: structure.events,
      };
    },
  );

  app.get<{ Params: { id: string } }>(
    "/bridge/analysis-jobs/:id/audio",
    { preHandler: [requireBridgeKey], schema: { params: jobIdParams } },
    async (request, reply) => {
      if (!await requireLease(request, reply, request.params.id)) return;
      const job = await prisma.audioAnalysisJob.findUnique({
        where: { id: request.params.id },
        include: { audioAsset: true },
      });
      if (!job) {
        return reply.code(404).send({ error: "Analysis job not found." });
      }
      if (!job.audioAsset?.storageKey) {
        return reply.code(404).send({ error: "No file has been uploaded for this audio asset." });
      }
      if (job.audioAsset.retentionUntil && job.audioAsset.retentionUntil.getTime() < Date.now()) {
        return reply.code(410).send({ error: "The audio file is past its retention period." });
      }
      let bytes: Buffer;
      try {
        bytes = await audioStorage.get(job.audioAsset.storageKey);
      } catch {
        return reply.code(404).send({ error: "The audio file is no longer available." });
      }
      await prisma.auditEvent.create({
        data: {
          actorId: null,
          action: "audio_asset.worker_downloaded",
          resource: "AudioAsset",
          resourceId: job.audioAsset.id,
        },
      });
      return reply
        .header(
          "content-type",
          job.audioAsset.format.startsWith("audio/") ? job.audioAsset.format : "application/octet-stream",
        )
        .header("cache-control", "private, no-store")
        .send(bytes);
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/bridge/analysis-jobs/:id/status",
    { preHandler: [requireBridgeKey], schema: { ...updateJobStatusSchema, params: jobIdParams } },
    async (request, reply) => {
      const body = request.body as { status: "COMPLETED" | "FAILED"; error?: string };
      if (!await requireLease(request, reply, request.params.id)) return;
      const job = await prisma.audioAnalysisJob.findUnique({
        where: { id: request.params.id },
        include: {
          audioAsset: {
            select: {
              uploaderId: true,
              kind: true,
              assignment: { select: { relationship: { select: { studentId: true } } } },
            },
          },
        },
      });
      if (!job) {
        return reply.code(404).send({ error: "Analysis job not found." });
      }
      if (job.status === "COMPLETED" || job.status === "FAILED") {
        return reply.code(409).send({ error: "Analysis job is already finished." });
      }
      if (job.status !== "RUNNING") {
        return reply.code(409).send({ error: "Analysis job must be claimed as RUNNING before it can finish." });
      }
      if (body.status === "FAILED" && !body.error) {
        return reply.code(400).send({ error: "A failed analysis job requires an error description." });
      }
      const currentPhase = (job.phase ?? "RUNNING") as AnalysisJobPhase;
      // ABSTAINED is the terminal analysis outcome for a successful job with
      // insufficient validated evidence. Keep that phase when closing status.
      const preserveAbstention = body.status === "COMPLETED" && currentPhase === "ABSTAINED";
      const targetPhase: AnalysisJobPhase = body.status === "COMPLETED" ? "COMPLETED" : "FAILED";
      if (!preserveAbstention && !canTransitionAnalysisJobPhase(currentPhase, targetPhase)) {
        return reply.code(409).send({
          error: `Invalid analysis phase transition: ${job.phase} -> ${targetPhase}.`,
        });
      }
      const analysisRecipientId = job.audioAsset?.kind === "STUDENT_RECORDING"
        ? job.audioAsset.assignment?.relationship.studentId ?? job.audioAsset.uploaderId
        : null;
      const completed = await prisma.$transaction(async (tx) => {
        const updated = await tx.audioAnalysisJob.updateMany({
          where: { id: job.id, status: "RUNNING", leaseToken: request.headers["x-worker-lease-token"] as string, leaseUntil: { gt: new Date() } },
          data: {
            status: body.status,
            phase: body.status === "COMPLETED" ? (preserveAbstention ? "ABSTAINED" : "COMPLETED") : "FAILED",
            error: body.status === "FAILED" ? body.error : null,
            finishedAt: new Date(),
            leaseUntil: null,
            leaseToken: null,
            nextAttemptAt: null,
          },
        });
        if (updated.count === 0) return false;
        await createAnalysisNotification(tx, analysisRecipientId, body.status);
        await tx.auditEvent.create({
          data: {
            actorId: null,
            action: `analysis_job.${body.status.toLowerCase()}`,
            resource: "AudioAnalysisJob",
            resourceId: job.id,
          },
        });
        return true;
      });
      if (!completed) return reply.code(409).send({ error: "Worker lease was lost before job completion." });
      return {
        id: job.id,
        audioAssetId: job.audioAssetId,
        status: body.status,
        error: body.status === "FAILED" ? body.error : null,
      };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/bridge/analysis-jobs/:id/retry",
    { preHandler: [requireBridgeKey], schema: { ...retryJobSchema, params: jobIdParams } },
    async (request, reply) => {
      const body = request.body as { error?: string };
      if (!await requireLease(request, reply, request.params.id)) return;
      const job = await prisma.audioAnalysisJob.findUnique({
        where: { id: request.params.id },
        include: {
          audioAsset: {
            select: {
              uploaderId: true,
              kind: true,
              assignment: { select: { relationship: { select: { studentId: true } } } },
            },
          },
        },
      });
      if (!job) {
        return reply.code(404).send({ error: "Analysis job not found." });
      }
      if (job.status !== "RUNNING") {
        return reply.code(409).send({ error: "Analysis job must be RUNNING before it can be retried." });
      }
      const message = typeof body.error === "string" && body.error.trim().length > 0
        ? body.error.trim().slice(0, 500)
        : "Ukendt midlertidig fejl.";
      const exhausted = job.attempts >= maxAttempts;
      const nextAttemptAt = new Date(Date.now() + Math.min(60_000, 5_000 * (2 ** Math.max(0, job.attempts - 1))));
      const recipientId = job.audioAsset?.kind === "STUDENT_RECORDING"
        ? job.audioAsset.assignment?.relationship?.studentId ?? job.audioAsset.uploaderId ?? null
        : null;
      const retryUpdated = await prisma.$transaction(async (tx) => {
        const updated = await tx.audioAnalysisJob.updateMany({
          where: { id: job.id, status: "RUNNING", leaseToken: request.headers["x-worker-lease-token"] as string, leaseUntil: { gt: new Date() } },
          data: exhausted
            ? {
                status: "FAILED",
                phase: "FAILED",
                error: `Midlertidig fejl efter ${job.attempts} forsøg (maks ${maxAttempts}): ${message}`,
                leaseUntil: null,
                leaseToken: null,
                nextAttemptAt: null,
                finishedAt: new Date(),
              }
            : {
                status: "PENDING",
                phase: "QUEUED",
                error: message,
                lastQueuedAt: nextAttemptAt,
                lastStartedAt: null,
                leaseUntil: null,
                leaseToken: null,
                nextAttemptAt,
              },
        });
        if (updated.count === 0) return false;
        if (exhausted) await createAnalysisNotification(tx, recipientId, "FAILED");
        await tx.auditEvent.create({
          data: {
            actorId: null,
            action: exhausted ? "analysis_job.failed" : "analysis_job.retry_scheduled",
            resource: "AudioAnalysisJob",
            resourceId: job.id,
            metadata: { attempts: job.attempts, nextAttemptAt: exhausted ? null : nextAttemptAt },
          },
        });
        return true;
      });
      if (!retryUpdated) return reply.code(409).send({ error: "Worker lease was lost before the job could be retried." });
      return {
        id: job.id,
        status: exhausted ? "FAILED" : "PENDING",
        attempts: job.attempts,
        nextAttemptAt: exhausted ? null : nextAttemptAt.toISOString(),
      };
    },
  );

  app.post<{ Params: { id: string } }>(
    "/bridge/analysis-jobs/:id/observations",
    { preHandler: [requireBridgeKey], schema: { ...createObservationsSchema, params: jobIdParams } },
    async (request, reply) => {
      const body = request.body as {
        observations: { kind: string; anchor?: unknown; confidence?: number; payload?: unknown }[];
      };
      if (!await requireLease(request, reply, request.params.id)) return;
      const job = await prisma.audioAnalysisJob.findUnique({ where: { id: request.params.id } });
      if (!job) {
        return reply.code(404).send({ error: "Analysis job not found." });
      }
      if (job.status === "COMPLETED" || job.status === "FAILED") {
        return reply.code(409).send({ error: "Analysis job is already finished." });
      }
      if (job.status !== "RUNNING") {
        return reply.code(409).send({ error: "Analysis job must be claimed as RUNNING before observations can be added." });
      }
      for (const observation of body.observations) {
        if (!isValidatedObservationEvidence({
          id: "incoming",
          kind: observation.kind,
          confidence: observation.confidence ?? null,
        })) {
          return reply.code(400).send({
            error: "Muse observations must use an allowed kind and validated confidence >= 0.50.",
          });
        }
      }
      const headerKey = request.headers["idempotency-key"];
      if (headerKey !== undefined &&
          (typeof headerKey !== "string" || headerKey.length === 0 || headerKey.length > 200)) {
        return reply.code(400).send({ error: "Idempotency-Key must be a non-empty string of at most 200 characters." });
      }

      // Hash the validated request body. The hash is also the fallback key for
      // callers that omit the optional header, making every write idempotent.
      const payloadHash = createHash("sha256").update(JSON.stringify(body.observations)).digest("hex");
      const idempotencyKey = typeof headerKey === "string" ? headerKey : payloadHash;
      const result = await prisma.$transaction(async (tx) => {
        const fenced = await tx.audioAnalysisJob.updateMany({
          where: { id: job.id, status: "RUNNING", leaseToken: request.headers["x-worker-lease-token"] as string, leaseUntil: { gt: new Date() } },
          data: { updatedAt: new Date() },
        });
        if (fenced.count === 0) return null;

        const observationIds = body.observations.map(() => randomUUID());
        const claimed = await tx.analysisObservationRequest.createMany({
          data: [{ jobId: job.id, key: idempotencyKey, payloadHash, observationIds }],
          skipDuplicates: true,
        });
        if (claimed.count === 0) {
          const previous = await tx.analysisObservationRequest.findFirst({
            where: { jobId: job.id, key: idempotencyKey },
          });
          if (!previous || previous.payloadHash !== payloadHash || previous.observationIds.length === 0) {
            return { status: "conflict" as const, observations: [] };
          }
          const persisted = await tx.analysisObservation.findMany({
            where: { jobId: job.id, id: { in: previous.observationIds } },
          });
          const byId = new Map(persisted.map((observation) => [observation.id, observation] as const));
          if (byId.size !== previous.observationIds.length) {
            return { status: "conflict" as const, observations: [] };
          }
          return {
            status: "replayed" as const,
            observations: previous.observationIds.map((id) => byId.get(id)!),
          };
        }

        await tx.analysisObservation.createMany({
          data: body.observations.map((observation, index) => ({
            id: observationIds[index]!,
            jobId: job.id,
            kind: observation.kind,
            anchor: observation.anchor === undefined ? undefined : (observation.anchor as Prisma.InputJsonValue),
            confidence: observation.confidence,
            payload: observation.payload === undefined ? undefined : (observation.payload as Prisma.InputJsonValue),
          })),
        });
        await tx.auditEvent.create({
          data: {
            actorId: null,
            action: "analysis_observations.created",
            resource: "AudioAnalysisJob",
            resourceId: job.id,
          },
        });
        const persisted = await tx.analysisObservation.findMany({
          where: { jobId: job.id, id: { in: observationIds } },
        });
        const byId = new Map(persisted.map((observation) => [observation.id, observation] as const));
        return {
          status: "created" as const,
          observations: observationIds.map((id) => byId.get(id)!),
        };
      });
      if (!result) return reply.code(409).send({ error: "Worker lease was lost before observations were written." });
      if (result.status === "conflict") {
        return reply.code(409).send({ error: "Idempotency-Key was already used for a different or unavailable observation result." });
      }
      return reply.code(result.status === "created" ? 201 : 200).send(result.observations);
    },
  );

  app.post<{ Params: { id: string } }>(
    "/bridge/analysis-jobs/:id/interpretations",
    { preHandler: [requireBridgeKey], schema: { ...createInterpretationSchema, params: jobIdParams } },
    async (request, reply) => {
      const body = request.body as {
        suggestion: string;
        modelVersion?: string;
        promptVersion?: string;
        confidence?: number;
        observationIds?: string[];
      };
      if (!await requireLease(request, reply, request.params.id)) return;
      const job = await prisma.audioAnalysisJob.findUnique({ where: { id: request.params.id } });
      if (!job) {
        return reply.code(404).send({ error: "Analysis job not found." });
      }
      if (job.status === "COMPLETED" || job.status === "FAILED") {
        return reply.code(409).send({ error: "Analysis job is already finished." });
      }
      if (job.status !== "RUNNING") {
        return reply.code(409).send({ error: "Analysis job must be claimed as RUNNING before interpretations can be added." });
      }
      const evidence = await prisma.analysisObservation.findMany({
        where: { jobId: job.id },
        select: { id: true, kind: true, confidence: true },
      });
      const evidenceError = validateInterpretationEvidence(body.observationIds, evidence);
      if (evidenceError) return reply.code(400).send({ error: evidenceError });
      const interpretation = await prisma.$transaction(async (tx) => {
        const fenced = await tx.audioAnalysisJob.updateMany({
          where: { id: job.id, status: "RUNNING", leaseToken: request.headers["x-worker-lease-token"] as string, leaseUntil: { gt: new Date() } },
          data: { updatedAt: new Date() },
        });
        if (fenced.count === 0) return null;
        return tx.aIInterpretation.create({
          data: {
            jobId: job.id,
            modelVersion: body.modelVersion,
            promptVersion: body.promptVersion,
            suggestion: body.suggestion,
            confidence: body.confidence,
            observations: body.observationIds ? { connect: body.observationIds.map((id) => ({ id })) } : undefined,
          },
        });
      });
      if (!interpretation) return reply.code(409).send({ error: "Worker lease was lost before interpretation was written." });
      await prisma.auditEvent.create({
        data: {
          actorId: null,
          action: "ai_interpretation.created",
          resource: "AIInterpretation",
          resourceId: interpretation.id,
        },
      });
      return reply.code(201).send(interpretation);
    },
  );
}

const updateJobPhaseSchema = {
  body: {
    type: "object",
    required: ["phase"],
    additionalProperties: false,
    properties: {
      phase: {
        enum: ["QUEUED", "RUNNING", "TRANSCRIBING", "ALIGNING", "ANALYZING", "RETRYING", "ABSTAINED", "COMPLETED", "FAILED"],
      },
    },
  },
} as const;

const listBridgeJobsSchema = {
  querystring: {
    type: "object",
    additionalProperties: false,
    properties: {
      status: { enum: ["PENDING", "RUNNING"] },
    },
  },
} as const;

const updateJobStatusSchema = {
  body: {
    type: "object",
    required: ["status"],
    additionalProperties: false,
    properties: {
      status: { enum: ["COMPLETED", "FAILED"] },
      error: { type: "string", minLength: 1, maxLength: 1000 },
    },
  },
} as const;

const retryJobSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    properties: {
      error: { type: "string", maxLength: 500 },
    },
  },
} as const;

const createObservationsSchema = {
  body: {
    type: "object",
    required: ["observations"],
    additionalProperties: false,
    properties: {
      observations: {
        type: "array",
        minItems: 1,
        maxItems: 200,
        items: {
          type: "object",
          required: ["kind"],
          additionalProperties: false,
          properties: {
            kind: { type: "string", minLength: 1, maxLength: 80 },
            anchor: { type: "object" },
            confidence: { type: "number", minimum: 0, maximum: 1 },
            payload: { type: "object" },
          },
        },
      },
    },
  },
} as const;

const createInterpretationSchema = {
  body: {
    type: "object",
    required: ["suggestion"],
    additionalProperties: false,
    properties: {
      suggestion: { type: "string", minLength: 1, maxLength: 4000 },
      modelVersion: { type: "string", maxLength: 100 },
      promptVersion: { type: "string", maxLength: 100 },
      confidence: { type: "number", minimum: 0, maximum: 1 },
      observationIds: {
        type: "array",
        minItems: 1,
        maxItems: 200,
        items: { type: "string", format: "uuid" },
      },
    },
  },
} as const;
