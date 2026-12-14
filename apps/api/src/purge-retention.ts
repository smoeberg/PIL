import "./env.js";
import { PrismaClient } from "@pil/database";
import { createLocalSourceStorage } from "./source-storage.js";
import { purgeExpiredAudioAssets } from "./retention.js";

async function main() {
  const prisma = new PrismaClient();
  const storage = createLocalSourceStorage(process.env.AUDIO_STORAGE_DIR ?? ".pil-audio");
  try {
    const purged = await purgeExpiredAudioAssets(prisma, storage);
    console.log(`Retention gennemf\u00f8rt: ${purged} lydaktiver slettet.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
