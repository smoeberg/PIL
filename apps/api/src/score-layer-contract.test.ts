import test from "node:test";
import assert from "node:assert/strict";
import {
  assertScoreLayerContentBase,
  assertScoreLayerProposalBase,
  parseScoreLayerContent,
  parseScoreLayerProposalChanges,
} from "../../../packages/database/src/score-layer-contract.js";

const eventAnchor = {
  type: "event",
  pieceVersionId: "piece-version-1",
  partId: "P1",
  measureId: "measure-1",
  staffId: "staff-1",
  voiceId: "voice-1",
  eventId: "event-17",
};

test("score layer content accepts separate annotations and musical corrections", () => {
  const parsed = parseScoreLayerContent({
    schema: "pil.score-layer-content",
    version: 1,
    entries: [
      { id: "annotation-1", type: "annotation", anchor: { type: "measure", pieceVersionId: "piece-version-1", partId: "P1", measureId: "measure-1" }, kind: "instruction", text: "Spil roligt" },
      { id: "correction-1", type: "correction", operation: "set_pitch", target: eventAnchor, pitch: { step: "F", alter: 1, octave: 4 } },
      { id: "correction-2", type: "correction", operation: "insert_note", target: { type: "position", pieceVersionId: "piece-version-1", partId: "P1", measureId: "measure-1", staffId: "staff-1", voiceId: "voice-1", onset: { numerator: 1, denominator: 2 } }, note: { pitch: { step: "C", alter: 0, octave: 4 }, duration: { numerator: 1, denominator: 4 } } },
    ],
  });
  assert.equal(parsed.entries.length, 3);
  assert.equal(parsed.entries[1]?.type, "correction");
});

test("score layer content rejects duplicate entry ids", () => {
  assert.throws(() => parseScoreLayerContent({
    schema: "pil.score-layer-content",
    version: 1,
    entries: [
      { id: "same", type: "annotation", anchor: { type: "measure", pieceVersionId: "pv", partId: "P1", measureId: "m1" }, kind: "comment", text: "A" },
      { id: "same", type: "annotation", anchor: { type: "measure", pieceVersionId: "pv", partId: "P1", measureId: "m1" }, kind: "comment", text: "B" },
    ],
  }), /unique/);
});

test("score layer content rejects non-canonical rational positions", () => {
  assert.throws(() => parseScoreLayerContent({
    schema: "pil.score-layer-content",
    version: 1,
    entries: [{
      id: "insert-1",
      type: "correction",
      operation: "insert_note",
      target: { type: "position", pieceVersionId: "pv", partId: "P1", measureId: "m1", staffId: "s1", voiceId: "v1", onset: { numerator: 2, denominator: 4 } },
      note: { pitch: { step: "C", alter: 0, octave: 4 }, duration: { numerator: 1, denominator: 4 } },
    }],
  }), /canonical/);
});

test("event corrections require stable event anchors", () => {
  assert.throws(() => parseScoreLayerContent({
    schema: "pil.score-layer-content",
    version: 1,
    entries: [{
      id: "pitch-1",
      type: "correction",
      operation: "set_pitch",
      target: { type: "position", pieceVersionId: "pv", partId: "P1", measureId: "m1", staffId: "s1", voiceId: "v1", onset: { numerator: 0, denominator: 1 } },
      pitch: { step: "D", alter: 0, octave: 4 },
    }],
  }), /requires an event anchor/);
});

test("teacher proposals are version-pinned and target one student correction", () => {
  const proposal = parseScoreLayerProposalChanges({
    schema: "pil.score-layer-proposal",
    version: 1,
    targetEntryId: "student-correction-1",
    changes: [{ id: "proposed-change-1", type: "correction", operation: "set_pitch", target: eventAnchor, pitch: { step: "G", alter: 0, octave: 4 } }],
  });
  assert.equal(proposal.targetEntryId, "student-correction-1");
  assert.equal(proposal.changes.length, 1);
});

test("teacher proposals reject empty change sets", () => {
  assert.throws(() => parseScoreLayerProposalChanges({
    schema: "pil.score-layer-proposal",
    version: 1,
    targetEntryId: "student-correction-1",
    changes: [],
  }), /between 1 and/);
});

test("score layer entries cannot point to another immutable base version", () => {
  const content = parseScoreLayerContent({
    schema: "pil.score-layer-content",
    version: 1,
    entries: [{ id: "annotation-1", type: "annotation", anchor: { type: "measure", pieceVersionId: "old-version", partId: "P1", measureId: "m1" }, kind: "comment", text: "Note" }],
  });
  assert.throws(() => assertScoreLayerContentBase(content, "current-version"), /different base piece version/);
});

test("proposal changes cannot point outside the student's immutable base version", () => {
  const proposal = parseScoreLayerProposalChanges({
    schema: "pil.score-layer-proposal",
    version: 1,
    targetEntryId: "student-correction-1",
    changes: [{ id: "change-1", type: "correction", operation: "remove_event", target: { ...eventAnchor, pieceVersionId: "other-version" } }],
  });
  assert.throws(() => assertScoreLayerProposalBase(proposal, "current-version"), /different base piece version/);
});
