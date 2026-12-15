import { describe, expect, it } from "vitest";
import type { StudentProgression } from "../../lib/auth";
import { buildStudentProgressionSummary } from "./progression-summary";

const progression = {
  id: "profile-1",
  currentLevelId: "level-1",
  targetLevelId: "level-2",
  currentLevel: { number: 1, title: "Begynder" },
  targetLevel: { number: 2, title: "Let øvet" },
  history: [
    {
      id: "decision-1",
      decision: "APPROVE_GOAL",
      approvedStatus: "ACHIEVED",
      createdAt: "2026-12-14T10:00:00.000Z",
      goal: { title: "Spil C-dur-skala", area: { title: "Teknik" } },
      fromLevel: null,
      toLevel: null,
    },
  ],
  areaProgress: [
    {
      id: "progress-1",
      status: "IN_PROGRESS",
      updatedAt: "2026-12-14T10:00:00.000Z",
      area: { id: "area-1", code: "TECHNIQUE", title: "Teknik" },
      goal: { id: "goal-1", code: "SCALE", title: "Spil C-dur-skala", description: "Spil skalaen jævnt med begge hænder." },
    },
    {
      id: "progress-2",
      status: "NOT_STARTED",
      updatedAt: "2026-12-13T10:00:00.000Z",
      area: { id: "area-2", code: "RHYTHM", title: "Rytme" },
      goal: { id: "goal-2", code: "PULSE", title: "Hold en stabil puls", description: "Hold pulsen gennem hele frasen." },
    },
    {
      id: "progress-3",
      status: "ACHIEVED",
      updatedAt: "2026-12-12T10:00:00.000Z",
      area: { id: "area-1", code: "TECHNIQUE", title: "Teknik" },
      goal: { id: "goal-3", code: "POSTURE", title: "God spilleholdning", description: null },
    },
  ],
} satisfies StudentProgression;

const assignments = [
  {
    id: "assignment-1",
    title: "C-dur og fingersætning",
    levelGoal: { id: "goal-1" },
  },
] satisfies { id: string; title: string; levelGoal: { id: string } | null }[];

describe("buildStudentProgressionSummary", () => {
  it("identifies active focus, next goals and completed goals from teacher-approved progression", () => {
    const summary = buildStudentProgressionSummary(progression, assignments);

    expect(summary.activeGoals).toHaveLength(1);
    expect(summary.activeGoals[0].goal.title).toBe("Spil C-dur-skala");
    expect(summary.activeGoals[0].assignment).toEqual({
      id: "assignment-1",
      title: "C-dur og fingersætning",
    });
    expect(summary.nextGoals.map((item) => item.goal.title)).toEqual(["Hold en stabil puls"]);
    expect(summary.achievedCount).toBe(1);
    expect(summary.totalCount).toBe(3);
    expect(summary.history).toHaveLength(1);
    expect(summary.history[0].goal?.title).toBe("Spil C-dur-skala");
  });

  it("does not invent an assignment when a goal is not linked to a current assignment", () => {
    const summary = buildStudentProgressionSummary(progression, null);

    expect(summary.activeGoals[0].assignment).toBeNull();
    expect(summary.nextGoals[0].assignment).toBeNull();
  });

  it("returns empty focus and next steps when no teacher-approved goals exist", () => {
    const emptyProgression = { ...progression, areaProgress: [] };
    const summary = buildStudentProgressionSummary(emptyProgression, []);

    expect(summary.activeGoals).toEqual([]);
    expect(summary.nextGoals).toEqual([]);
    expect(summary.achievedCount).toBe(0);
    expect(summary.totalCount).toBe(0);
    expect(summary.history).toHaveLength(1);
  });
});
