CREATE TABLE "TeacherNote" (
    "id" UUID NOT NULL,
    "teacherId" UUID NOT NULL,
    "relationshipId" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TeacherNote_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TeacherNote_teacherId_relationshipId_updatedAt_idx"
    ON "TeacherNote"("teacherId", "relationshipId", "updatedAt");

CREATE INDEX "TeacherNote_relationshipId_updatedAt_idx"
    ON "TeacherNote"("relationshipId", "updatedAt");

ALTER TABLE "TeacherNote"
    ADD CONSTRAINT "TeacherNote_teacherId_fkey"
    FOREIGN KEY ("teacherId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TeacherNote"
    ADD CONSTRAINT "TeacherNote_relationshipId_fkey"
    FOREIGN KEY ("relationshipId") REFERENCES "TeachingRelationship"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
