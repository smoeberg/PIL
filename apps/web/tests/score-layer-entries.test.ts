import { describe, expect, it } from "vitest";

import { buildAnnotationEntry, buildCorrectionEntry } from "../app/score-layer-entries";

const event = {
  id: "event-1-1-0",
  partId: "part-1",
  measureId: "measure-1-1",
  staffId: "staff-1-1",
  voiceId: "voice-1-1-1",
};

describe("score-layer-entries", () => {
  it("bygger en set_pitch-correction med komplet event-anchor", () => {
    const entry = buildCorrectionEntry({
      id: "corr-1",
      pieceVersionId: "pv-1",
      event,
      pitch: { step: "F", alter: 1, octave: 4 },
    });
    expect(entry).toEqual({
      id: "corr-1",
      type: "correction",
      operation: "set_pitch",
      target: {
        type: "event",
        pieceVersionId: "pv-1",
        partId: "part-1",
        measureId: "measure-1-1",
        staffId: "staff-1-1",
        voiceId: "voice-1-1-1",
        eventId: "event-1-1-0",
      },
      pitch: { step: "F", alter: 1, octave: 4 },
    });
  });

  it("bygger en annotation ankre'd til taktens part og measureId", () => {
    const entry = buildAnnotationEntry({
      id: "note-1",
      pieceVersionId: "pv-1",
      measure: { id: "measure-1-2", partId: "part-1" },
      kind: "instruction",
      text: "Spil roligt her",
    });
    expect(entry).toEqual({
      id: "note-1",
      type: "annotation",
      anchor: { type: "measure", pieceVersionId: "pv-1", partId: "part-1", measureId: "measure-1-2" },
      kind: "instruction",
      text: "Spil roligt her",
    });
  });
});
