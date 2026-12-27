import assert from "node:assert/strict";
import test from "node:test";
import {
  allowedAnalysisJobPhaseTransitions,
  canTransitionAnalysisJobPhase,
  type AnalysisJobPhase,
} from "./analysis-job-phase.js";

test("allows the normal analysis pipeline", () => {
  const pipeline: AnalysisJobPhase[] = [
    "QUEUED",
    "RUNNING",
    "TRANSCRIBING",
    "ALIGNING",
    "ANALYZING",
    "COMPLETED",
  ];

  for (let i = 0; i < pipeline.length - 1; i += 1) {
    assert.equal(
      canTransitionAnalysisJobPhase(pipeline[i], pipeline[i + 1]),
      true,
      "expected the normal pipeline transition to be allowed",
    );
  }
});

test("allows safe abstention and retry paths", () => {
  assert.equal(canTransitionAnalysisJobPhase("RUNNING", "COMPLETED"), true);
  assert.equal(canTransitionAnalysisJobPhase("ANALYZING", "ABSTAINED"), true);
  assert.equal(canTransitionAnalysisJobPhase("ABSTAINED", "COMPLETED"), false);
  assert.equal(canTransitionAnalysisJobPhase("TRANSCRIBING", "RETRYING"), true);
  assert.equal(canTransitionAnalysisJobPhase("RETRYING", "FAILED"), true);
});

test("rejects illegal phase jumps", () => {
  const illegal: Array<[AnalysisJobPhase, AnalysisJobPhase]> = [
    ["RUNNING", "ANALYZING"],
    ["TRANSCRIBING", "COMPLETED"],
    ["ALIGNING", "ABSTAINED"],
    ["ANALYZING", "TRANSCRIBING"],
    ["ABSTAINED", "ANALYZING"],
    ["COMPLETED", "FAILED"],
    ["FAILED", "RUNNING"],
    ["RETRYING", "RUNNING"],
  ];

  for (const [from, to] of illegal) {
    assert.equal(canTransitionAnalysisJobPhase(from, to), false);
  }
});

test("terminal phases have no outgoing transitions", () => {
  assert.deepEqual(allowedAnalysisJobPhaseTransitions("ABSTAINED"), []);
  assert.deepEqual(allowedAnalysisJobPhaseTransitions("COMPLETED"), []);
  assert.deepEqual(allowedAnalysisJobPhaseTransitions("FAILED"), []);
});
