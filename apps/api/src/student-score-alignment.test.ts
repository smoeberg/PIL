import test from "node:test";
import assert from "node:assert/strict";
import { alignCurrentStudentScore } from "./student-score-alignment.js";
import type { ScoreLayerContent } from "@pil/database";
import type { NormalizedMeasure, NormalizedNoteEvent } from "./musicxml.js";

const measures: NormalizedMeasure[] = [{
  id: "m1", partId: "P1", index: 1, sourceNumber: "1",
  duration: { numerator: 4, denominator: 1 },
  staffIds: ["staff-1"], voiceIds: ["voice-1"], noteCount: 1,
}];
const baseEvent: NormalizedNoteEvent = {
  id: "e1", partId: "P1", measureId: "m1", staffId: "staff-1", voiceId: "voice-1",
  onset: { numerator: 0, denominator: 1 }, duration: { numerator: 1, denominator: 1 },
  pitch: { step: "C", alter: 0, octave: 4 },
  effectivePitch: { step: "C", alter: 0, octave: 4 },
  isRest: false, isGrace: false, isChordTone: false, tieStart: false, tieStop: false,
};
const studentContent: ScoreLayerContent = {
  schema: "pil.score-layer-content", version: 1,
  entries: [{
    id: "student-pitch-correction", type: "correction", operation: "set_pitch",
    target: { type: "event", pieceVersionId: "piece-v1", partId: "P1", measureId: "m1",
      staffId: "staff-1", voiceId: "voice-1", eventId: "e1" },
    pitch: { step: "D", alter: 0, octave: 4 },
  }],
};

test("aligns against the accepted student revision and returns its provenance", () => {
  const result = alignCurrentStudentScore({
    basePieceVersionId: "piece-v1", studentLayerRevision: 7,
    studentLayerContent: studentContent, measures, baseScoreEvents: [baseEvent],
    performanceEvents: [{
      id: "performance-1", onset: { numerator: 0, denominator: 1 },
      duration: { numerator: 1, denominator: 1 }, midiPitch: 62, confidence: 0.99,
    }],
    partId: "P1", staffId: "staff-1", voiceId: "voice-1",
  });
  assert.equal(result.schema, "pil.student-score-alignment");
  assert.equal(result.basePieceVersionId, "piece-v1");
  assert.equal(result.studentLayerRevision, 7);
  assert.equal(result.alignment.status, "ALIGNED");
  assert.equal(result.alignment.matches[0]!.kind, "CORRECT");
  assert.equal(result.alignment.matches[0]!.scoreEventId, "e1");
  assert.equal(baseEvent.effectivePitch?.step, "C");
});

test("does not treat a teacher-independent base pitch as the expected student pitch", () => {
  const result = alignCurrentStudentScore({
    basePieceVersionId: "piece-v1", studentLayerRevision: 1,
    studentLayerContent: { schema: "pil.score-layer-content", version: 1, entries: [] },
    measures, baseScoreEvents: [baseEvent],
    performanceEvents: [{
      id: "performance-1", onset: { numerator: 0, denominator: 1 },
      duration: { numerator: 1, denominator: 1 }, midiPitch: 62, confidence: 0.99,
    }],
    partId: "P1", staffId: "staff-1", voiceId: "voice-1",
  });
  assert.equal(result.alignment.matches[0]!.kind, "PITCH_DEVIATION");
});

test("pins the alignment to the supplied immutable score version and student revision", () => {
  assert.throws(() => alignCurrentStudentScore({
    basePieceVersionId: "piece-v2", studentLayerRevision: 7,
    studentLayerContent: studentContent, measures, baseScoreEvents: [baseEvent],
    performanceEvents: [{
      id: "performance-1", onset: { numerator: 0, denominator: 1 },
      duration: { numerator: 1, denominator: 1 }, midiPitch: 62, confidence: 0.99,
    }],
    partId: "P1", staffId: "staff-1", voiceId: "voice-1",
  }), /different base PieceVersion/);
  assert.throws(() => alignCurrentStudentScore({
    basePieceVersionId: "piece-v1", studentLayerRevision: 0,
    studentLayerContent: studentContent, measures, baseScoreEvents: [baseEvent],
    performanceEvents: [], partId: "P1", staffId: "staff-1", voiceId: "voice-1",
  }), /positive integer/);
});
