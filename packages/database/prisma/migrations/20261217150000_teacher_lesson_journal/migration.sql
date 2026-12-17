CREATE TABLE "TeacherLessonRecord" (
    "id" UUID NOT NULL,
    "relationshipId" UUID NOT NULL,
    "lessonDate" TIMESTAMP(3) NOT NULL,
    "summary" TEXT NOT NULL,
    "observations" TEXT NOT NULL DEFAULT '',
    "agreements" TEXT NOT NULL DEFAULT '',
    "nextSteps" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TeacherLessonRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TeacherLessonRecord_relationshipId_lessonDate_createdAt_idx"
    ON "TeacherLessonRecord"("relationshipId", "lessonDate", "createdAt");

ALTER TABLE "TeacherLessonRecord"
    ADD CONSTRAINT "TeacherLessonRecord_relationshipId_fkey"
    FOREIGN KEY ("relationshipId") REFERENCES "TeachingRelationship"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
