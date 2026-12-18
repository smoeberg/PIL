-- CreateEnum
CREATE TYPE "ScheduledLessonStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "ScheduledLesson" (
    "id" UUID NOT NULL,
    "relationshipId" UUID NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "timeZone" TEXT NOT NULL,
    "status" "ScheduledLessonStatus" NOT NULL DEFAULT 'SCHEDULED',
    "title" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ScheduledLesson_pkey" PRIMARY KEY ("id")
);

-- AddColumn
ALTER TABLE "Assignment" ADD COLUMN "lessonId" UUID;

-- CreateIndex
CREATE INDEX "ScheduledLesson_relationshipId_startsAt_idx" ON "ScheduledLesson"("relationshipId", "startsAt");
CREATE INDEX "ScheduledLesson_status_startsAt_idx" ON "ScheduledLesson"("status", "startsAt");
CREATE INDEX "Assignment_lessonId_idx" ON "Assignment"("lessonId");

-- AddForeignKey
ALTER TABLE "ScheduledLesson" ADD CONSTRAINT "ScheduledLesson_relationshipId_fkey"
FOREIGN KEY ("relationshipId") REFERENCES "TeachingRelationship"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_lessonId_fkey"
FOREIGN KEY ("lessonId") REFERENCES "ScheduledLesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;
