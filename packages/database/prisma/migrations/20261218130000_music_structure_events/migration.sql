ALTER TABLE "MusicStructure"
ADD COLUMN "events" JSONB NOT NULL DEFAULT '[]'::jsonb;
