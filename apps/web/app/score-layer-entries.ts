import type { ScoreCorrectionInput, ScoreLayerEntry } from "../lib/auth";
import type { ScoreMeasure, ScoreNoteEvent } from "./score-events";

/** Bygger en tonehøjderettelse ankre'd til ét konkret, immutable score-event. */
export function buildCorrectionEntry(input: {
  id: string;
  pieceVersionId: string;
  event: Pick<ScoreNoteEvent, "id" | "partId" | "measureId" | "staffId" | "voiceId">;
  pitch: ScoreCorrectionInput["pitch"];
}): ScoreCorrectionInput {
  return {
    id: input.id,
    type: "correction",
    operation: "set_pitch",
    target: {
      type: "event",
      pieceVersionId: input.pieceVersionId,
      partId: input.event.partId,
      measureId: input.event.measureId,
      staffId: input.event.staffId,
      voiceId: input.event.voiceId,
      eventId: input.event.id,
    },
    pitch: input.pitch,
  };
}

/** Bygger en note (annotation) ankre'd til en hel takt i grundnoderne. */
export function buildAnnotationEntry(input: {
  id: string;
  pieceVersionId: string;
  measure: Pick<ScoreMeasure, "id" | "partId">;
  kind: "comment" | "fingering" | "highlight" | "instruction";
  text: string;
}): ScoreLayerEntry {
  return {
    id: input.id,
    type: "annotation",
    anchor: { type: "measure", pieceVersionId: input.pieceVersionId, partId: input.measure.partId, measureId: input.measure.id },
    kind: input.kind,
    text: input.text,
  };
}
