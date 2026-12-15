import type { NormalizedMeasure, NormalizedNoteEvent, Rational } from "./musicxml.js";

export type PerformanceNoteEvent = {
  id: string;
  /** Absolute onset in quarter-note beats from the start of the selected passage. */
  onset: Rational;
  /** Duration in quarter-note beats. */
  duration: Rational;
  /** MIDI note number (0–127), already expressed in the same written/concert-pitch convention as the score. */
  midiPitch: number;
  /** Transcription model confidence, not alignment confidence. */
  /** Optional because Transkun V2 does not provide calibrated per-note confidence. */
  confidence?: number | null;
};

export type ScorePerformanceAlignment = {
  schema: "pil.score-performance-alignment";
  version: 1;
  status: "ALIGNED" | "ABSTAINED";
  reason?: "LOW_TRANSCRIPTION_CONFIDENCE" | "TRANSCRIPTION_CONFIDENCE_UNAVAILABLE" | "UNSUPPORTED_SCORE_CONTENT" | "AMBIGUOUS_POLYPHONY";
  matches: {
    scoreEventId: string;
    performanceEventId: string;
    kind: "CORRECT" | "PITCH_DEVIATION" | "TIMING_DEVIATION" | "PITCH_AND_TIMING_DEVIATION";
    pitchDeltaSemitones: number;
    onsetDeltaBeats: Rational;
    durationDeltaBeats: Rational;
    transcriptionConfidence: number;
  }[];
  missedScoreEventIds: string[];
  extraPerformanceEventIds: string[];
};

export type AlignmentInput = {
  measures: NormalizedMeasure[];
  scoreEvents: NormalizedNoteEvent[];
  performanceEvents: PerformanceNoteEvent[];
  partId: string;
  staffId: string;
  voiceId: string;
  minimumTranscriptionConfidence?: number;
};

type TimedScoreEvent = { event: NormalizedNoteEvent; onset: number; duration: number; midiPitch: number };

const STEP_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function beat(value: Rational): number {
  if (!Number.isSafeInteger(value.numerator) || !Number.isSafeInteger(value.denominator) || value.denominator <= 0) {
    throw new Error("Alignment requires valid rational beat values.");
  }
  return value.numerator / value.denominator;
}

function pitchToMidi(pitch: NonNullable<NormalizedNoteEvent["effectivePitch"]>): number {
  return (pitch.octave + 1) * 12 + STEP_SEMITONES[pitch.step]! + pitch.alter;
}

function absoluteScoreEvents(input: AlignmentInput): TimedScoreEvent[] {
  const measures = input.measures.filter((measure) => measure.partId === input.partId);
  const measureOffsets = new Map<string, number>();
  let cursor = 0;
  for (const measure of measures) {
    measureOffsets.set(measure.id, cursor);
    cursor += beat(measure.duration);
  }
  const events = input.scoreEvents.filter((event) =>
    event.partId === input.partId && event.staffId === input.staffId && event.voiceId === input.voiceId &&
    !event.isRest && !event.isGrace
  );
  return events.map((event) => {
    const offset = measureOffsets.get(event.measureId);
    if (offset === undefined) throw new Error("Score event references a measure outside the selected part.");
    if (!event.effectivePitch) throw new Error("Score event has no resolved effectivePitch.");
    if (event.tieStart || event.tieStop) throw new Error("Tied score events require tie-chain normalization before alignment.");
    return {
      event,
      onset: offset + beat(event.onset),
      duration: beat(event.duration),
      midiPitch: pitchToMidi(event.effectivePitch),
    };
  }).sort((a, b) => a.onset - b.onset || a.event.id.localeCompare(b.event.id));
}

function assertMonophonic(events: { onset: number; duration: number }[]): boolean {
  for (let index = 1; index < events.length; index += 1) {
    if (events[index]!.onset < events[index - 1]!.onset + events[index - 1]!.duration - 1e-9) return false;
  }
  return true;
}

/**
 * Aligns one monophonic score voice to one performance-event stream.
 * This is a deterministic first-pass comparator, not a calibrated probability model.
 * Unsupported or low-confidence input yields ABSTAINED rather than musical claims.
 */
export function alignScorePerformance(input: AlignmentInput): ScorePerformanceAlignment {
  const minimumConfidence = input.minimumTranscriptionConfidence ?? 0.75;
  if (!Number.isFinite(minimumConfidence) || minimumConfidence < 0 || minimumConfidence > 1) {
    throw new Error("minimumTranscriptionConfidence must be between 0 and 1.");
  }
  const score = absoluteScoreEvents(input);
  const performance = [...input.performanceEvents].sort((a, b) => beat(a.onset) - beat(b.onset) || a.id.localeCompare(b.id));
  if (performance.some((event) =>
    !event.id || !Number.isInteger(event.midiPitch) || event.midiPitch < 0 || event.midiPitch > 127 ||
    (event.confidence !== undefined && event.confidence !== null &&
      (!Number.isFinite(event.confidence) || event.confidence < 0 || event.confidence > 1)) ||
    beat(event.duration) <= 0 || beat(event.onset) < 0
  )) throw new Error("Performance events contain invalid pitch, confidence, or beat values.");

  if (score.some((event) => event.duration <= 0) ||
      !assertMonophonic(score) || !assertMonophonic(performance.map((event) => ({
        onset: beat(event.onset), duration: beat(event.duration),
      })))) {
    return { schema: "pil.score-performance-alignment", version: 1, status: "ABSTAINED",
      reason: "AMBIGUOUS_POLYPHONY", matches: [], missedScoreEventIds: [], extraPerformanceEventIds: [] };
  }
  if (score.length === 0 || performance.length === 0) {
    return { schema: "pil.score-performance-alignment", version: 1, status: "ABSTAINED",
      reason: "UNSUPPORTED_SCORE_CONTENT", matches: [], missedScoreEventIds: [], extraPerformanceEventIds: [] };
  }
  if (performance.some((event) => event.confidence === undefined || event.confidence === null)) {
    return { schema: "pil.score-performance-alignment", version: 1, status: "ABSTAINED",
      reason: "TRANSCRIPTION_CONFIDENCE_UNAVAILABLE", matches: [], missedScoreEventIds: [], extraPerformanceEventIds: [] };
  }
  const confidentPerformance = performance as (PerformanceNoteEvent & { confidence: number })[];
  if (confidentPerformance.some((event) => event.confidence < minimumConfidence)) {
    return { schema: "pil.score-performance-alignment", version: 1, status: "ABSTAINED",
      reason: "LOW_TRANSCRIPTION_CONFIDENCE", matches: [], missedScoreEventIds: [], extraPerformanceEventIds: [] };
  }

  const scoreSpan = Math.max(1e-9, score[score.length - 1]!.onset + score[score.length - 1]!.duration);
  const performanceSpan = Math.max(1e-9,
    beat(confidentPerformance[confidentPerformance.length - 1]!.onset) + beat(confidentPerformance[confidentPerformance.length - 1]!.duration));
  const n = score.length, m = confidentPerformance.length;
  const gapCost = 1.5;
  const costs = Array.from({ length: n + 1 }, () => Array<number>(m + 1).fill(Number.POSITIVE_INFINITY));
  const back = Array.from({ length: n + 1 }, () => Array<"MATCH" | "MISS" | "EXTRA" | null>(m + 1).fill(null));
  costs[0]![0] = 0;
  for (let i = 1; i <= n; i += 1) { costs[i]![0] = i * gapCost; back[i]![0] = "MISS"; }
  for (let j = 1; j <= m; j += 1) { costs[0]![j] = j * gapCost; back[0]![j] = "EXTRA"; }

  const pairCost = (left: TimedScoreEvent, right: PerformanceNoteEvent) => {
    const onsetDelta = Math.abs(left.onset / scoreSpan - beat(right.onset) / performanceSpan);
    const durationDelta = Math.abs(left.duration / scoreSpan - beat(right.duration) / performanceSpan);
    const pitchCost = left.midiPitch === right.midiPitch ? 0 : 1.5;
    return pitchCost + onsetDelta * 10 + durationDelta * 1.5;
  };
  for (let i = 1; i <= n; i += 1) {
    for (let j = 1; j <= m; j += 1) {
      const match = costs[i - 1]![j - 1]! + pairCost(score[i - 1]!, performance[j - 1]!);
      const miss = costs[i - 1]![j]! + gapCost;
      const extra = costs[i]![j - 1]! + gapCost;
      if (match <= miss && match <= extra) { costs[i]![j] = match; back[i]![j] = "MATCH"; }
      else if (miss <= extra) { costs[i]![j] = miss; back[i]![j] = "MISS"; }
      else { costs[i]![j] = extra; back[i]![j] = "EXTRA"; }
    }
  }

  const matches: ScorePerformanceAlignment["matches"] = [];
  const missedScoreEventIds: string[] = [];
  const extraPerformanceEventIds: string[] = [];
  let i = n, j = m;
  while (i > 0 || j > 0) {
    const step = back[i]![j];
    if (step === "MATCH") {
      const expected = score[i - 1]!;
      const actual = confidentPerformance[j - 1]!;
      const pitchDelta = actual.midiPitch - expected.midiPitch;
      const onsetDelta = beat(actual.onset) - expected.onset;
      const durationDelta = beat(actual.duration) - expected.duration;
      const timingDeviation = Math.abs(onsetDelta) > 0.15 || Math.abs(durationDelta) > 0.2;
      const kind = pitchDelta !== 0
        ? (timingDeviation ? "PITCH_AND_TIMING_DEVIATION" : "PITCH_DEVIATION")
        : (timingDeviation ? "TIMING_DEVIATION" : "CORRECT");
      matches.push({
        scoreEventId: expected.event.id,
        performanceEventId: actual.id,
        kind,
        pitchDeltaSemitones: pitchDelta,
        onsetDeltaBeats: { numerator: Math.round(onsetDelta * 1000), denominator: 1000 },
        durationDeltaBeats: { numerator: Math.round(durationDelta * 1000), denominator: 1000 },
        transcriptionConfidence: actual.confidence,
      });
      i -= 1; j -= 1;
    } else if (step === "MISS") { missedScoreEventIds.push(score[i - 1]!.event.id); i -= 1; }
    else if (step === "EXTRA") { extraPerformanceEventIds.push(confidentPerformance[j - 1]!.id); j -= 1; }
    else throw new Error("Alignment backtrace is incomplete.");
  }
  matches.reverse();
  missedScoreEventIds.reverse();
  extraPerformanceEventIds.reverse();
  return { schema: "pil.score-performance-alignment", version: 1, status: "ALIGNED",
    matches, missedScoreEventIds, extraPerformanceEventIds };
}
