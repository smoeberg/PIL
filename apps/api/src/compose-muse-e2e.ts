import { PrismaClient } from "@pil/database";
import { createConfiguredSourceStorage } from "./storage-factory.js";

const ids = {
  teacher: "b1818181-1818-4181-8181-181818181818",
  student: "b2828282-2828-4282-8282-282828282828",
  relationship: "b3838383-3838-4383-8383-383838383838",
  piece: "b4848484-4848-4484-8484-484848484848",
  pieceVersion: "b5858585-5858-4585-8585-585858585858",
  assignment: "b6868686-6868-4686-8686-686868686868",
  asset: "b7878787-7878-4787-8787-787878787878",
  job: "b8888888-8888-4888-8888-888888888888",
};
const prisma = new PrismaClient();
const storage = createConfiguredSourceStorage("AUDIO_STORAGE_DIR", ".pil-audio");

function wavFixture(): Buffer {
  const sampleRate = 16000;
  const samples = sampleRate;
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i += 1) {
    const sample = Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 5000);
    data.writeInt16LE(sample, i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

async function cleanup() {
  const asset = await prisma.audioAsset.findUnique({ where: { id: ids.asset } });
  if (asset?.storageKey) await storage.remove(asset.storageKey).catch(() => undefined);
  await prisma.audioAsset.deleteMany({ where: { id: ids.asset } });
  await prisma.assignment.deleteMany({ where: { id: ids.assignment } });
  await prisma.teachingRelationship.deleteMany({ where: { id: ids.relationship } });
  await prisma.piece.deleteMany({ where: { id: ids.piece } });
  await prisma.user.deleteMany({ where: { id: { in: [ids.teacher, ids.student] } } });
}

async function seed() {
  await cleanup();
  await prisma.user.create({ data: { id: ids.teacher, displayName: "Compose E2E teacher", email: "compose-e2e-teacher@pil.invalid", role: "TEACHER" } });
  await prisma.user.create({ data: { id: ids.student, displayName: "Compose E2E student", email: "compose-e2e-student@pil.invalid", role: "STUDENT" } });
  await prisma.teachingRelationship.create({
    data: { id: ids.relationship, teacherId: ids.teacher, studentId: ids.student, status: "ACTIVE" },
  });
  await prisma.piece.create({
    data: {
      id: ids.piece,
      title: "Compose Muse abstention fixture",
      createdById: ids.teacher,
      versions: { create: { id: ids.pieceVersion, version: 1, sourceKind: "MUSICXML" } },
    },
  });
  await prisma.musicStructure.create({
    data: {
      pieceVersionId: ids.pieceVersion,
      measures: [{ id: "compose-e2e-measure-1", partId: "P1", index: 0 }],
      events: [],
    },
  });
  await prisma.assignment.create({
    data: {
      id: ids.assignment,
      relationshipId: ids.relationship,
      pieceVersionId: ids.pieceVersion,
      createdById: ids.teacher,
      title: "Compose Muse abstention assignment",
      scoreLayers: {
        create: {
          kind: "STUDENT",
          basePieceVersionId: ids.pieceVersion,
          createdById: ids.student,
          revisions: {
            create: {
              revision: 1,
              content: { schema: "pil.score-layer-content", version: 1, entries: [] },
              createdById: ids.student,
            },
          },
        },
      },
    },
  });
  const revision = await prisma.scoreLayerRevision.findFirstOrThrow({
    where: { layer: { assignmentId: ids.assignment, kind: "STUDENT" }, revision: 1 },
  });
  const stored = await storage.put(wavFixture());
  await prisma.audioAsset.create({
    data: {
      id: ids.asset,
      kind: "STUDENT_RECORDING",
      uploaderId: ids.student,
      assignmentId: ids.assignment,
      pieceVersionId: ids.pieceVersion,
      format: "audio/wav",
      storageKey: stored.key,
      checksum: stored.checksum,
      sharingScope: "ASSIGNMENT",
    },
  });
  await prisma.audioAnalysisJob.create({
    data: {
      id: ids.job,
      audioAssetId: ids.asset,
      basePieceVersionId: ids.pieceVersion,
      studentScoreLayerRevisionId: revision.id,
      engineName: "Muse",
      engineVersion: "compose-e2e-fixture",
    },
  });
  console.log(`Seeded synthetic Muse job ${ids.job}`);
}

async function waitForCompletion() {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const job = await prisma.audioAnalysisJob.findUnique({ where: { id: ids.job } });
    if (job?.status === "COMPLETED") {
      const [observations, interpretations, audit, transkun, pm2s] = await Promise.all([
        prisma.analysisObservation.count({ where: { jobId: ids.job } }),
        prisma.aIInterpretation.count({ where: { jobId: ids.job } }),
        prisma.auditEvent.findFirst({ where: { action: "analysis_job.completed", resourceId: ids.job } }),
        fetch("http://muse-e2e-transkun:8000/metrics").then((r) => r.json() as Promise<{ requests: number }>),
        fetch("http://muse-e2e-pm2s:8000/metrics").then((r) => r.json() as Promise<{ requests: number }>),
      ]);
      if (!audit) throw new Error("Missing analysis_job.completed audit event.");
      if (observations !== 0 || interpretations !== 0) {
        throw new Error(`Abstention violated: observations=${observations}, interpretations=${interpretations}`);
      }
      if (transkun.requests < 1 || pm2s.requests < 1) {
        throw new Error(`Worker did not call both runtime containers: Transkun=${transkun.requests}, PM2S=${pm2s.requests}`);
      }
      if (job.attempts !== 1 || job.leaseUntil !== null) {
        throw new Error(`Unexpected final job lease/attempt state: attempts=${job.attempts}, leaseUntil=${job.leaseUntil}`);
      }
      console.log("COMPOSE_MUSE_E2E_PASS", JSON.stringify({
        jobId: ids.job,
        status: job.status,
        attempts: job.attempts,
        transkunRequests: transkun.requests,
        pm2sRequests: pm2s.requests,
        observations,
        interpretations,
        audit: audit.action,
      }));
      return;
    }
    if (job?.status === "FAILED") throw new Error(`Muse worker failed job: ${job.error}`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("Timed out waiting for the real Compose worker to complete the synthetic job.");
}

const mode = process.argv[2];
try {
  if (mode === "seed") await seed();
  else if (mode === "wait") await waitForCompletion();
  else if (mode === "cleanup") await cleanup();
  else throw new Error("Usage: compose-muse-e2e.ts seed|wait|cleanup");
} finally {
  await prisma.$disconnect();
}
