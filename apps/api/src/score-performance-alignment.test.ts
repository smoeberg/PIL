import test from "node:test";
import assert from "node:assert/strict";
import { alignScorePerformance, type PerformanceNoteEvent } from "./score-performance-alignment.js";
import type { NormalizedMeasure, NormalizedNoteEvent } from "./musicxml.js";

const rational = (value: number) => Number.isInteger(value)
  ? { numerator: value, denominator: 1 }
  : { numerator: Math.round(value * 2), denominator: 2 };

const measures: NormalizedMeasure[] = [{
  id: "m1", partId: "P1", index: 0, sourceNumber: "1",
  duration: { numerator: 4, denominator: 1 },
  staffIds: ["staff-1-1"], voiceIds: ["voice-1-1-1"], noteCount: 3,
}];
const event = (id: string, onset: number, midi: number): NormalizedNoteEvent => {
  const steps = ["C", "C", "D", "D", "E", "F", "F", "G", "G", "A", "A", "B"];
  const alterations = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
  const note = midi % 12;
  return {
    id, partId: "P1", measureId: "m1", staffId: "staff-1-1", voiceId: "voice-1-1-1",
    onset: rational(onset), duration: { numerator: 1, denominator: 1 },
    pitch: { step: steps[note] as "C"|"D"|"E"|"F"|"G"|"A"|"B", alter: alterations[note]!, octave: Math.floor(midi / 12) - 1 },
    effectivePitch: { step: steps[note] as "C"|"D"|"E"|"F"|"G"|"A"|"B", alter: alterations[note]!, octave: Math.floor(midi / 12) - 1 },
    isRest: false, isGrace: false, isChordTone: false, tieStart: false, tieStop: false,
  };
};
const perf = (id: string, onset: number, midiPitch: number, confidence = 0.98, duration = 1) => ({
  id, onset: rational(onset), duration: rational(duration), midiPitch, confidence,
});
const input = (scoreEvents: NormalizedNoteEvent[], performanceEvents: PerformanceNoteEvent[]) => ({
  measures, scoreEvents, performanceEvents, partId: "P1", staffId: "staff-1-1", voiceId: "voice-1-1-1",
});

test("aligns a clean monophonic performance to stable score event IDs", () => {
  const result = alignScorePerformance(input([event("s1", 0, 60), event("s2", 1, 62)],
    [perf("p1", 0, 60), perf("p2", 1, 62)]));
  assert.equal(result.status, "ALIGNED");
  assert.deepEqual(result.matches.map((match) => [match.scoreEventId, match.performanceEventId, match.kind]),
    [["s1", "p1", "CORRECT"], ["s2", "p2", "CORRECT"]]);
  assert.deepEqual(result.missedScoreEventIds, []);
  assert.deepEqual(result.extraPerformanceEventIds, []);
});

test("reports pitch deviations, missed score events and extra performance events", () => {
  const result = alignScorePerformance(input(
    [event("s1", 0, 60), event("s2", 1, 62), event("s3", 2, 64)],
    [perf("p1", 0, 60, 0.98, 0.5), perf("extra", 0.5, 67, 0.98, 0.5), perf("p3", 2, 65)],
  ));
  assert.equal(result.status, "ALIGNED");
  assert.ok(result.matches.some((match) => match.scoreEventId === "s3" && match.kind === "PITCH_DEVIATION"));
  assert.deepEqual(result.missedScoreEventIds, ["s2"]);
  assert.deepEqual(result.extraPerformanceEventIds, ["extra"]);
});

test("abstains when transcription confidence is below the configured floor", () => {
  const result = alignScorePerformance(input([event("s1", 0, 60)], [perf("p1", 0, 60, 0.4)]));
  assert.equal(result.status, "ABSTAINED");
  assert.equal(result.reason, "LOW_TRANSCRIPTION_CONFIDENCE");
  assert.deepEqual(result.matches, []);
});


test("abstains when Transkun does not provide per-note confidence", () => {
  for (const confidence of [undefined, null]) {
    const eventWithoutConfidence = {
      id: "p1",
      onset: rational(0),
      duration: rational(1),
      midiPitch: 60,
      ...(confidence === undefined ? {} : { confidence }),
    };
    const result = alignScorePerformance(input([event("s1", 0, 60)], [eventWithoutConfidence]));
    assert.equal(result.status, "ABSTAINED");
    assert.equal(result.reason, "TRANSCRIPTION_CONFIDENCE_UNAVAILABLE");
    assert.deepEqual(result.matches, []);
    assert.deepEqual(result.missedScoreEventIds, []);
    assert.deepEqual(result.extraPerformanceEventIds, []);
  }
});

test("abstains rather than making monophonic claims about overlapping notes", () => {
  const result = alignScorePerformance(input(
    [event("s1", 0, 60), event("s2", 0, 64)],
    [perf("p1", 0, 60), perf("p2", 0, 64)],
  ));
  assert.equal(result.status, "ABSTAINED");
  assert.equal(result.reason, "AMBIGUOUS_POLYPHONY");
});

test("rejects unresolved score pitches and tied events rather than guessing", () => {
  const unresolved = { ...event("s1", 0, 60), effectivePitch: null };
  assert.throws(() => alignScorePerformance(input([unresolved], [perf("p1", 0, 60)])), /no resolved effectivePitch/);
  const tied = { ...event("s1", 0, 60), tieStart: true };
  assert.throws(() => alignScorePerformance(input([tied], [perf("p1", 0, 60)])), /tie-chain normalization/);
});
