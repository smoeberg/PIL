-- A recording may have at most one queued or running analysis.
-- Terminal jobs remain in the history and do not block a later retry.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "AudioAnalysisJob"
    WHERE "status" IN ('PENDING', 'RUNNING')
    GROUP BY "audioAssetId"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot enforce one active analysis job per recording: duplicate active jobs already exist';
  END IF;
END $$;

CREATE UNIQUE INDEX "AudioAnalysisJob_one_active_per_audio_asset_idx"
  ON "AudioAnalysisJob" ("audioAssetId")
  WHERE "status" IN ('PENDING', 'RUNNING');
