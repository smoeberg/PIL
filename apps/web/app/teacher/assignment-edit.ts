import type { TeacherProgression } from "../../lib/auth";

export type AssignmentEditDraft = {
  title: string;
  instructions: string;
  dueAt: string;
  levelGoalId: string;
};

export function toDatetimeLocal(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function buildAssignmentPatch(draft: AssignmentEditDraft) {
  return {
    title: draft.title.trim(),
    instructions: draft.instructions.trim() || null,
    dueAt: draft.dueAt ? new Date(draft.dueAt).toISOString() : null,
    levelGoalId: draft.levelGoalId || null,
  };
}

export function goalsFromProgression(progression: TeacherProgression | null | undefined) {
  if (!progression) return [];
  const goals = new Map<string, { id: string; title: string; areaTitle: string }>();
  for (const level of [progression.currentLevel, progression.targetLevel]) {
    for (const area of level.areas) {
      for (const goal of area.goals) {
        if (!goals.has(goal.id)) goals.set(goal.id, { id: goal.id, title: goal.title, areaTitle: area.title });
      }
    }
  }
  return [...goals.values()];
}
