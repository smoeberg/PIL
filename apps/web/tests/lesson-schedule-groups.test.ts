import { describe, expect, it } from "vitest";
import { groupLessonsByPeriod } from "../app/student/lesson-schedule-groups";

const NOW = new Date("2026-12-28T10:00:00.000Z");

function lesson(id: string, startsAt: string, timeZone = "UTC") {
  return { id, startsAt, timeZone };
}

describe("groupLessonsByPeriod", () => {
  it("groups lessons into today, this week and later by calendar day", () => {
    const groups = groupLessonsByPeriod([
      lesson("today", "2026-12-28T15:00:00.000Z"),
      lesson("week", "2026-12-30T10:00:00.000Z"),
      lesson("later", "2027-01-20T10:00:00.000Z"),
    ], NOW);
    expect(groups.map((group) => [group.key, group.lessons.map((item) => item.id)])).toEqual([
      ["today", ["today"]],
      ["week", ["week"]],
      ["later", ["later"]],
    ]);
  });

  it("treats the next seven days as this week and day eight as later", () => {
    const groups = groupLessonsByPeriod([
      lesson("day7", "2027-01-04T10:00:00.000Z"),
      lesson("day8", "2027-01-05T10:00:00.000Z"),
    ], NOW);
    expect(groups.map((group) => [group.key, group.lessons.map((item) => item.id)])).toEqual([
      ["week", ["day7"]],
      ["later", ["day8"]],
    ]);
  });

  it("omits empty groups and preserves lesson order", () => {
    const groups = groupLessonsByPeriod([
      lesson("b", "2026-12-28T12:00:00.000Z"),
      lesson("a", "2026-12-28T11:00:00.000Z"),
    ], NOW);
    expect(groups).toHaveLength(1);
    expect(groups[0].key).toBe("today");
    expect(groups[0].lessons.map((item) => item.id)).toEqual(["b", "a"]);
  });

  it("uses the lesson's own time zone for the calendar day", () => {
    const groups = groupLessonsByPeriod([
      lesson("utc", "2026-12-28T23:30:00.000Z", "UTC"),
      lesson("copenhagen", "2026-12-28T23:30:00.000Z", "Europe/Copenhagen"),
    ], NOW);
    expect(groups.map((group) => [group.key, group.lessons.map((item) => item.id)])).toEqual([
      ["today", ["utc"]],
      ["week", ["copenhagen"]],
    ]);
  });

  it("returns an empty array when there are no lessons", () => {
    expect(groupLessonsByPeriod([], NOW)).toEqual([]);
  });
});
