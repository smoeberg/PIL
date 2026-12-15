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
