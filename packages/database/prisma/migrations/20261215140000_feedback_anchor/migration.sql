-- Feedback kan pege på et sted i noderne (ADR 0003).
ALTER TABLE "Feedback" ADD COLUMN "anchor" JSONB;
