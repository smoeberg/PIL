export const ANALYSIS_JOB_PHASES = [
  "QUEUED",
  "RUNNING",
  "TRANSCRIBING",
  "ALIGNING",
  "ANALYZING",
  "RETRYING",
  "ABSTAINED",
  "COMPLETED",
  "FAILED",
] as const;

export type AnalysisJobPhase = (typeof ANALYSIS_JOB_PHASES)[number];

const transitions: Record<AnalysisJobPhase, readonly AnalysisJobPhase[]> = {
  QUEUED: ["RUNNING"],
  RUNNING: ["TRANSCRIBING", "COMPLETED", "RETRYING", "FAILED"],
  TRANSCRIBING: ["ALIGNING", "RETRYING", "FAILED"],
  ALIGNING: ["ANALYZING", "RETRYING", "FAILED"],
  ANALYZING: ["ABSTAINED", "COMPLETED", "RETRYING", "FAILED"],
  RETRYING: ["FAILED"],
  ABSTAINED: ["COMPLETED"],
  COMPLETED: [],
  FAILED: [],
};

export function canTransitionAnalysisJobPhase(
  from: AnalysisJobPhase,
  to: AnalysisJobPhase,
): boolean {
  return transitions[from].includes(to);
}

export function allowedAnalysisJobPhaseTransitions(
  from: AnalysisJobPhase,
): readonly AnalysisJobPhase[] {
  return transitions[from];
}
