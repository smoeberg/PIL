import "dotenv/config";
import { PrismaClient } from "@pil/database";
import { startWorkerHealthServer } from "./worker-health.js";
import { createConfiguredSourceStorage } from "./storage-factory.js";
import { processStorageDeletionJobs, purgeExpiredAudioAssets, purgeExpiredStudentScoreLayers, purgeExpiredTeacherLessonRecords } from "./retention.js";

type RetentionPrisma =
  Parameters<typeof purgeExpiredAudioAssets>[0] &
  Parameters<typeof purgeExpiredStudentScoreLayers>[0] &
  Parameters<typeof purgeExpiredTeacherLessonRecords>[0] & {
    storageDeletionJob: { count(args: { where: { status: "FAILED" } }): Promise<number> };
  };

export type RetentionCycleResult = {
  purgedAudioAssets: number | null;
  deletedStorageObjects: number | null;
  retriedStorageDeletions: number | null;
  failedStorageDeletions: number | null;
  purgedStudentScoreLayers: number | null;
  purgedTeacherJournalEntries: number | null;
};

export function isRetentionCycleSuccessful(result: RetentionCycleResult): boolean {
  return result.purgedAudioAssets !== null &&
    result.retriedStorageDeletions === 0 &&
    result.failedStorageDeletions === 0 &&
    result.purgedStudentScoreLayers !== null &&
    result.purgedTeacherJournalEntries !== null;
}

/**
 * Runs all retention operations immediately and then on a fixed interval.
 * Each operation is isolated so one failure does not block the others.
 */
export async function runRetentionLoop(options: {
  prisma: RetentionPrisma;
  storage: Parameters<typeof purgeExpiredAudioAssets>[1];
  teacherJournalRetentionDays: number;
  intervalMs: number;
  signal: AbortSignal;
  onCycleStart?: () => void;
  onCycle?: (result: RetentionCycleResult) => void;
  onError?: (scope: "audio" | "storage-deletions" | "student-score-layers" | "teacher-journal", error: unknown) => void;
}): Promise<void> {
  if (!Number.isSafeInteger(options.intervalMs) || options.intervalMs < 1_000) {
    throw new Error("RETENTION_INTERVAL_MS skal være et heltal på mindst 1000 ms.");
  }
  if (!Number.isSafeInteger(options.teacherJournalRetentionDays) || options.teacherJournalRetentionDays < 1) {
    throw new Error("TEACHER_JOURNAL_RETENTION_DAYS skal være et positivt heltal.");
  }

  while (!options.signal.aborted) {
    options.onCycleStart?.();
    const result: RetentionCycleResult = {
      purgedAudioAssets: null,
      deletedStorageObjects: null,
      retriedStorageDeletions: null,
      failedStorageDeletions: null,
      purgedStudentScoreLayers: null,
      purgedTeacherJournalEntries: null,
    };

    try {
      result.purgedAudioAssets = await purgeExpiredAudioAssets(options.prisma, options.storage);
    } catch (error) {
      options.onError?.("audio", error);
    }

    try {
      const deletionResult = await processStorageDeletionJobs(options.prisma as never, options.storage, {
        workerId: `retention-${process.pid}`,
      });
      result.deletedStorageObjects = deletionResult.completed;
      result.retriedStorageDeletions = deletionResult.retried;
    } catch (error) {
      options.onError?.("storage-deletions", error);
    }

    try {
      result.failedStorageDeletions = await options.prisma.storageDeletionJob.count({ where: { status: "FAILED" } });
    } catch (error) {
      options.onError?.("storage-deletions", error);
    }

    try {
      result.purgedStudentScoreLayers = await purgeExpiredStudentScoreLayers(options.prisma);
    } catch (error) {
      options.onError?.("student-score-layers", error);
    }

    try {
      result.purgedTeacherJournalEntries = await purgeExpiredTeacherLessonRecords(
        options.prisma,
        options.teacherJournalRetentionDays,
      );
    } catch (error) {
      options.onError?.("teacher-journal", error);
    }

    options.onCycle?.(result);
    if (options.signal.aborted) break;

    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        options.signal.removeEventListener("abort", finish);
        resolve();
      };
      if (options.signal.aborted) {
        resolve();
        return;
      }
      const timer = setTimeout(finish, options.intervalMs);
      options.signal.addEventListener("abort", finish, { once: true });
      if (options.signal.aborted) finish();
    });
  }
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  const storage = createConfiguredSourceStorage("AUDIO_STORAGE_DIR", ".pil-audio");
  const intervalMs = Number(process.env.RETENTION_INTERVAL_MS ?? 86_400_000);
  const teacherJournalRetentionDays = Number(process.env.TEACHER_JOURNAL_RETENTION_DAYS ?? 365);
  const controller = new AbortController();
  const startedAt = Date.now();
  const healthTimeoutMs = Math.max(60_000, Math.min(intervalMs * 2, 15 * 60_000));
  let cycleStartedAt: number | null = null;
  let lastSuccessfulCycleAt: number | null = null;
  let lastCycleSucceeded: boolean | null = null;
  const healthServer = startWorkerHealthServer({
    service: "pil-retention-worker",
    port: Number(process.env.WORKER_HEALTH_PORT ?? 8080),
    isHealthy: () => {
      if (lastCycleSucceeded === false) return false;
      if (cycleStartedAt !== null) return Date.now() - cycleStartedAt <= healthTimeoutMs;
      return lastSuccessfulCycleAt !== null
        ? Date.now() - lastSuccessfulCycleAt <= Math.max(60_000, intervalMs * 2)
        : Date.now() - startedAt <= 60_000;
    },
  });

  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => controller.abort());
  }

  console.info("PIL retention-worker startet.");
  try {
    await runRetentionLoop({
      prisma,
      storage,
      teacherJournalRetentionDays,
      intervalMs,
      signal: controller.signal,
      onCycleStart: () => { cycleStartedAt = Date.now(); },
      onCycle: (result) => {
        cycleStartedAt = null;
        lastCycleSucceeded = isRetentionCycleSuccessful(result);
        if (lastCycleSucceeded) lastSuccessfulCycleAt = Date.now();
        console.info("Retention-cycle afsluttet.", result);
      },
      onError: (scope, error) => console.error(`Retention ${scope}-oprydning fejlede:`, error),
    });
  } finally {
    await new Promise<void>((resolve, reject) => healthServer.close((error) => error ? reject(error) : resolve()));
    await prisma.$disconnect();
    console.info("PIL retention-worker stoppet.");
  }
}

if (process.argv[1]?.endsWith("retention-worker.js") || process.argv[1]?.endsWith("retention-worker.ts")) {
  await main();
}
