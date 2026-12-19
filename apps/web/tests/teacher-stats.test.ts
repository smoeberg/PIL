import { describe, expect, it } from "vitest";

import {
  activeStudentIds,
  mondayOfWeek,
  recentPracticeSessions,
  sessionsOfStudents,
  teacherStats,
  type TeacherLink,
} from "../app/teacher-stats";

function link(relationshipId: string, studentId: string): TeacherLink {
  return { relationshipId, student: { id: studentId, displayName: `Elev ${studentId}` } };
}

describe("mondayOfWeek", () => {
  it("returnerer samme dag, når now er en mandag", () => {
    const monday = new Date(2026, 11, 14, 15, 30);
    const result = mondayOfWeek(monday);
    expect(result.getDay()).toBe(1);
    expect(result.getHours()).toBe(0);
    expect(result.getDate()).toBe(14);
  });

  it("returnerer seneste mandag, når now er en søndag", () => {
    const sunday = new Date(2026, 11, 20, 10, 0);
    const result = mondayOfWeek(sunday);
    expect(result.getDay()).toBe(1);
    expect(result.getDate()).toBe(14);
  });
});

describe("teacherStats", () => {
  const now = new Date(2026, 11, 17, 12, 0); // torsdag
  const teacherOf = [link("rel-1", "elev-1"), link("rel-2", "elev-2")];

  it("tæller kun lektier for aktive relationer, ikke historik eller egen elevrolle", () => {
    const assignments = [
      { id: "a1", relationship: { id: "rel-1" } },
      { id: "a2", relationship: { id: "rel-2" } },
      { id: "gammel", relationship: { id: "rel-sluttet" } },
      { id: "egen", relationship: { id: "rel-som-elev" } },
    ];
    const stats = teacherStats({ now, teacherOf, assignments, sessions: [], progressions: {} });
    expect(stats.assignments).toBe(2);
    expect(stats.students).toBe(2);
  });

  it("tæller kun øvesessioner for aktive elever denne uge", () => {
    const sessions = [
      { id: "s1", studentId: "elev-1", startedAt: new Date(2026, 11, 16, 9, 0).toISOString() },
      { id: "s2", studentId: "elev-2", startedAt: new Date(2026, 11, 10, 9, 0).toISOString() },
      { id: "s3", studentId: "laerer-selv", startedAt: new Date(2026, 11, 16, 9, 0).toISOString() },
      { id: "s4", studentId: "elev-1", startedAt: new Date(2026, 11, 1, 9, 0).toISOString() },
    ];
    const stats = teacherStats({ now, teacherOf, assignments: null, sessions, progressions: {} });
    expect(stats.sessionsThisWeek).toBe(1);
  });

  it("regner elever uden progression eller med forældet progression som stående stille", () => {
    const stale = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000).toISOString();
    const stats = teacherStats({
      now,
      teacherOf,
      assignments: null,
      sessions: [],
      progressions: {
        "elev-1": null,
        "elev-2": { areaProgress: [{ updatedAt: stale }] },
      },
    });
    expect(stats.standingStill).toBe(2);
  });

  it("regner ikke en elev med nylig godkendt progression som stående stille", () => {
    const fresh = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const stats = teacherStats({
      now,
      teacherOf,
      assignments: null,
      sessions: [],
      progressions: {
        "elev-1": { areaProgress: [{ updatedAt: fresh }] },
        "elev-2": { areaProgress: [] },
      },
    });
    expect(stats.standingStill).toBe(1);
  });
});

describe("sessionsOfStudents og recentPracticeSessions", () => {
  const sessions = [
    { id: "s1", studentId: "elev-1", startedAt: new Date(2026, 11, 15, 9, 0).toISOString() },
    { id: "s2", studentId: "elev-2", startedAt: new Date(2026, 11, 16, 9, 0).toISOString() },
    { id: "s3", studentId: "andre", startedAt: new Date(2026, 11, 16, 10, 0).toISOString() },
  ];

  it("filtrerer sessioner til de angivne elever", () => {
    const result = sessionsOfStudents(sessions, ["elev-1", "elev-2"]);
    expect(result.map((session) => session.id)).toEqual(["s1", "s2"]);
  });

  it("sorterer nyeste først og begrænser antallet", () => {
    const result = recentPracticeSessions(sessions, ["elev-1", "elev-2"], 1);
    expect(result.map((session) => session.id)).toEqual(["s2"]);
  });

  it("udleverer aktive elev-id'er", () => {
    expect(activeStudentIds([link("rel-1", "elev-1")])).toEqual(["elev-1"]);
  });

  it("håndterer undefined sessions uden at fejle", () => {
    const result = sessionsOfStudents(undefined, ["elev-1", "elev-2"]);
    expect(result).toEqual([]);
    const recent = recentPracticeSessions(null, ["elev-1"], 3);
    expect(recent).toEqual([]);
  });
});
