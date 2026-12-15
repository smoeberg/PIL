import type { StudentProgression } from "../../lib/auth";

type AssignmentGoalReference = { id: string; title: string; levelGoal: { id: string } | null };

export type StudentProgressionGoal = StudentProgression["areaProgress"][number] & {
  assignment: { id: string; title: string } | null;
};

export function buildStudentProgressionSummary(
  progression: StudentProgression,
  assignments: AssignmentGoalReference[] | null,
) {
  const assignmentsByGoal = new Map(
    (assignments ?? [])
      .filter((assignment) => assignment.levelGoal)
      .map((assignment) => [
        assignment.levelGoal!.id,
        { id: assignment.id, title: assignment.title },
      ] as const),
  );

  const attachAssignment = (
    item: StudentProgression["areaProgress"][number],
  ): StudentProgressionGoal => ({
    ...item,
    assignment: assignmentsByGoal.get(item.goal.id) ?? null,
  });

  return {
    activeGoals: progression.areaProgress
      .filter((item) => item.status === "IN_PROGRESS")
      .map(attachAssignment),
    nextGoals: progression.areaProgress
      .filter((item) => item.status === "NOT_STARTED")
      .map(attachAssignment)
      .slice(0, 3),
    achievedCount: progression.areaProgress.filter((item) => item.status === "ACHIEVED").length,
    totalCount: progression.areaProgress.length,
    history: [...progression.history].sort(
      (left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime(),
    ),
  };
}
