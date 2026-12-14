-- Elevens læringsprofil gøres permanent: den kobles til brugeridentiteten
-- i stedet for undervisningsrelationen, så et underviserskifte aldrig
-- nulstiller progression eller dokumenteret empiri (ADR 0007).
ALTER TABLE "StudentLevelProfile" ADD COLUMN "studentId" UUID;

UPDATE "StudentLevelProfile" p
SET "studentId" = r."studentId"
FROM "TeachingRelationship" r
WHERE p."relationshipId" = r."id";

DELETE FROM "StudentLevelProfile" p
USING "StudentLevelProfile" q
WHERE p."id" <> q."id"
  AND p."studentId" = q."studentId"
  AND (p."updatedAt" < q."updatedAt" OR (p."updatedAt" = q."updatedAt" AND p."id" < q."id"));

ALTER TABLE "StudentLevelProfile" ALTER COLUMN "studentId" SET NOT NULL;
CREATE UNIQUE INDEX "StudentLevelProfile_studentId_key" ON "StudentLevelProfile"("studentId");
ALTER TABLE "StudentLevelProfile" ADD CONSTRAINT "StudentLevelProfile_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DROP INDEX "StudentLevelProfile_relationshipId_key";
ALTER TABLE "StudentLevelProfile" DROP COLUMN "relationshipId";
