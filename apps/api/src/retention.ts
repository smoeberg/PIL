import { randomUUID } from "node:crypto";
import type { SourceStorage } from "./source-storage.js";

type RetentionPrisma = {
  audioAsset: {
    findMany(params: { select: { id: true; storageKey: true }; where: { retentionUntil: { lt: Date } } }): Promise<{ id: string; storageKey: string | null }[]>;
    deleteMany(params: { where: { retentionUntil: { lt: Date } } }): Promise<{ count: number }>;
  };
};

/**
 * Sletter lydaktiver, hvis retentionUntil er passeret: først filerne i lagringen
 * (hvis der er en), derefter metadata-rækken. Analysejobs og videnskab kaskaderer
 * med aktivet i databasen. Kaldes typisk fra et cron-job eller ved opstart.
 */
export async function purgeExpiredAudioAssets(prisma: RetentionPrisma, storage: SourceStorage, now: Date = new Date()): Promise<number> {
  const expired = await prisma.audioAsset.findMany({
    select: { id: true, storageKey: true },
    where: { retentionUntil: { lt: now } },
  });
  for (const asset of expired) {
    if (asset.storageKey) {
      await storage.remove(asset.storageKey);
    }
  }
  const result = await prisma.audioAsset.deleteMany({
    where: { retentionUntil: { lt: now } },
  });
  return result.count;
}

type ScoreLayerRetentionPrisma = {
  scoreLayer: {
    deleteMany(params: { where: { kind: "STUDENT"; retentionUntil: { lt: Date } } }): Promise<{ count: number }>;
  };
};

/**
 * Sletter udløbne elevlag (kun kind STUDENT – underviserens lærerlag bevares,
 * jf. ADR 0007). Revisioner og lærerforslag kaskaderer med laget i databasen.
 */
export async function purgeExpiredStudentScoreLayers(prisma: ScoreLayerRetentionPrisma, now: Date = new Date()): Promise<number> {
  const result = await prisma.scoreLayer.deleteMany({
    where: { kind: "STUDENT", retentionUntil: { lt: now } },
  });
  return result.count;
}

type JournalRetentionTransaction = {
  teacherLessonRecord: {
    findMany(params: {
      where: { relationship: { status: { not: "ACTIVE" }; endsAt: { lte: Date } } };
      select: { id: true; relationshipId: true };
    }): Promise<{ id: string; relationshipId: string }[]>;
    deleteMany(params: { where: { id: { in: string[] } } }): Promise<{ count: number }>;
  };
  auditEvent: {
    createMany(params: {
      data: {
        actorId: null;
        action: "teacher_lesson_record.retention_purged";
        resource: "TeacherLessonRecord";
        resourceId: string;
        metadata: { relationshipId: string };
      }[];
    }): Promise<{ count: number }>;
  };
};

type JournalRetentionPrisma = {
  $transaction<T>(callback: (tx: JournalRetentionTransaction) => Promise<T>): Promise<T>;
};

/**
 * Purges teacher journal entries after the configured retention period has
 * elapsed since the teaching relationship ended. Deletion and metadata-only
 * audit records are committed atomically; journal text is never copied to audit.
 */
export async function purgeExpiredTeacherLessonRecords(
  prisma: JournalRetentionPrisma,
  retentionDays: number,
  now: Date = new Date(),
): Promise<number> {
  if (!Number.isSafeInteger(retentionDays) || retentionDays < 1) {
    throw new Error("TEACHER_JOURNAL_RETENTION_DAYS skal være et positivt heltal.");
  }
  const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
  return prisma.$transaction(async (tx) => {
    const expired = await tx.teacherLessonRecord.findMany({
      where: {
        relationship: {
          status: { not: "ACTIVE" },
          endsAt: { lte: cutoff },
        },
      },
      select: { id: true, relationshipId: true },
    });
    if (expired.length === 0) return 0;

    const deleted = await tx.teacherLessonRecord.deleteMany({
      where: { id: { in: expired.map((entry) => entry.id) } },
    });
    if (deleted.count !== expired.length) {
      throw new Error("Antallet journalposter ændrede sig under retention-oprydningen.");
    }
    await tx.auditEvent.createMany({
      data: expired.map((entry) => ({
        actorId: null,
        action: "teacher_lesson_record.retention_purged" as const,
        resource: "TeacherLessonRecord" as const,
        resourceId: entry.id,
        metadata: { relationshipId: entry.relationshipId },
      })),
    });
    return deleted.count;
  });
}


type StorageDeletionPrisma = {
  storageDeletionJob: {
    findMany(args: {
      where: { OR: ({ status: "PENDING" | "FAILED"; nextAttemptAt: { lte: Date } } | { status: "PROCESSING"; leaseUntil: { lte: Date } })[] };
      orderBy: { createdAt: "asc" };
      take: number;
      select: { id: true; storageKey: true; status: true; leaseUntil: true; attempts: true };
    }): Promise<{ id: string; storageKey: string; status: "PENDING" | "PROCESSING" | "FAILED"; leaseUntil: Date | null; attempts: number }[]>;
    updateMany(args: { where: { id: string; lockedBy?: string; OR?: ({ status: "PENDING" | "FAILED"; nextAttemptAt: { lte: Date } } | { status: "PROCESSING"; leaseUntil: { lte: Date } })[] }; data: Record<string, unknown> }): Promise<{ count: number }>;
  };
};

/**
 * Claims due deletion jobs with a compare-and-set lease, removes objects outside
 * the database transaction, and records completion/retry state. Repeating remove
 * after a crash is safe because storage deletion is idempotent.
 */
export async function processStorageDeletionJobs(
  prisma: StorageDeletionPrisma,
  storage: SourceStorage,
  options: { now?: Date; workerId: string; batchSize?: number; leaseMs?: number } ,
): Promise<{ completed: number; retried: number }> {
  const now = options.now ?? new Date();
  const batchSize = options.batchSize ?? 25;
  const leaseMs = options.leaseMs ?? 60_000;
  if (!Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 500) throw new Error("Invalid storage deletion batch size.");
  if (!Number.isSafeInteger(leaseMs) || leaseMs < 1_000) throw new Error("Invalid storage deletion lease.");
  const due = await prisma.storageDeletionJob.findMany({
    where: { OR: [
      { status: "PENDING", nextAttemptAt: { lte: now } },
      { status: "FAILED", nextAttemptAt: { lte: now } },
      { status: "PROCESSING", leaseUntil: { lte: now } },
    ] },
    orderBy: { createdAt: "asc" },
    take: batchSize,
    select: { id: true, storageKey: true, status: true, leaseUntil: true, attempts: true },
  });
  let completed = 0;
  let retried = 0;
  for (const job of due) {
    // Each claim gets its own fencing token. A worker that finishes after a
    // retry/reopen or a newer claim must not overwrite that newer job state.
    const claimId = `${options.workerId}:${randomUUID()}`;
    const claimed = await prisma.storageDeletionJob.updateMany({
      where: { id: job.id, OR: [
        { status: "PENDING", nextAttemptAt: { lte: now } },
        { status: "FAILED", nextAttemptAt: { lte: now } },
        { status: "PROCESSING", leaseUntil: { lte: now } },
      ] },
      data: { status: "PROCESSING", lockedBy: claimId, leaseUntil: new Date(now.getTime() + leaseMs), attempts: { increment: 1 } },
    });
    if (claimed.count !== 1) continue;
    try {
      await storage.remove(job.storageKey);
      const finalized = await prisma.storageDeletionJob.updateMany({
        where: { id: job.id, lockedBy: claimId },
        data: { status: "COMPLETED", completedAt: new Date(), lockedBy: null, leaseUntil: null, lastError: null },
      });
      if (finalized.count === 1) completed += 1;
    } catch (error) {
      const attempts = job.attempts;
      const delayMs = Math.min(60 * 60 * 1000, 1_000 * (2 ** Math.min(attempts, 12)));
      const failed = await prisma.storageDeletionJob.updateMany({
        where: { id: job.id, lockedBy: claimId },
        data: {
          status: "FAILED",
          nextAttemptAt: new Date(now.getTime() + delayMs),
          lockedBy: null,
          leaseUntil: null,
          lastError: (error instanceof Error ? error.message : "Storage deletion failed").slice(0, 500),
        },
      });
      if (failed.count === 1) retried += 1;
    }
  }
  return { completed, retried };
}
