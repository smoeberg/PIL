import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidatedObservationEvidence,
  validateInterpretationEvidence,
} from "./muse-bridge.js";

test("validated Muse evidence requires an allowed kind and confidence >= 0.50", () => {
  assert.equal(isValidatedObservationEvidence({ id: "a", kind: "note_accuracy", confidence: 0.5 }), true);
  assert.equal(isValidatedObservationEvidence({ id: "b", kind: "rhythm", confidence: 0.9 }), true);
  assert.equal(isValidatedObservationEvidence({ id: "c", kind: "tempo", confidence: 0 }), false);
  assert.equal(isValidatedObservationEvidence({ id: "d", kind: "tempo", confidence: null }), false);
  assert.equal(isValidatedObservationEvidence({ id: "e", kind: "other", confidence: 0.9 }), false);
});

test("interpretations require unique, job-local validated observation references", () => {
  const observations = [
    { id: "a", kind: "note_accuracy", confidence: 0.8 },
    { id: "b", kind: "rhythm", confidence: 0.6 },
    { id: "c", kind: "tempo", confidence: 0.4 },
  ];

  assert.equal(validateInterpretationEvidence(["a", "b"], observations), null);
  assert.match(
    validateInterpretationEvidence(undefined, observations) ?? "",
    /requires at least one/,
  );
  assert.match(
    validateInterpretationEvidence(["a", "a"], observations) ?? "",
    /unique/,
  );
  assert.match(
    validateInterpretationEvidence(["missing"], observations) ?? "",
    /belong to this analysis job/,
  );
  assert.match(
    validateInterpretationEvidence(["c"], observations) ?? "",
    /validated Muse observations/,
  );
});
