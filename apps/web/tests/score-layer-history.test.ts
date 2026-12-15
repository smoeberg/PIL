import { describe, expect, it } from "vitest";

import { buildScoreLayerHistory, type ScoreLayerHistoryItem } from "../app/score-layer-history";
import type { ScoreLayer, ScoreLayerRevision } from "../lib/auth";
import type { ScoreMeasure } from "../app/score-events";

const measures: ScoreMeasure[] = [
  { id: "measure-1-1", partId: "part-1", index: 0, sourceNumber: "1", staffIds: ["staff-1-1"], voiceIds: ["voice-1-1-1"] },
];

const anchor = { type: "measure" as const, pieceVersionId: "pv-1", partId: "part-1", measureId: "measure-1-1" };

function revision(input: {
  id: string;
  revision: number;
  createdById: string;
  createdAt: string;
  parentRevisionId: string | null;
  entries: unknown[];
}): ScoreLayerRevision {
  return {
    ...input,
    createdBy: { displayName: input.createdById === "teacher-1" ? "Lærer Anna" : "Elev Bo" },
    content: { schema: "pil.score-layer-content", version: 1, entries: input.entries as ScoreLayerRevision["content"]["entries"] },
  };
}

const layer: ScoreLayer = {
  id: "layer-1",
  kind: "STUDENT",
  basePieceVersionId: "pv-1",
  currentRevision: 4,
  revisions: [
    revision({ id: "r1", revision: 1, createdById: "student-1", createdAt: "2026-01-01T10:00:00Z", parentRevisionId: null, entries: [] }),
    revision({
      id: "r2", revision: 2, createdById: "student-1", createdAt: "2026-01-02T10:00:00Z", parentRevisionId: "r1",
      entries: [{ id: "corr-1", type: "correction", operation: "set_pitch", target: { type: "event", pieceVersionId: "pv-1", partId: "part-1", measureId: "measure-1-1", staffId: "staff-1-1", voiceId: "voice-1-1-1", eventId: "event-1" }, pitch: { step: "F", alter: 1, octave: 4 } }],
    }),
    revision({
      id: "r3", revision: 3, createdById: "student-1", createdAt: "2026-01-03T10:00:00Z", parentRevisionId: "r2",
      entries: [
        { id: "corr-1", type: "correction", operation: "set_pitch", target: { type: "event", pieceVersionId: "pv-1", partId: "part-1", measureId: "measure-1-1", staffId: "staff-1-1", voiceId: "voice-1-1-1", eventId: "event-1" }, pitch: { step: "G", alter: 0, octave: 4 } },
        { id: "note-1", type: "annotation", anchor, kind: "comment", text: "Husk tempoet" },
      ],
    }),
    revision({
      id: "r4", revision: 4, createdById: "student-1", createdAt: "2026-01-04T10:00:00Z", parentRevisionId: "r3",
      entries: [
        { id: "corr-1", type: "correction", operation: "set_pitch", target: { type: "event", pieceVersionId: "pv-1", partId: "part-1", measureId: "measure-1-1", staffId: "staff-1-1", voiceId: "voice-1-1-1", eventId: "event-1" }, pitch: { step: "G", alter: 0, octave: 4 } },
      ],
    }),
  ],
  proposals: [
    {
      id: "p-1", status: "ACCEPTED", targetRevisionId: "r2",
      changes: { schema: "pil.score-layer-proposal", version: 1, targetEntryId: "corr-1", changes: [] },
      reason: "Tonen skal være en ren G", createdById: "teacher-1", createdBy: { displayName: "Lærer Anna" }, createdAt: "2026-01-02T12:00:00Z",
      decidedBy: { displayName: "Elev Bo" }, decidedAt: "2026-01-03T10:00:00Z", acceptedRevisionId: "r3",
    },
  ],
};

describe("buildScoreLayerHistory", () => {
  it("viser hvem, hvornår, lag, forældrerevision, ændringer og begrundelse", () => {
    const history = buildScoreLayerHistory(layer, measures, { userId: "student-1" });
    expect(history.map((item) => item.revision)).toEqual([1, 2, 3, 4]);

    const [first, second, third, fourth] = history;
    expect(first.parentRevision).toBeNull();
    expect(first.changes).toEqual(["Tom startrevision"]);
    expect(first.layerLabel).toBe("elevlaget");

    expect(second.parentRevision).toBe(1);
    expect(second.parentRevisionId).toBe("r1");
    expect(second.authorLabel).toBe("dig");
    expect(second.changes).toEqual(["Tilføjet: Rettelse (takt 1): tone → F♯4"]);
    expect(second.reason).toBeNull();

    expect(third.parentRevision).toBe(2);
    expect(third.changes).toEqual(["Ændret: Rettelse (takt 1): tone → G4", "Tilføjet: Note (takt 1): Husk tempoet"]);
    expect(third.reason).toBe("Tonen skal være en ren G");
    expect(fourth.parentRevision).toBe(3);
    expect(fourth.parentRevisionId).toBe("r3");
    expect(fourth.changes).toEqual(["Fjernet: Note (takt 1): Husk tempoet"]);
  });

  it("markerer forfatterskab ud fra den indloggede bruger", () => {
    const history: ScoreLayerHistoryItem[] = buildScoreLayerHistory(layer, measures, { userId: "teacher-1" });
    expect(history[1].authorLabel).toBe("Eleven: Elev Bo");
  });
});
