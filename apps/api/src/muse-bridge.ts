import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Prisma, type PrismaClient } from "@pil/database";

export type MuseBridgeOptions = {
  prisma: PrismaClient;
  apiKey: string | undefined;
};

export function registerMuseBridgeRoutes(app: FastifyInstance, options: MuseBridgeOptions) {
  const { prisma, apiKey } = options;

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
    if (provided !== apiKey) {
      return reply.code(401).send({ error: "Invalid bridge API key." });
    }
  };

  app.get(
    "/bridge/analysis-jobs",
    { preHandler: [requireBridgeKey], schema: listBridgeJobsSchema },
    async (request) => {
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
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
        take: 50,
      });
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/bridge/analysis-jobs/:id/status",
    { preHandler: [requireBridgeKey], schema: { ...updateJobStatusSchema, params: jobIdParams } },
    async (request, reply) => {
      const body = request.body as { status: "RUNNING" | "COMPLETED" | "FAILED"; error?: string };
      const job = await prisma.audioAnalysisJob.findUnique({ where: { id: request.params.id } });
      if (!job) {
        return reply.code(404).send({ error: "Analysis job not found." });
      }
      const terminal = job.status === "COMPLETED" || job.status === "FAILED";
      if (terminal) {
        return reply.code(409).send({ error: "Analysis job is already finished." });
      }
      if (body.status === "RUNNING" && job.status === "RUNNING") {
        return reply.code(409).send({ error: "Analysis job is already running." });
      }
      const updated = await prisma.audioAnalysisJob.update({
        where: { id: job.id },
        data: { status: body.status, error: body.error },
      });
      await prisma.auditEvent.create({
        data: {
          actorId: null,
          action: `analysis_job.${body.status.toLowerCase()}`,
          resource: "AudioAnalysisJob",
          resourceId: job.id,
        },
      });
      return {
        id: updated.id,
        audioAssetId: updated.audioAssetId,
        status: updated.status,
        error: updated.error,
        updatedAt: updated.updatedAt,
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
      const job = await prisma.audioAnalysisJob.findUnique({ where: { id: request.params.id } });
      if (!job) {
        return reply.code(404).send({ error: "Analysis job not found." });
      }
      if (job.status === "COMPLETED" || job.status === "FAILED") {
        return reply.code(409).send({ error: "Analysis job is already finished." });
      }
      await prisma.analysisObservation.createMany({
        data: body.observations.map((observation) => ({
          jobId: job.id,
          kind: observation.kind,
          anchor: observation.anchor === undefined ? undefined : (observation.anchor as Prisma.InputJsonValue),
          confidence: observation.confidence,
          payload: observation.payload === undefined ? undefined : (observation.payload as Prisma.InputJsonValue),
        })),
      });
      const created = await prisma.analysisObservation.findMany({
        where: { jobId: job.id },
        orderBy: { createdAt: "asc" },
      });
      await prisma.auditEvent.create({
        data: {
          actorId: null,
          action: "analysis_observations.created",
          resource: "AudioAnalysisJob",
          resourceId: job.id,
        },
      });
      return reply.code(201).send(created);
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
      const job = await prisma.audioAnalysisJob.findUnique({ where: { id: request.params.id } });
      if (!job) {
        return reply.code(404).send({ error: "Analysis job not found." });
      }
      if (job.status === "COMPLETED" || job.status === "FAILED") {
        return reply.code(409).send({ error: "Analysis job is already finished." });
      }
      if (body.observationIds && body.observationIds.length > 0) {
        const found = await prisma.analysisObservation.findMany({
          where: { id: { in: body.observationIds }, jobId: job.id },
          select: { id: true },
        });
        if (found.length !== body.observationIds.length) {
          return reply.code(400).send({ error: "All observations must belong to this analysis job." });
        }
      }
      const interpretation = await prisma.aIInterpretation.create({
        data: {
          jobId: job.id,
          modelVersion: body.modelVersion,
          promptVersion: body.promptVersion,
          suggestion: body.suggestion,
          confidence: body.confidence,
          observations: body.observationIds
            ? { connect: body.observationIds.map((id) => ({ id })) }
            : undefined,
        },
      });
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
      status: { enum: ["RUNNING", "COMPLETED", "FAILED"] },
      error: { type: "string", maxLength: 1000 },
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
