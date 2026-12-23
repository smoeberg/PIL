-- Track whether an audio asset has a file attached before it can enter analysis.
CREATE TYPE "AudioAssetStatus" AS ENUM ('DRAFT', 'UPLOADED');

ALTER TABLE "AudioAsset"
ADD COLUMN "status" "AudioAssetStatus" NOT NULL DEFAULT 'DRAFT';

UPDATE "AudioAsset"
SET "status" = 'UPLOADED'
WHERE "storageKey" IS NOT NULL;

CREATE INDEX "AudioAsset_status_idx" ON "AudioAsset"("status");
