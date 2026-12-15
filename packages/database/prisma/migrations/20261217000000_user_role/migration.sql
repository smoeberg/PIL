-- Brugerens rolle adskilles fra undervisningsrelationen (ADR 0007):
-- en underviser er underviser, også før vedkommende har sin første elev.
ALTER TABLE "User" ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'STUDENT';

-- Backfill: brugere der underviser (eller har undervist) bliver TEACHER.
UPDATE "User" SET "role" = 'TEACHER' WHERE "id" IN (SELECT "teacherId" FROM "TeachingRelationship");

CREATE INDEX "User_role_idx" ON "User"("role");
