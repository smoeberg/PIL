CREATE TYPE "UserRole" AS ENUM ('TEACHER', 'STUDENT', 'ORGANIZATION_ADMIN', 'PIL_ADMIN');
CREATE TYPE "RelationshipStatus" AS ENUM ('PENDING', 'ACTIVE', 'ENDED', 'REVOKED');

CREATE TABLE "User" (
  "id" UUID NOT NULL,
  "displayName" TEXT,
  "email" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ExternalIdentity" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "issuer" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExternalIdentity_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ExternalIdentity_issuer_subject_key" ON "ExternalIdentity"("issuer", "subject");
CREATE INDEX "ExternalIdentity_userId_idx" ON "ExternalIdentity"("userId");
ALTER TABLE "ExternalIdentity" ADD CONSTRAINT "ExternalIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Organization" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Membership" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "role" "UserRole" NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Membership_userId_organizationId_role_key" ON "Membership"("userId", "organizationId", "role");
CREATE INDEX "Membership_organizationId_role_idx" ON "Membership"("organizationId", "role");
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "TeachingRelationship" (
  "id" UUID NOT NULL,
  "teacherId" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "organizationId" UUID,
  "status" "RelationshipStatus" NOT NULL DEFAULT 'PENDING',
  "startsAt" TIMESTAMP(3),
  "endsAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TeachingRelationship_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TeachingRelationship_teacherId_status_idx" ON "TeachingRelationship"("teacherId", "status");
CREATE INDEX "TeachingRelationship_studentId_status_idx" ON "TeachingRelationship"("studentId", "status");
ALTER TABLE "TeachingRelationship" ADD CONSTRAINT "TeachingRelationship_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TeachingRelationship" ADD CONSTRAINT "TeachingRelationship_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TeachingRelationship" ADD CONSTRAINT "TeachingRelationship_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "Piece" (
  "id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "composer" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Piece_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PieceVersion" (
  "id" UUID NOT NULL,
  "pieceId" UUID NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "sourceKind" TEXT NOT NULL,
  "sourceRef" TEXT,
  "checksum" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PieceVersion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PieceVersion_pieceId_version_key" ON "PieceVersion"("pieceId", "version");
ALTER TABLE "PieceVersion" ADD CONSTRAINT "PieceVersion_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "Piece"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "Assignment" (
  "id" UUID NOT NULL,
  "relationshipId" UUID NOT NULL,
  "pieceVersionId" UUID NOT NULL,
  "createdById" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "instructions" TEXT,
  "dueAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_relationshipId_fkey" FOREIGN KEY ("relationshipId") REFERENCES "TeachingRelationship"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_pieceVersionId_fkey" FOREIGN KEY ("pieceVersionId") REFERENCES "PieceVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "AssignmentPassage" (
  "id" UUID NOT NULL,
  "assignmentId" UUID NOT NULL,
  "anchor" JSONB NOT NULL,
  "hand" TEXT,
  "tempoBpm" INTEGER,
  "instruction" TEXT,
  CONSTRAINT "AssignmentPassage_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "AssignmentPassage" ADD CONSTRAINT "AssignmentPassage_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PracticeStep" (
  "id" UUID NOT NULL,
  "assignmentId" UUID NOT NULL,
  "position" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "instruction" TEXT,
  "anchor" JSONB,
  CONSTRAINT "PracticeStep_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PracticeStep_assignmentId_position_key" ON "PracticeStep"("assignmentId", "position");
ALTER TABLE "PracticeStep" ADD CONSTRAINT "PracticeStep_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PracticeSession" (
  "id" UUID NOT NULL,
  "assignmentId" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "reflection" TEXT,
  CONSTRAINT "PracticeSession_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PracticeSession_studentId_startedAt_idx" ON "PracticeSession"("studentId", "startedAt");
ALTER TABLE "PracticeSession" ADD CONSTRAINT "PracticeSession_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticeSession" ADD CONSTRAINT "PracticeSession_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "StepProgress" (
  "id" UUID NOT NULL,
  "sessionId" UUID NOT NULL,
  "stepId" UUID NOT NULL,
  "completed" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StepProgress_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StepProgress_sessionId_stepId_key" ON "StepProgress"("sessionId", "stepId");
ALTER TABLE "StepProgress" ADD CONSTRAINT "StepProgress_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "PracticeSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StepProgress" ADD CONSTRAINT "StepProgress_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "PracticeStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AuditEvent" (
  "id" UUID NOT NULL,
  "actorId" UUID,
  "action" TEXT NOT NULL,
  "resource" TEXT NOT NULL,
  "resourceId" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "metadata" JSONB,
  CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditEvent_actorId_occurredAt_idx" ON "AuditEvent"("actorId", "occurredAt");
CREATE INDEX "AuditEvent_resource_resourceId_idx" ON "AuditEvent"("resource", "resourceId");
