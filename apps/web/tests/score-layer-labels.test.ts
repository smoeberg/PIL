import { describe, expect, it } from "vitest";

import { scoreEntryLabel, scoreEventLabel, scorePitchLabel } from "../app/score-layer-labels";
import type { ScoreMeasure } from "../app/score-events";

const measures: ScoreMeasure[] = [
  { id: "measure-1-1", partId: "part-1", index: 0, sourceNumber: "1", staffIds: ["staff-1-1"], voiceIds: ["voice-1-1-1"] },
];

describe("score-layer-labels", () => {
  it("formatterer tonehøjder med fortegn og oktav", () => {
    expect(scorePitchLabel({ step: "F", alter: 1, octave: 4 })).toBe("F♯4");
    expect(scorePitchLabel({ step: "B", alter: -1, octave: 3 })).toBe("B♭3");
    expect(scorePitchLabel({ step: "C", alter: 0, octave: 5 })).toBe("C5");
  });

  it("beskriver et nodeevent med takt og tone", () => {
    expect(scoreEventLabel({
      id: "event-1", partId: "part-1", measureId: "measure-1-3", staffId: "staff-1-1", voiceId: "voice-1-1-1",
      onset: { numerator: 0, denominator: 1 }, duration: { numerator: 1, denominator: 4 },
      pitch: { step: "G", alter: 0, octave: 4 }, isRest: false, isGrace: false, isChordTone: false, tieStart: false, tieStop: false,
    })).toBe("Takt 3 · G4");
  });

  it("beskriver elevens rettelser og noter læsbart", () => {
    const anchor = { type: "measure" as const, pieceVersionId: "pv-1", partId: "part-1", measureId: "measure-1-1" };
    expect(scoreEntryLabel({ id: "a", type: "annotation", anchor, kind: "comment", text: "Husk b" }, measures)).toBe("Note (takt 1): Husk b");
    expect(scoreEntryLabel({
      id: "c", type: "correction", operation: "set_pitch",
      target: { type: "event", pieceVersionId: "pv-1", partId: "part-1", measureId: "measure-1-1", staffId: "staff-1-1", voiceId: "voice-1-1-1", eventId: "event-1" },
      pitch: { step: "F", alter: 1, octave: 4 },
    }, measures)).toBe("Rettelse (takt 1): tone → F♯4");
  });
});
