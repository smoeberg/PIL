import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@pil/database";

export function registerAdminOperationsRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requirePilAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { role: true, status: true },
    });
    if (user?.role !== "PIL_ADMIN" || user.status !== "ACTIVE") {
      await reply.code(403).send({ error: "Kun PIL-administratorer har adgang til driftsstatus." });
      return false;
    }
    return true;
  };

  const probeService = async (url: string | undefined) => {
    if (!url) return "not-configured" as const;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2_000) });
      return response.ok ? "healthy" as const : "unhealthy" as const;
    } catch {
      return "unhealthy" as const;
    }
  };

  app.get("/admin/operations", { preHandler: [app.authenticate] }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const now = new Date();
    const [museWorker, retentionWorker, invitationMailer, organizationInvitationMailer] = await Promise.all([
      probeService(process.env.MUSE_WORKER_HEALTH_URL),
      probeService(process.env.RETENTION_WORKER_HEALTH_URL),
      probeService(process.env.INVITATION_MAILER_HEALTH_URL),
      probeService(process.env.ORGANIZATION_INVITATION_MAILER_HEALTH_URL),
    ]);

    const [
      analysisPending, analysisRunning, analysisCompleted, analysisFailed,
      expiredAnalysisLeases, oldestAnalysisPending, latestAnalysisFailure,
      invitationPending, invitationProcessing, invitationSent, invitationFailed,
      invitationDeadLetters, invitationRetryScheduled, expiredInvitationLeases, oldestInvitationPending,
      organizationPending, organizationProcessing, organizationSent, organizationFailed,
      organizationDeadLetters, organizationRetryScheduled, expiredOrganizationLeases, oldestOrganizationPending,
    ] = await Promise.all([
      prisma.audioAnalysisJob.count({ where: { status: "PENDING" } }),
      prisma.audioAnalysisJob.count({ where: { status: "RUNNING" } }),
      prisma.audioAnalysisJob.count({ where: { status: "COMPLETED" } }),
      prisma.audioAnalysisJob.count({ where: { status: "FAILED" } }),
      prisma.audioAnalysisJob.count({ where: { status: "RUNNING", leaseUntil: { lt: now } } }),
      prisma.audioAnalysisJob.findFirst({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
      prisma.audioAnalysisJob.findFirst({ where: { status: "FAILED" }, orderBy: { updatedAt: "desc" }, select: { updatedAt: true, attempts: true } }),
      prisma.invitationEmailOutbox.count({ where: { status: "PENDING" } }),
      prisma.invitationEmailOutbox.count({ where: { status: "PROCESSING" } }),
      prisma.invitationEmailOutbox.count({ where: { status: "SENT" } }),
      prisma.invitationEmailOutbox.count({ where: { status: "FAILED" } }),
      prisma.invitationEmailOutbox.count({ where: { status: "FAILED", nextAttemptAt: null } }),
      prisma.invitationEmailOutbox.count({ where: { status: "FAILED", nextAttemptAt: { not: null } } }),
      prisma.invitationEmailOutbox.count({ where: { status: "PROCESSING", leaseUntil: { lt: now } } }),
      prisma.invitationEmailOutbox.findFirst({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
      prisma.organizationInvitationEmailOutbox.count({ where: { status: "PENDING" } }),
      prisma.organizationInvitationEmailOutbox.count({ where: { status: "PROCESSING" } }),
      prisma.organizationInvitationEmailOutbox.count({ where: { status: "SENT" } }),
      prisma.organizationInvitationEmailOutbox.count({ where: { status: "FAILED" } }),
      prisma.organizationInvitationEmailOutbox.count({ where: { status: "FAILED", nextAttemptAt: null } }),
      prisma.organizationInvitationEmailOutbox.count({ where: { status: "FAILED", nextAttemptAt: { not: null } } }),
      prisma.organizationInvitationEmailOutbox.count({ where: { status: "PROCESSING", leaseUntil: { lt: now } } }),
      prisma.organizationInvitationEmailOutbox.findFirst({ where: { status: "PENDING" }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    ]);

    const recentAnalysisJobs = await prisma.audioAnalysisJob.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        status: true,
        engineName: true,
        engineVersion: true,
        attempts: true,
        leaseUntil: true,
        createdAt: true,
        updatedAt: true,
        audioAsset: { select: { kind: true, format: true, durationSec: true, retentionUntil: true } },
      },
    });

    const ageSeconds = (createdAt: Date | null | undefined) =>
      createdAt ? Math.max(0, Math.floor((now.getTime() - createdAt.getTime()) / 1000)) : null;

    return {
      generatedAt: now.toISOString(),
      workers: [
        { service: "muse-worker", status: museWorker },
        { service: "retention-worker", status: retentionWorker },
        { service: "invitation-mailer", status: invitationMailer },
        { service: "organization-invitation-mailer", status: organizationInvitationMailer },
      ],
      recentAnalysisJobs: recentAnalysisJobs.map((job) => ({
        id: job.id,
        status: job.status,
        engineName: job.engineName,
        engineVersion: job.engineVersion,
        attempts: job.attempts,
        leaseUntil: job.leaseUntil?.toISOString() ?? null,
        createdAt: job.createdAt.toISOString(),
        updatedAt: job.updatedAt.toISOString(),
        audio: job.audioAsset ? {
          kind: job.audioAsset.kind,
          format: job.audioAsset.format,
          durationSec: job.audioAsset.durationSec,
          retentionUntil: job.audioAsset.retentionUntil?.toISOString() ?? null,
        } : null,
      })),
      analysis: {
        pending: analysisPending,
        running: analysisRunning,
        completed: analysisCompleted,
        failed: analysisFailed,
        expiredLeases: expiredAnalysisLeases,
        oldestPendingAgeSeconds: ageSeconds(oldestAnalysisPending?.createdAt),
        latestFailure: latestAnalysisFailure
          ? { at: latestAnalysisFailure.updatedAt.toISOString(), attempts: latestAnalysisFailure.attempts }
          : null,
      },
      invitationMail: {
        pending: invitationPending,
        processing: invitationProcessing,
        sent: invitationSent,
        failed: invitationFailed,
        deadLetters: invitationDeadLetters,
        retryScheduled: invitationRetryScheduled,
        expiredLeases: expiredInvitationLeases,
        oldestPendingAgeSeconds: ageSeconds(oldestInvitationPending?.createdAt),
      },
      organizationInvitationMail: {
        pending: organizationPending,
        processing: organizationProcessing,
        sent: organizationSent,
        failed: organizationFailed,
        deadLetters: organizationDeadLetters,
        retryScheduled: organizationRetryScheduled,
        expiredLeases: expiredOrganizationLeases,
        oldestPendingAgeSeconds: ageSeconds(oldestOrganizationPending?.createdAt),
      },
    };
  });

  app.get("/admin/retention", { preHandler: [app.authenticate] }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const jobs = await prisma.storageDeletionJob.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        status: true,
        attempts: true,
        nextAttemptAt: true,
        leaseUntil: true,
        completedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return {
      generatedAt: new Date().toISOString(),
      jobs: jobs.map((job) => ({
        id: job.id,
        status: job.status,
        attempts: job.attempts,
        nextAttemptAt: job.nextAttemptAt.toISOString(),
        leaseUntil: job.leaseUntil?.toISOString() ?? null,
        completedAt: job.completedAt?.toISOString() ?? null,
        createdAt: job.createdAt.toISOString(),
        updatedAt: job.updatedAt.toISOString(),
      })),
    };
  });

  app.get("/admin/storage", { preHandler: [app.authenticate] }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const now = new Date();
    const retentionSoon = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const s3Values = [process.env.S3_BUCKET, process.env.S3_ACCESS_KEY_ID, process.env.S3_SECRET_ACCESS_KEY];
    const s3Configured = s3Values.every((value) => Boolean(value?.trim()));
    const s3PartiallyConfigured = s3Values.some((value) => Boolean(value?.trim())) && !s3Configured;
    const [assets, uploadedAssets, studentRecordings, referenceAssets, privateAssets, missingStorageKeys, retentionExpiringSoon, pendingDeletions, processingDeletions, failedDeletions] = await Promise.all([
      prisma.audioAsset.count(),
      prisma.audioAsset.count({ where: { status: "UPLOADED" } }),
      prisma.audioAsset.count({ where: { kind: "STUDENT_RECORDING" } }),
      prisma.audioAsset.count({ where: { kind: "REFERENCE" } }),
      prisma.audioAsset.count({ where: { sharingScope: "PRIVATE" } }),
      prisma.audioAsset.count({ where: { storageKey: null } }),
      prisma.audioAsset.count({ where: { retentionUntil: { lte: retentionSoon } } }),
      prisma.storageDeletionJob.count({ where: { status: "PENDING" } }),
      prisma.storageDeletionJob.count({ where: { status: "PROCESSING" } }),
      prisma.storageDeletionJob.count({ where: { status: "FAILED" } }),
    ]);
    return {
      generatedAt: now.toISOString(),
      storage: {
        assets,
        uploadedAssets,
        studentRecordings,
        referenceAssets,
        privateAssets,
        sharedAssets: assets - privateAssets,
        missingStorageKeys,
        retentionExpiringSoon,
        pendingDeletions,
        processingDeletions,
        failedDeletions,
      },
      backup: {
        storageMode: s3Configured ? "s3" : "local",
        configurationStatus: s3PartiallyConfigured ? "incomplete" : "ready",
        restoreAcceptance: "requires-installation-specific-verification",
      },
    };
  });
}
