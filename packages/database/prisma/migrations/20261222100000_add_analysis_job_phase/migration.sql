-- CreateEnum
CREATE TYPE "AnalysisJobPhase" AS ENUM ('QUEUED', 'RUNNING', 'TRANSCRIBING', 'ALIGNING', 'ANALYZING', 'RETRYING', 'ABSTAINED', 'COMPLETED', 'FAILED');

-- AlterTable
ALTER TABLE "AudioAnalysisJob" ADD COLUMN "phase" "AnalysisJobPhase" NOT NULL DEFAULT 'QUEUED';

-- Backfill existing terminal/running jobs to their corresponding phase.
UPDATE "AudioAnalysisJob"
SET "phase" = CASE
  WHEN "status" = 'RUNNING' THEN 'RUNNING'::"AnalysisJobPhase"
  WHEN "status" = 'COMPLETED' THEN 'COMPLETED'::"AnalysisJobPhase"
  WHEN "status" = 'FAILED' THEN 'FAILED'::"AnalysisJobPhase"
  ELSE 'QUEUED'::"AnalysisJobPhase"
END;
