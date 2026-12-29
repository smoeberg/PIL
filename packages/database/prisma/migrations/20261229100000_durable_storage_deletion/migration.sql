CREATE TYPE "StorageDeletionStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

CREATE TABLE "StorageDeletionJob" (
    "id" UUID NOT NULL,
    "storageKey" TEXT NOT NULL,
    "status" "StorageDeletionStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "lockedBy" TEXT,
    "lastError" TEXT,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StorageDeletionJob_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StorageDeletionJob_storageKey_key" ON "StorageDeletionJob"("storageKey");
CREATE INDEX "StorageDeletionJob_status_nextAttemptAt_createdAt_idx" ON "StorageDeletionJob"("status", "nextAttemptAt", "createdAt");
CREATE INDEX "StorageDeletionJob_status_leaseUntil_idx" ON "StorageDeletionJob"("status", "leaseUntil");
