import { describe, expect, it } from "vitest";

import { isBlackKey, keyRange, keyboardKeys, midiFromFrequency } from "../app/piano-keyboard";
import { isAccent, MAX_BPM, MIN_BPM, secondsPerBeat } from "../app/metronome";

describe("pianotastatur", () => {
  it("oversætter frekvens til MIDI-nummer (A4 = 440 Hz = MIDI 69)", () => {
    expect(midiFromFrequency(440)).toBe(69);
    expect(midiFromFrequency(261.6255653005986)).toBe(60); // C4
    expect(midiFromFrequency(880)).toBe(81); // A5
  });

  it("afviser ugyldige frekvenser", () => {
    expect(Number.isNaN(midiFromFrequency(0))).toBe(true);
    expect(Number.isNaN(midiFromFrequency(-1))).toBe(true);
    expect(Number.isNaN(midiFromFrequency(Number.NaN))).toBe(true);
  });

  it("klassificerer sorte og hvide taster korrekt", () => {
    expect(isBlackKey(61)).toBe(true); // C#
    expect(isBlackKey(60)).toBe(false); // C
    expect(isBlackKey(66)).toBe(true); // F#
    expect(isBlackKey(64)).toBe(false); // E
  });

  it("udvider toneområdet til hele oktaver med mindst to oktaver", () => {
    const { from, to } = keyRange([60, 64, 67]); // kun hvide taster omkring C4
    expect(from % 12).toBe(0);
    expect(to % 12).toBe(11);
    expect(to - from).toBeGreaterThanOrEqual(24);
    expect(from).toBeLessThanOrEqual(60);
    expect(to).toBeGreaterThanOrEqual(67);
  });

  it("bruger standardområdet C3–C5 når der ikke er noder", () => {
    const { from, to } = keyRange([]);
    expect(from).toBe(48);
    expect(to).toBe(72);
  });

  it("respekterer klaviaturets grænser", () => {
    const { from, to } = keyRange([21, 109]); // uden for C1–C8
    expect(from).toBeGreaterThanOrEqual(24);
    expect(to).toBeLessThanOrEqual(108);
  });

  it("opbygger et klaviatur uden overlappende taster", () => {
    const { whites, blacks } = keyboardKeys(60, 71); // én oktav
    expect(whites).toHaveLength(7);
    expect(blacks).toHaveLength(5);
    const positions = [...whites, ...blacks].map((key) => key.left);
    expect(new Set(positions).size).toBe(positions.length);
    const firstWhite = whites[0];
    expect(firstWhite.left).toBe(0);
    const lastWhite = whites[whites.length - 1];
    expect(lastWhite.left + lastWhite.width).toBeCloseTo(100, 5);
  });
});

describe("metronom", () => {
  it("regner BPM om til sekunder pr. slag", () => {
    expect(secondsPerBeat(60)).toBe(1);
    expect(secondsPerBeat(120)).toBeCloseTo(0.5, 10);
    expect(secondsPerBeat(72)).toBeCloseTo(60 / 72, 10);
  });

  it("accenterer første slag i takten (4/4)", () => {
    expect(isAccent(0)).toBe(true);
    expect(isAccent(1)).toBe(false);
    expect(isAccent(2)).toBe(false);
    expect(isAccent(3)).toBe(false);
    expect(isAccent(4)).toBe(true);
  });

  it("holder sig inden for de tilladte BPM-grænser", () => {
    expect(MIN_BPM).toBeLessThan(MAX_BPM);
    expect(MIN_BPM).toBe(40);
    expect(MAX_BPM).toBe(208);
  });
});
