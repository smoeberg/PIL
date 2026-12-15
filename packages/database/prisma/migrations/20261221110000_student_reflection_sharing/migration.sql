ALTER TABLE "PracticeSession"
    ADD COLUMN "reflectionSharedWithRelationshipId" UUID;

CREATE INDEX "PracticeSession_reflectionSharedWithRelationshipId_idx"
    ON "PracticeSession"("reflectionSharedWithRelationshipId");

ALTER TABLE "PracticeSession"
    ADD CONSTRAINT "PracticeSession_reflectionSharedWithRelationshipId_fkey"
    FOREIGN KEY ("reflectionSharedWithRelationshipId")
    REFERENCES "TeachingRelationship"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
