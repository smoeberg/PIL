CREATE TABLE "StudentPersonalGoal" (
  "id" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "targetDate" DATE,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "StudentPersonalGoal_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StudentPersonalGoal_studentId_status_createdAt_idx"
  ON "StudentPersonalGoal"("studentId", "status", "createdAt");

CREATE TABLE "StudentPracticePreference" (
  "studentId" UUID NOT NULL,
  "minutesPerWeek" INTEGER NOT NULL,
  "preferredDays" JSONB NOT NULL DEFAULT '[]',
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "StudentPracticePreference_pkey" PRIMARY KEY ("studentId")
);

ALTER TABLE "StudentPersonalGoal"
  ADD CONSTRAINT "StudentPersonalGoal_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StudentPracticePreference"
  ADD CONSTRAINT "StudentPracticePreference_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "User"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
