-- Retention på elevlaget: valgfri sletningsdato håndhævet af purge-jobbet (ADR 0007).
ALTER TABLE "ScoreLayer" ADD COLUMN "retentionUntil" TIMESTAMP(3);
