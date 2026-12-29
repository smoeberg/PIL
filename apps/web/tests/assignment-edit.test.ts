import { describe, expect, it } from "vitest";
import { buildAssignmentPatch, goalsFromProgression, toDatetimeLocal } from "../app/teacher/assignment-edit";
import type { TeacherProgression } from "../lib/auth";

describe("toDatetimeLocal", () => {
  it("formats an ISO timestamp as datetime-local in local time", () => {
    const iso = new Date(2026, 11, 28, 15, 30).toISOString();
    expect(toDatetimeLocal(iso)).toBe("2026-12-28T15:30");
  });
});

describe("buildAssignmentPatch", () => {
  it("trims text fields and converts empty optional fields to null", () => {
    expect(buildAssignmentPatch({ title: "  Ny titel  ", instructions: "  ", dueAt: "", levelGoalId: "" })).toEqual({
      title: "Ny titel",
      instructions: null,
      dueAt: null,
      levelGoalId: null,
    });
  });

  it("converts the local datetime to ISO and keeps the selected goal", () => {
    const patch = buildAssignmentPatch({
      title: "Lektie",
      instructions: "Øv roligt.",
      dueAt: "2026-12-28T15:30",
      levelGoalId: "goal-1",
    });
    expect(patch.instructions).toBe("Øv roligt.");
    expect(patch.dueAt).toBe(new Date("2026-12-28T15:30").toISOString());
    expect(patch.levelGoalId).toBe("goal-1");
  });
});

describe("goalsFromProgression", () => {
  const progression = {
    currentLevel: {
      number: 2, title: "Begynder",
      areas: [{ id: "area-1", code: "TECH", title: "Teknik", goals: [{ id: "goal-1", code: "G1", title: "Spil jævnt", description: null }] }],
    },
    targetLevel: {
      number: 4, title: "Øvet",
      areas: [{ id: "area-1", code: "TECH", title: "Teknik", goals: [{ id: "goal-1", code: "G1", title: "Spil jævnt", description: null }, { id: "goal-2", code: "G2", title: "Hold tempoet", description: null }] }],
    },
  } as unknown as TeacherProgression;

  it("collects goals from current and target level without duplicates", () => {
    expect(goalsFromProgression(progression)).toEqual([
      { id: "goal-1", title: "Spil jævnt", areaTitle: "Teknik" },
      { id: "goal-2", title: "Hold tempoet", areaTitle: "Teknik" },
    ]);
  });

  it("returns an empty list without a progression", () => {
    expect(goalsFromProgression(null)).toEqual([]);
    expect(goalsFromProgression(undefined)).toEqual([]);
  });
});
