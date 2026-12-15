ALTER TYPE "InvitationEmailStatus" ADD VALUE IF NOT EXISTS 'QUEUED';

CREATE TYPE "InvitationOutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED');

CREATE TABLE "InvitationEmailOutbox" (
    "id" UUID NOT NULL,
    "relationshipId" UUID NOT NULL,
    "status" "InvitationOutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "lockedBy" TEXT,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "InvitationEmailOutbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InvitationEmailOutbox_relationshipId_key"
    ON "InvitationEmailOutbox"("relationshipId");
CREATE INDEX "InvitationEmailOutbox_status_nextAttemptAt_createdAt_idx"
    ON "InvitationEmailOutbox"("status", "nextAttemptAt", "createdAt");
CREATE INDEX "InvitationEmailOutbox_status_leaseUntil_idx"
    ON "InvitationEmailOutbox"("status", "leaseUntil");

ALTER TABLE "InvitationEmailOutbox"
    ADD CONSTRAINT "InvitationEmailOutbox_relationshipId_fkey"
    FOREIGN KEY ("relationshipId") REFERENCES "TeachingRelationship"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
