-- Katalogtabellerne fra grundmigrationen erstattes af progressionsmodellens katalog.
DROP TABLE "LevelGoal";
DROP TABLE "LevelArea";
DROP TABLE "PianoLevel";

CREATE TYPE "ProgressStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'ACHIEVED');
CREATE TYPE "EvidenceType" AS ENUM ('RECORDING', 'PRACTICE_SESSION', 'STUDENT_RESPONSE', 'MUSIC_OBSERVATION', 'TEACHER_NOTE');
CREATE TYPE "AiRecommendationStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'ACHIEVED', 'NEEDS_REVIEW');
CREATE TYPE "TeacherDecisionType" AS ENUM ('APPROVE_GOAL', 'REJECT_AI_SUGGESTION', 'REQUEST_MORE_EVIDENCE', 'SET_GOAL_STATUS', 'ADVANCE_LEVEL');

CREATE TABLE "PianoLevel" (
  "id" UUID NOT NULL,
  "number" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  CONSTRAINT "PianoLevel_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PianoLevel_number_key" ON "PianoLevel"("number");

CREATE TABLE "LevelArea" (
  "id" UUID NOT NULL,
  "levelId" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  CONSTRAINT "LevelArea_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LevelArea_levelId_code_key" ON "LevelArea"("levelId", "code");
CREATE UNIQUE INDEX "LevelArea_levelId_position_key" ON "LevelArea"("levelId", "position");
ALTER TABLE "LevelArea" ADD CONSTRAINT "LevelArea_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "PianoLevel"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "LevelGoal" (
  "id" UUID NOT NULL,
  "areaId" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "position" INTEGER NOT NULL,
  CONSTRAINT "LevelGoal_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LevelGoal_areaId_code_key" ON "LevelGoal"("areaId", "code");
CREATE UNIQUE INDEX "LevelGoal_areaId_position_key" ON "LevelGoal"("areaId", "position");
ALTER TABLE "LevelGoal" ADD CONSTRAINT "LevelGoal_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "LevelArea"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "StudentLevelProfile" (
  "id" UUID NOT NULL,
  "relationshipId" UUID NOT NULL,
  "currentLevelId" UUID NOT NULL,
  "targetLevelId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudentLevelProfile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StudentLevelProfile_relationshipId_key" ON "StudentLevelProfile"("relationshipId");
CREATE INDEX "StudentLevelProfile_currentLevelId_targetLevelId_idx" ON "StudentLevelProfile"("currentLevelId", "targetLevelId");
ALTER TABLE "StudentLevelProfile" ADD CONSTRAINT "StudentLevelProfile_relationshipId_fkey" FOREIGN KEY ("relationshipId") REFERENCES "TeachingRelationship"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentLevelProfile" ADD CONSTRAINT "StudentLevelProfile_currentLevelId_fkey" FOREIGN KEY ("currentLevelId") REFERENCES "PianoLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StudentLevelProfile" ADD CONSTRAINT "StudentLevelProfile_targetLevelId_fkey" FOREIGN KEY ("targetLevelId") REFERENCES "PianoLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "StudentAreaProgress" (
  "id" UUID NOT NULL,
  "profileId" UUID NOT NULL,
  "areaId" UUID NOT NULL,
  "goalId" UUID NOT NULL,
  "status" "ProgressStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "teacherNote" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudentAreaProgress_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StudentAreaProgress_profileId_goalId_key" ON "StudentAreaProgress"("profileId", "goalId");
CREATE INDEX "StudentAreaProgress_profileId_status_idx" ON "StudentAreaProgress"("profileId", "status");
ALTER TABLE "StudentAreaProgress" ADD CONSTRAINT "StudentAreaProgress_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StudentLevelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentAreaProgress" ADD CONSTRAINT "StudentAreaProgress_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "LevelArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StudentAreaProgress" ADD CONSTRAINT "StudentAreaProgress_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "LevelGoal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ProgressEvidence" (
  "id" UUID NOT NULL,
  "profileId" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "goalId" UUID,
  "type" "EvidenceType" NOT NULL,
  "storageKey" TEXT,
  "sourceRef" TEXT,
  "description" TEXT,
  "metadata" JSONB,
  "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProgressEvidence_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ProgressEvidence_profileId_capturedAt_idx" ON "ProgressEvidence"("profileId", "capturedAt");
CREATE INDEX "ProgressEvidence_studentId_type_idx" ON "ProgressEvidence"("studentId", "type");
ALTER TABLE "ProgressEvidence" ADD CONSTRAINT "ProgressEvidence_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StudentLevelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProgressEvidence" ADD CONSTRAINT "ProgressEvidence_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProgressEvidence" ADD CONSTRAINT "ProgressEvidence_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "LevelGoal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AiProgressAssessment" (
  "id" UUID NOT NULL,
  "profileId" UUID NOT NULL,
  "goalId" UUID NOT NULL,
  "actorId" UUID,
  "recommendation" "AiRecommendationStatus" NOT NULL,
  "confidence" DOUBLE PRECISION,
  "rationale" TEXT NOT NULL,
  "uncertainty" TEXT,
  "provider" TEXT NOT NULL,
  "modelVersion" TEXT,
  "promptVersion" TEXT,
  "pipelineVersion" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AiProgressAssessment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AiProgressAssessment_profileId_createdAt_idx" ON "AiProgressAssessment"("profileId", "createdAt");
CREATE INDEX "AiProgressAssessment_goalId_createdAt_idx" ON "AiProgressAssessment"("goalId", "createdAt");
ALTER TABLE "AiProgressAssessment" ADD CONSTRAINT "AiProgressAssessment_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StudentLevelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AiProgressAssessment" ADD CONSTRAINT "AiProgressAssessment_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "LevelGoal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AiProgressAssessment" ADD CONSTRAINT "AiProgressAssessment_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AIProgressEvidence" (
  "assessmentId" UUID NOT NULL,
  "evidenceId" UUID NOT NULL,
  CONSTRAINT "AIProgressEvidence_pkey" PRIMARY KEY ("assessmentId", "evidenceId")
);
ALTER TABLE "AIProgressEvidence" ADD CONSTRAINT "AIProgressEvidence_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "AiProgressAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AIProgressEvidence" ADD CONSTRAINT "AIProgressEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "ProgressEvidence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TeacherProgressDecision" (
  "id" UUID NOT NULL,
  "profileId" UUID NOT NULL,
  "goalId" UUID,
  "assessmentId" UUID,
  "teacherId" UUID NOT NULL,
  "decision" "TeacherDecisionType" NOT NULL,
  "approvedStatus" "ProgressStatus",
  "fromLevelId" UUID,
  "toLevelId" UUID,
  "reason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TeacherProgressDecision_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TeacherProgressDecision_profileId_createdAt_idx" ON "TeacherProgressDecision"("profileId", "createdAt");
CREATE INDEX "TeacherProgressDecision_teacherId_createdAt_idx" ON "TeacherProgressDecision"("teacherId", "createdAt");
CREATE INDEX "TeacherProgressDecision_goalId_createdAt_idx" ON "TeacherProgressDecision"("goalId", "createdAt");
ALTER TABLE "TeacherProgressDecision" ADD CONSTRAINT "TeacherProgressDecision_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "StudentLevelProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeacherProgressDecision" ADD CONSTRAINT "TeacherProgressDecision_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "LevelGoal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TeacherProgressDecision" ADD CONSTRAINT "TeacherProgressDecision_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "AiProgressAssessment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TeacherProgressDecision" ADD CONSTRAINT "TeacherProgressDecision_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "TeacherDecisionEvidence" (
  "decisionId" UUID NOT NULL,
  "evidenceId" UUID NOT NULL,
  CONSTRAINT "TeacherDecisionEvidence_pkey" PRIMARY KEY ("decisionId", "evidenceId")
);
ALTER TABLE "TeacherDecisionEvidence" ADD CONSTRAINT "TeacherDecisionEvidence_decisionId_fkey" FOREIGN KEY ("decisionId") REFERENCES "TeacherProgressDecision"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeacherDecisionEvidence" ADD CONSTRAINT "TeacherDecisionEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "ProgressEvidence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TeacherProgressDecision" ADD CONSTRAINT "TeacherProgressDecision_fromLevelId_fkey" FOREIGN KEY ("fromLevelId") REFERENCES "PianoLevel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TeacherProgressDecision" ADD CONSTRAINT "TeacherProgressDecision_toLevelId_fkey" FOREIGN KEY ("toLevelId") REFERENCES "PianoLevel"("id") ON DELETE SET NULL ON UPDATE CASCADE;
