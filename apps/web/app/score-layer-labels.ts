import type { ScoreLayerEntry } from "../lib/auth";
import { measureLabel, type ScoreMeasure, type ScoreNoteEvent } from "./score-events";

export function scorePitchLabel(pitch: { step: string; alter: number; octave: number }): string {
  const alter = pitch.alter === 1 ? "\u266f" : pitch.alter === -1 ? "\u266d" : "";
  return `${pitch.step}${alter}${pitch.octave}`;
}

export function scoreEventLabel(event: ScoreNoteEvent): string {
  const tone = event.pitch ? scorePitchLabel(event.pitch) : "pause";
  return `Takt ${event.measureId.replace(/^measure-\d+-/, "")} · ${tone}`;
}

export function scoreEntryLabel(entry: ScoreLayerEntry, measures: ScoreMeasure[]): string {
  if (entry.type === "annotation") {
    const measure = measures.find((item) => item.id === entry.anchor?.measureId);
    return `Note${measure ? ` (takt ${measureLabel(measure)})` : ""}: ${entry.text ?? ""}`;
  }
  if (entry.operation === "set_pitch" && entry.target && entry.pitch) {
    return `Rettelse (takt ${entry.target.measureId.replace(/^measure-\d+-/, "")}): tone → ${scorePitchLabel(entry.pitch)}`;
  }
  if (entry.operation === "set_duration") return "Varighedsrettelse";
  if (entry.operation === "remove_event") return "Note fjernet";
  if (entry.operation === "insert_note") return "Note indsat";
  return "Rettelse";
}
