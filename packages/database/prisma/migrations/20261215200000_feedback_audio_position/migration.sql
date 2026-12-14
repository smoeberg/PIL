-- Lærerens vejledning på optagelsen: feedback kan pege på et sted i en lydfil.
ALTER TABLE "Feedback" ADD COLUMN "audioAssetId" UUID,
ADD COLUMN "positionSec" INTEGER;

CREATE INDEX "Feedback_audioAssetId_idx" ON "Feedback"("audioAssetId");

ALTER TABLE "Feedback" ADD CONSTRAINT "Feedback_audioAssetId_fkey" FOREIGN KEY ("audioAssetId") REFERENCES "AudioAsset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
