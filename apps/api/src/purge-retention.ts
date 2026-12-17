import "./env.js";
import { PrismaClient } from "@pil/database";
import { createConfiguredSourceStorage } from "./storage-factory.js";
import { purgeExpiredAudioAssets, purgeExpiredStudentScoreLayers, purgeExpiredTeacherLessonRecords } from "./retention.js";

async function main() {
  const prisma = new PrismaClient();
  const storage = createConfiguredSourceStorage("AUDIO_STORAGE_DIR", ".pil-audio");
  const teacherJournalRetentionDays = Number(process.env.TEACHER_JOURNAL_RETENTION_DAYS ?? 365);
  try {
    const purgedAudio = await purgeExpiredAudioAssets(prisma, storage);
    const purgedLayers = await purgeExpiredStudentScoreLayers(prisma);
    const purgedJournalEntries = await purgeExpiredTeacherLessonRecords(prisma, teacherJournalRetentionDays);
    console.log(`Retention gennemført: ${purgedAudio} lydaktiver, ${purgedLayers} elevlag og ${purgedJournalEntries} journalposter slettet.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
