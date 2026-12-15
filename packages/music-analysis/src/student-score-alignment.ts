import type { ScoreLayerContent } from "@pil/database";
import type { NormalizedMeasure, NormalizedNoteEvent } from "./musicxml.js";
import { applyStudentScoreLayer } from "./effective-student-score.js";
import {
  alignScorePerformance,
  type PerformanceNoteEvent,
  type ScorePerformanceAlignment,
} from "./score-performance-alignment.js";

export type StudentScoreAlignmentInput = {
  basePieceVersionId: string;
  /** Exact current STUDENT ScoreLayerRevision number loaded for this analysis. */
  studentLayerRevision: number;
  /** Content from that exact revision; never teacher content or a pending proposal. */
  studentLayerContent: ScoreLayerContent;
  measures: NormalizedMeasure[];
  baseScoreEvents: NormalizedNoteEvent[];
  performanceEvents: PerformanceNoteEvent[];
  partId: string;
  staffId: string;
  voiceId: string;
  minimumTranscriptionConfidence?: number;
};

export type StudentScoreAlignment = {
  schema: "pil.student-score-alignment";
  version: 1;
  basePieceVersionId: string;
  studentLayerRevision: number;
  alignment: ScorePerformanceAlignment;
};

/**
 * Aligns a performance against the effective student score:
 * immutable MusicXML base events plus the exact current student-layer revision.
 *
 * Callers must load the current STUDENT revision for the assignment and pass its
 * revision number and content together. Teacher layers and unaccepted proposals
 * are intentionally not accepted by this API.
 */
export function alignCurrentStudentScore(
  input: StudentScoreAlignmentInput,
): StudentScoreAlignment {
  if (!input.basePieceVersionId.trim()) throw new Error("basePieceVersionId is required.");
  if (!Number.isSafeInteger(input.studentLayerRevision) || input.studentLayerRevision < 1) {
    throw new Error("studentLayerRevision must be a positive integer.");
  }
  const effectiveScoreEvents = applyStudentScoreLayer(
    input.baseScoreEvents,
    input.measures,
    input.studentLayerContent,
    input.basePieceVersionId,
  );
  const alignment = alignScorePerformance({
    measures: input.measures,
    scoreEvents: effectiveScoreEvents,
    performanceEvents: input.performanceEvents,
    partId: input.partId,
    staffId: input.staffId,
    voiceId: input.voiceId,
    minimumTranscriptionConfidence: input.minimumTranscriptionConfidence,
  });
  return {
    schema: "pil.student-score-alignment",
    version: 1,
    basePieceVersionId: input.basePieceVersionId,
    studentLayerRevision: input.studentLayerRevision,
    alignment,
  };
}
