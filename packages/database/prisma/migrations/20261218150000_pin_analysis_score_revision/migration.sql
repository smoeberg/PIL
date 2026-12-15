ALTER TABLE "AudioAnalysisJob"
ADD COLUMN "basePieceVersionId" UUID,
ADD COLUMN "studentScoreLayerRevisionId" UUID;

CREATE INDEX "AudioAnalysisJob_basePieceVersionId_idx"
ON "AudioAnalysisJob"("basePieceVersionId");

CREATE INDEX "AudioAnalysisJob_studentScoreLayerRevisionId_idx"
ON "AudioAnalysisJob"("studentScoreLayerRevisionId");

ALTER TABLE "AudioAnalysisJob"
ADD CONSTRAINT "AudioAnalysisJob_basePieceVersionId_fkey"
FOREIGN KEY ("basePieceVersionId") REFERENCES "PieceVersion"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AudioAnalysisJob"
ADD CONSTRAINT "AudioAnalysisJob_studentScoreLayerRevisionId_fkey"
FOREIGN KEY ("studentScoreLayerRevisionId") REFERENCES "ScoreLayerRevision"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;
