-- CreateTable
CREATE TABLE "AnalysisObservationRequest" (
    "id" UUID NOT NULL,
    "jobId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnalysisObservationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AnalysisObservationRequest_jobId_key_key" ON "AnalysisObservationRequest"("jobId", "key");

-- CreateIndex
CREATE INDEX "AnalysisObservationRequest_jobId_createdAt_idx" ON "AnalysisObservationRequest"("jobId", "createdAt");

-- AddForeignKey
ALTER TABLE "AnalysisObservationRequest" ADD CONSTRAINT "AnalysisObservationRequest_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "AudioAnalysisJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;
