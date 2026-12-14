-- Højst én aktiv undervisningsrelation pr. elev.
-- Det delvist unikke indeks kan ikke udtrykkes i Prisma-schemat og bevares via denne migration.
CREATE UNIQUE INDEX "TeachingRelationship_one_active_per_student"
  ON "TeachingRelationship"("studentId")
  WHERE "status" = 'ACTIVE';
