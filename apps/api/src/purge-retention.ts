import "./env.js";
import { PrismaClient } from "@pil/database";
import { createLocalSourceStorage } from "./source-storage.js";
import { purgeExpiredAudioAssets, purgeExpiredStudentScoreLayers } from "./retention.js";

async function main() {
  const prisma = new PrismaClient();
  const storage = createLocalSourceStorage(process.env.AUDIO_STORAGE_DIR ?? ".pil-audio");
  try {
    const purgedAudio = await purgeExpiredAudioAssets(prisma, storage);
    const purgedLayers = await purgeExpiredStudentScoreLayers(prisma);
    console.log(`Retention gennemført: ${purgedAudio} lydaktiver og ${purgedLayers} elevlag slettet.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
