ALTER TABLE "AudioAnalysisJob"
  ADD COLUMN "lastQueuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "lastStartedAt" TIMESTAMP(3),
  ADD COLUMN "finishedAt" TIMESTAMP(3);

UPDATE "AudioAnalysisJob"
SET "lastQueuedAt" = "createdAt";
