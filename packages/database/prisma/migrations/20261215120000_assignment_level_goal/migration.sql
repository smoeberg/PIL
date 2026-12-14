-- Lektier kobles til et l\u00e6ringsm\u00e5l fra elevens aktuelle eller n\u00e6ste niveau.
ALTER TABLE "Assignment" ADD COLUMN "levelGoalId" UUID;
CREATE INDEX "Assignment_levelGoalId_idx" ON "Assignment"("levelGoalId");
ALTER TABLE "Assignment" ADD CONSTRAINT "Assignment_levelGoalId_fkey" FOREIGN KEY ("levelGoalId") REFERENCES "LevelGoal"("id") ON DELETE SET NULL ON UPDATE CASCADE;
