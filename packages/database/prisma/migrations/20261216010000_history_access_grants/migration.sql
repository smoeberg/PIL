-- Elevgodkendt adgang: en underviser kan få adgang til elevens tidligere
-- læringsdata, først når eleven har godkendt det (ADR 0007).
CREATE TYPE "AccessGrantStatus" AS ENUM ('PENDING', 'GRANTED', 'REVOKED');

CREATE TABLE "AccessGrant" (
  "id" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "teacherId" UUID NOT NULL,
  "status" "AccessGrantStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "AccessGrant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AccessGrant_studentId_teacherId_key" ON "AccessGrant"("studentId", "teacherId");
CREATE INDEX "AccessGrant_teacherId_status_idx" ON "AccessGrant"("teacherId", "status");
CREATE INDEX "AccessGrant_studentId_idx" ON "AccessGrant"("studentId");

ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AccessGrant" ADD CONSTRAINT "AccessGrant_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
