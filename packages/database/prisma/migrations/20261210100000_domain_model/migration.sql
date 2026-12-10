-- CreateEnum
CREATE TYPE "SourceAssetKind" AS ENUM ('MUSICXML', 'MXL', 'PDF', 'EXTERNAL_REF');

-- CreateEnum
CREATE TYPE "RightsStatus" AS ENUM ('UNKNOWN', 'OWN_WORK', 'LICENSED', 'THIRD_PARTY');

-- CreateEnum
CREATE TYPE "AudioAssetKind" AS ENUM ('REFERENCE', 'STUDENT_RECORDING');

-- CreateEnum
CREATE TYPE "AudioSharingScope" AS ENUM ('PRIVATE', 'TEACHER', 'ASSIGNMENT');

-- CreateEnum
CREATE TYPE "AnalysisJobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "InterpretationStatus" AS ENUM ('SUGGESTED', 'ACCEPTED', 'ADJUSTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "KnowledgeStatus" AS ENUM ('DRAFT', 'UNDER_REVIEW', 'APPROVED', 'RETIRED');

-- CreateEnum
CREATE TYPE "FeedbackSource" AS ENUM ('TEACHER', 'AI_SUGGESTION');

-- CreateEnum
CREATE TYPE "FeedbackStatus" AS ENUM ('DRAFT', 'SHARED', 'ACKNOWLEDGED');

-- CreateTable
CREATE TABLE "SourceAsset" (
    "id" UUID NOT NULL,
    "pieceVersionId" UUID NOT NULL,
    "kind" "SourceAssetKind" NOT NULL,
    "storageKey" TEXT,
    "sourceRef" TEXT,
    "checksum" TEXT,
    "rightsStatus" "RightsStatus" NOT NULL DEFAULT 'UNKNOWN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SourceAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MusicStructure" (
    "id" UUID NOT NULL,
    "pieceVersionId" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "measures" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MusicStructure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentNote" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "assignmentId" UUID,
    "anchor" JSONB,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AudioAsset" (
    "id" UUID NOT NULL,
    "kind" "AudioAssetKind" NOT NULL,
    "uploaderId" UUID NOT NULL,
    "assignmentId" UUID,
    "pieceVersionId" UUID,
    "anchor" JSONB,
    "format" TEXT NOT NULL,
    "durationSec" INTEGER,
    "checksum" TEXT,
    "storageKey" TEXT,
    "provenance" TEXT,
    "rightsStatus" "RightsStatus" NOT NULL DEFAULT 'UNKNOWN',
    "sharingScope" "AudioSharingScope" NOT NULL DEFAULT 'PRIVATE',
    "retentionUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AudioAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AudioAnalysisJob" (
    "id" UUID NOT NULL,
    "audioAssetId" UUID NOT NULL,
    "engineName" TEXT,
    "engineVersion" TEXT,
    "status" "AnalysisJobStatus" NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AudioAnalysisJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalysisObservation" (
    "id" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "anchor" JSONB,
    "confidence" DOUBLE PRECISION,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalysisObservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIInterpretation" (
    "id" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "modelVersion" TEXT,
    "promptVersion" TEXT,
    "suggestion" TEXT NOT NULL,
    "status" "InterpretationStatus" NOT NULL DEFAULT 'SUGGESTED',
    "confidence" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIInterpretation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmpiricalEvent" (
    "id" UUID NOT NULL,
    "studentRef" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "context" JSONB,
    "sourceRef" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "interpretationId" UUID,

    CONSTRAINT "EmpiricalEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningOutcome" (
    "id" UUID NOT NULL,
    "eventId" UUID NOT NULL,
    "evaluationMethod" TEXT NOT NULL,
    "measuredValue" JSONB,
    "measuredAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LearningOutcome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmpiricalKnowledge" (
    "id" UUID NOT NULL,
    "pattern" TEXT NOT NULL,
    "sourceSummary" JSONB,
    "evidenceStrength" TEXT,
    "status" "KnowledgeStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmpiricalKnowledge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Feedback" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "assignmentId" UUID,
    "createdById" UUID NOT NULL,
    "source" "FeedbackSource" NOT NULL DEFAULT 'TEACHER',
    "content" TEXT NOT NULL,
    "status" "FeedbackStatus" NOT NULL DEFAULT 'SHARED',
    "interpretationId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_AIInterpretationToAnalysisObservation" (
    "A" UUID NOT NULL,
    "B" UUID NOT NULL,

    CONSTRAINT "_AIInterpretationToAnalysisObservation_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "SourceAsset_pieceVersionId_idx" ON "SourceAsset"("pieceVersionId");

-- CreateIndex
CREATE UNIQUE INDEX "MusicStructure_pieceVersionId_key" ON "MusicStructure"("pieceVersionId");

-- CreateIndex
CREATE INDEX "StudentNote_studentId_updatedAt_idx" ON "StudentNote"("studentId", "updatedAt");

-- CreateIndex
CREATE INDEX "AudioAsset_uploaderId_kind_idx" ON "AudioAsset"("uploaderId", "kind");

-- CreateIndex
CREATE INDEX "AudioAsset_assignmentId_idx" ON "AudioAsset"("assignmentId");

-- CreateIndex
CREATE INDEX "AudioAnalysisJob_audioAssetId_status_idx" ON "AudioAnalysisJob"("audioAssetId", "status");

-- CreateIndex
CREATE INDEX "AnalysisObservation_jobId_idx" ON "AnalysisObservation"("jobId");

-- CreateIndex
CREATE INDEX "AIInterpretation_jobId_status_idx" ON "AIInterpretation"("jobId", "status");

-- CreateIndex
CREATE INDEX "EmpiricalEvent_studentRef_occurredAt_idx" ON "EmpiricalEvent"("studentRef", "occurredAt");

-- CreateIndex
CREATE INDEX "LearningOutcome_eventId_idx" ON "LearningOutcome"("eventId");

-- CreateIndex
CREATE INDEX "EmpiricalKnowledge_status_idx" ON "EmpiricalKnowledge"("status");

-- CreateIndex
CREATE INDEX "Feedback_studentId_createdAt_idx" ON "Feedback"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "_AIInterpretationToAnalysisObservation_B_index" ON "_AIInterpretationToAnalysisObservation"("B");

-- AddForeignKey
ALTER TABLE "SourceAsset" ADD CONSTRAINT "SourceAsset_pieceVersionId_fkey" FOREIGN KEY ("pieceVersionId") REFERENCES "PieceVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MusicStructure" ADD CONSTRAINT "MusicStructure_pieceVersionId_fkey" FOREIGN KEY ("pieceVersionId") REFERENCES "PieceVersion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentNote" ADD CONSTRAINT "StudentNote_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentNote" ADD CONSTRAINT "StudentNote_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AudioAsset" ADD CONSTRAINT "AudioAsset_uploaderId_fkey" FOREIGN KEY ("uploaderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AudioAsset" ADD CONSTRAINT "AudioAsset_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AudioAsset" ADD CONSTRAINT "AudioAsset_pieceVersionId_fkey" FOREIGN KEY ("pieceVersionId") REFERENCES "PieceVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AudioAnalysisJob" ADD CONSTRAINT "AudioAnalysisJob_audioAssetId_fkey" FOREIGN KEY ("audioAssetId") REFERENCES "AudioAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalysisObservation" ADD CONSTRAINT "AnalysisObservation_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "AudioAnalysisJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIInterpretation" ADD CONSTRAINT "AIInterpretation_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "AudioAnalysisJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmpiricalEvent" ADD CONSTRAINT "EmpiricalEvent_interpretationId_fkey" FOREIGN KEY ("interpretationId") REFERENCES "AIInterpretation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningOutcome" ADD CONSTRAINT "LearningOutcome_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "EmpiricalEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_interpretationId_fkey" FOREIGN KEY ("interpretationId") REFERENCES "AIInterpretation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AIInterpretationToAnalysisObservation" ADD CONSTRAINT "_AIInterpretationToAnalysisObservation_A_fkey" FOREIGN KEY ("A") REFERENCES "AIInterpretation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_AIInterpretationToAnalysisObservation" ADD CONSTRAINT "_AIInterpretationToAnalysisObservation_B_fkey" FOREIGN KEY ("B") REFERENCES "AnalysisObservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

