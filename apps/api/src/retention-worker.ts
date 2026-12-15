import "dotenv/config";
import { PrismaClient } from "@pil/database";
import { startWorkerHealthServer } from "./worker-health.js";
import { createLocalSourceStorage } from "./source-storage.js";
import { purgeExpiredAudioAssets, purgeExpiredStudentScoreLayers } from "./retention.js";

type RetentionPrisma =
  Parameters<typeof purgeExpiredAudioAssets>[0] &
  Parameters<typeof purgeExpiredStudentScoreLayers>[0];

export type RetentionCycleResult = {
  purgedAudioAssets: number | null;
  purgedStudentScoreLayers: number | null;
};

/**
 * Runs the existing retention operations immediately and then on a fixed
 * interval. Audio and score-layer cleanup are isolated so a failure in one
 * does not prevent the other from running.
 */
export async function runRetentionLoop(options: {
  prisma: RetentionPrisma;
  storage: Parameters<typeof purgeExpiredAudioAssets>[1];
  intervalMs: number;
  signal: AbortSignal;
  onCycleStart?: () => void;
  onCycle?: (result: RetentionCycleResult) => void;
  onError?: (scope: "audio" | "student-score-layers", error: unknown) => void;
}): Promise<void> {
  if (!Number.isSafeInteger(options.intervalMs) || options.intervalMs < 1_000) {
    throw new Error("RETENTION_INTERVAL_MS skal være et heltal på mindst 1000 ms.");
  }

  while (!options.signal.aborted) {
    options.onCycleStart?.();
    const result: RetentionCycleResult = {
      purgedAudioAssets: null,
      purgedStudentScoreLayers: null,
    };

    try {
      result.purgedAudioAssets = await purgeExpiredAudioAssets(options.prisma, options.storage);
    } catch (error) {
      options.onError?.("audio", error);
    }

    try {
      result.purgedStudentScoreLayers = await purgeExpiredStudentScoreLayers(options.prisma);
    } catch (error) {
      options.onError?.("student-score-layers", error);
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
  const storage = createLocalSourceStorage(process.env.AUDIO_STORAGE_DIR ?? ".pil-audio");
  const intervalMs = Number(process.env.RETENTION_INTERVAL_MS ?? 86_400_000);
  const controller = new AbortController();
  const startedAt = Date.now();
  const healthTimeoutMs = Math.max(60_000, Math.min(intervalMs * 2, 15 * 60_000));
  let cycleStartedAt: number | null = null;
  let lastSuccessfulCycleAt: number | null = null;
  const healthServer = startWorkerHealthServer({
    service: "pil-retention-worker",
    port: Number(process.env.WORKER_HEALTH_PORT ?? 8080),
    isHealthy: () => {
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
      intervalMs,
      signal: controller.signal,
      onCycleStart: () => { cycleStartedAt = Date.now(); },
      onCycle: (result) => {
        cycleStartedAt = null;
        if (result.purgedAudioAssets !== null && result.purgedStudentScoreLayers !== null) {
          lastSuccessfulCycleAt = Date.now();
        }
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
