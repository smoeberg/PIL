import { describe, expect, it } from "vitest";

import { handFromStaffId, midiFromPitch, notesFromEvents, type ScoreNoteEvent } from "../app/score-events";

function event(overrides: Partial<ScoreNoteEvent>): ScoreNoteEvent {
  return {
    id: "event-1-1-0",
    partId: "part-1",
    measureId: "measure-1-1",
    staffId: "staff-1-1",
    voiceId: "voice-1-1-1",
    onset: { numerator: 0, denominator: 1 },
    duration: { numerator: 1, denominator: 4 },
    pitch: { step: "C", alter: 0, octave: 4 },
    isRest: false,
    isGrace: false,
    isChordTone: false,
    tieStart: false,
    tieStop: false,
    ...overrides,
  };
}

describe("pitch til MIDI fra score-events", () => {
  it("oversætter step/alter/oktav til MIDI-nummer", () => {
    expect(midiFromPitch("C", 0, 4)).toBe(60); // C4
    expect(midiFromPitch("A", 0, 4)).toBe(69); // A4
    expect(midiFromPitch("C", 1, 4)).toBe(61); // C#4
    expect(midiFromPitch("E", -1, 4)).toBe(63); // Eb4
    expect(midiFromPitch("F", 1, 3)).toBe(54); // F#3
    expect(midiFromPitch("B", 0, 7)).toBe(107); // B7
    expect(midiFromPitch("C", 0, 8)).toBe(108); // C8
  });

  it("afviser ukendte tonenavne", () => {
    expect(Number.isNaN(midiFromPitch("H", 0, 4))).toBe(true);
  });
});

describe("hånd udledes af staffId", () => {
  it("mapper system 1 til højre hånd og system 2 til venstre", () => {
    expect(handFromStaffId("staff-1-1")).toBe("R");
    expect(handFromStaffId("staff-1-2")).toBe("L");
    expect(handFromStaffId("staff-2-2")).toBe("L");
    expect(handFromStaffId("staff-3-3")).toBeUndefined();
    expect(handFromStaffId("noget-andet")).toBeUndefined();
  });
});

describe("noter på tastaturet udledes af score-events", () => {
  it("tager kun events fra de fremhævede takter", () => {
    const events = [
      event({ id: "a", measureId: "measure-1-1", pitch: { step: "C", alter: 0, octave: 4 } }),
      event({ id: "b", measureId: "measure-1-2", pitch: { step: "G", alter: 0, octave: 4 } }),
    ];
    const notes = notesFromEvents(events, ["measure-1-1"]);
    expect(notes).toEqual([{ midi: 60, hand: "R" }]);
  });

  it("springer pauser og forsirringsnoter over men beholder akkordtoner", () => {
    const events = [
      event({ id: "pause", isRest: true }),
      event({ id: "forsirring", isGrace: true, pitch: { step: "D", alter: 0, octave: 5 } }),
      event({ id: "akkord", isChordTone: true, pitch: { step: "E", alter: 0, octave: 4 } }),
    ];
    const notes = notesFromEvents(events, ["measure-1-1"]);
    expect(notes).toEqual([{ midi: 64, hand: "R" }]);
  });

  it("deduplikerer samme tast og markerer bundne noder én gang", () => {
    const events = [
      event({ id: "tie-start", tieStart: true }),
      event({ id: "tie-stop", tieStop: true, onset: { numerator: 1, denominator: 1 } }),
      event({ id: "samme-i-venstre", staffId: "staff-1-2" }),
    ];
    const notes = notesFromEvents(events, ["measure-1-1"]);
    expect(notes).toEqual([
      { midi: 60, hand: "R" },
      { midi: 60, hand: "L" },
    ]);
  });

  it("ignorerer events uden pitch", () => {
    const notes = notesFromEvents([event({ pitch: null })], ["measure-1-1"]);
    expect(notes).toEqual([]);
  });

  it("giver ingen noter uden fremhævede takter", () => {
    expect(notesFromEvents([event({})], [])).toEqual([]);
  });
});
