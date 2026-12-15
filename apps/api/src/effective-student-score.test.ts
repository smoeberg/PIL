import test from "node:test";
import assert from "node:assert/strict";
import { applyStudentScoreLayer } from "./effective-student-score.js";
import type { ScoreLayerContent } from "@pil/database";
import type { NormalizedMeasure, NormalizedNoteEvent } from "./musicxml.js";

const content = (...entries: ScoreLayerContent["entries"]): ScoreLayerContent => ({
  schema: "pil.score-layer-content", version: 1, entries,
});
const anchor = (eventId: string) => ({
  type: "event" as const, pieceVersionId: "piece-v1", partId: "P1",
  measureId: "m1", staffId: "staff-1", voiceId: "voice-1", eventId,
});
const baseEvent = (id: string, onset = 0): NormalizedNoteEvent => ({
  id, partId: "P1", measureId: "m1", staffId: "staff-1", voiceId: "voice-1",
  onset: { numerator: onset, denominator: 1 },
  duration: { numerator: 1, denominator: 1 },
  pitch: { step: "C", alter: 0, octave: 4 },
  effectivePitch: { step: "C", alter: 0, octave: 4 },
  isRest: false, isGrace: false, isChordTone: false, tieStart: false, tieStop: false,
});
const measures: NormalizedMeasure[] = [{
  id: "m1", partId: "P1", index: 1, sourceNumber: "1",
  duration: { numerator: 4, denominator: 1 },
  staffIds: ["staff-1"], voiceIds: ["voice-1"], noteCount: 2,
}];

test("projects student corrections over immutable base events and ignores annotations", () => {
  const base = [baseEvent("e1"), baseEvent("e2", 1)];
  const result = applyStudentScoreLayer(base, measures, content(
    { id: "comment", type: "annotation", anchor: anchor("e1"), kind: "comment", text: "Look here" },
    { id: "pitch", type: "correction", operation: "set_pitch", target: anchor("e1"),
      pitch: { step: "D", alter: 0, octave: 4 } },
    { id: "duration", type: "correction", operation: "set_duration", target: anchor("e1"),
      duration: { numerator: 1, denominator: 2 } },
    { id: "remove", type: "correction", operation: "remove_event", target: anchor("e2") },
    { id: "insert", type: "correction", operation: "insert_note",
      target: { type: "position", pieceVersionId: "piece-v1", partId: "P1", measureId: "m1",
        staffId: "staff-1", voiceId: "voice-1", onset: { numerator: 2, denominator: 1 } },
      note: { pitch: { step: "E", alter: 0, octave: 4 }, duration: { numerator: 1, denominator: 1 } } },
  ), "piece-v1");

  assert.equal(result.length, 2);
  assert.equal(result[0]!.id, "e1");
  assert.deepEqual(result[0]!.effectivePitch, { step: "D", alter: 0, octave: 4 });
  assert.deepEqual(result[0]!.duration, { numerator: 1, denominator: 2 });
  assert.equal(result[1]!.id, "student-layer-entry:insert");
  assert.deepEqual(result[1]!.effectivePitch, { step: "E", alter: 0, octave: 4 });
  assert.deepEqual(base[0]!.effectivePitch, { step: "C", alter: 0, octave: 4 });
  assert.equal(base[0]!.duration.numerator, 1);
});

test("rejects corrections pinned to another immutable PieceVersion", () => {
  assert.throws(() => applyStudentScoreLayer([baseEvent("e1")], measures, content(
    { id: "pitch", type: "correction", operation: "set_pitch",
      target: { ...anchor("e1"), pieceVersionId: "piece-v2" },
      pitch: { step: "D", alter: 0, octave: 4 } },
  ), "piece-v1"), /different base PieceVersion/);
});

test("rejects event anchors that do not match the base event context", () => {
  assert.throws(() => applyStudentScoreLayer([baseEvent("e1")], measures, content(
    { id: "pitch", type: "correction", operation: "set_pitch",
      target: { ...anchor("e1"), voiceId: "voice-2" },
      pitch: { step: "D", alter: 0, octave: 4 } },
  ), "piece-v1"), /does not match an event/);
});

test("rejects conflicting corrections to the same event", () => {
  assert.throws(() => applyStudentScoreLayer([baseEvent("e1")], measures, content(
    { id: "pitch-1", type: "correction", operation: "set_pitch", target: anchor("e1"),
      pitch: { step: "D", alter: 0, octave: 4 } },
    { id: "pitch-2", type: "correction", operation: "set_pitch", target: anchor("e1"),
      pitch: { step: "E", alter: 0, octave: 4 } },
  ), "piece-v1"), /Conflicting student score corrections/);
});

test("rejects inserted notes outside the target measure", () => {
  assert.throws(() => applyStudentScoreLayer([], measures, content(
    { id: "insert", type: "correction", operation: "insert_note",
      target: { type: "position", pieceVersionId: "piece-v1", partId: "P1", measureId: "m1",
        staffId: "staff-1", voiceId: "voice-1", onset: { numerator: 5, denominator: 1 } },
      note: { pitch: { step: "E", alter: 0, octave: 4 }, duration: { numerator: 1, denominator: 1 } } },
  ), "piece-v1"), /onset outside its measure/);
});

test("uses a deterministic synthetic ID for an inserted student note", () => {
  const layer = content({
    id: "insert", type: "correction", operation: "insert_note",
    target: { type: "position", pieceVersionId: "piece-v1", partId: "P1", measureId: "m1",
      staffId: "staff-1", voiceId: "voice-1", onset: { numerator: 2, denominator: 1 } },
    note: { pitch: { step: "E", alter: 0, octave: 4 }, duration: { numerator: 1, denominator: 1 } },
  });
  const first = applyStudentScoreLayer([], measures, layer, "piece-v1");
  const second = applyStudentScoreLayer([], measures, layer, "piece-v1");
  assert.equal(first[0]!.id, second[0]!.id);
});
