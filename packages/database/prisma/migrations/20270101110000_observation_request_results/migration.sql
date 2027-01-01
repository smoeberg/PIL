-- Persist the exact result set for each idempotent observation write.
-- Existing request rows cannot be reconstructed safely, so legacy hashes remain NULL
-- and are rejected on replay rather than returning an ambiguous observation set.
ALTER TABLE "AnalysisObservationRequest"
  ADD COLUMN "payloadHash" TEXT,
  ADD COLUMN "observationIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
