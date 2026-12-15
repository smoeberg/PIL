import type { AnchoredNote } from "./piano-keyboard";

export type ScoreNoteEvent = {
  id: string;
  partId: string;
  measureId: string;
  staffId: string;
  voiceId: string;
  onset: { numerator: number; denominator: number };
  duration: { numerator: number; denominator: number };
  pitch: { step: "A" | "B" | "C" | "D" | "E" | "F" | "G"; alter: number; octave: number } | null;
  isRest: boolean;
  isGrace: boolean;
  isChordTone: boolean;
  tieStart: boolean;
  tieStop: boolean;
};

export type ScoreMeasure = {
  id: string;
  partId: string;
  index: number;
  sourceNumber: string | null;
  staffIds: string[];
  voiceIds: string[];
};

export type ScoreStructure = {
  pieceVersionId: string;
  version: number;
  measures: unknown[];
  events: ScoreNoteEvent[];
};

/** Læsbart taktnummer: kildens eget nummer, ellers 1-baseret index. */
export function measureLabel(measure: ScoreMeasure): string {
  return measure.sourceNumber ?? String(measure.index + 1);
}

const STEP_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/**
 * MIDI-nummer fra nodeversionens pitch (step/alter/oktav). Score-events er
 * Pils musikalske sandhedskilde (ADR 0003) – tastaturet udledes aldrig af
 * skærmpositioner, kun af koordinater fra noderne.
 */
export function midiFromPitch(step: string, alter: number, octave: number): number {
  const semitone = STEP_SEMITONES[step];
  if (semitone === undefined) return Number.NaN;
  return (octave + 1) * 12 + semitone + alter;
}

/** System 1 er højre hånd, system 2 er venstre (sædvanlig klaverkonvention i 2-systemer). */
export function handFromStaffId(staffId: string): "L" | "R" | undefined {
  const match = /-([0-9]+)$/.exec(staffId);
  if (!match) return undefined;
  if (match[1] === "1") return "R";
  if (match[1] === "2") return "L";
  return undefined;
}

/**
 * Oversætter nodeversionens score-events (#72) til taster på tastaturet.
 * Kun events i de fremhævede takter medtages; pauser og forsirringsnoter
 * (grace) springes over, mens akkordtoner tæller som taster der skal trykkes.
 * Samme tone i to hænder markeres pr. hånd, og bundne noder (tieStart/tieStop)
 * rammer samme tast og markeres derfor én gang.
 */
export function notesFromEvents(events: ScoreNoteEvent[], measureIds: string[]): AnchoredNote[] {
  const wanted = new Set(measureIds);
  const seen = new Set<string>();
  const notes: AnchoredNote[] = [];
  for (const event of events) {
    if (!wanted.has(event.measureId)) continue;
    if (event.isRest || event.isGrace) continue;
    if (!event.pitch) continue;
    const midi = midiFromPitch(event.pitch.step, event.pitch.alter, event.pitch.octave);
    if (!Number.isInteger(midi) || midi < 0 || midi > 127) continue;
    const hand = handFromStaffId(event.staffId);
    const key = `${midi}:${hand ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    notes.push({ midi, hand });
  }
  return notes;
}
