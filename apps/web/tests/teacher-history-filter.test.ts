import { describe, expect, it } from "vitest";
import { filterTeacherStudentHistory, type TeacherHistoryEvent, type TeacherHistoryKind } from "../app/teacher/teacher-student-history";

function event(id: string, kind: TeacherHistoryKind): TeacherHistoryEvent {
  return {
    id,
    kind,
    occurredAt: "2026-12-20T10:00:00.000Z",
    title: id,
    description: id,
  };
}

const events = [
  event("practice-1", "practice"),
  event("progression-1", "progression"),
  event("feedback-1", "feedback"),
  event("journal-1", "journal"),
];

describe("filterTeacherStudentHistory", () => {
  it("beholder alle hændelser og deres rækkefølge ved ALL", () => {
    expect(filterTeacherStudentHistory(events, "ALL")).toEqual(events);
  });

  it("filtrerer hver hændelsestype uden at blande dem", () => {
    for (const kind of ["practice", "progression", "feedback", "journal"] as const) {
      expect(filterTeacherStudentHistory(events, kind).map((item) => item.kind)).toEqual([kind]);
    }
  });

  it("returnerer en tom liste når filteret ikke har hændelser", () => {
    expect(filterTeacherStudentHistory([events[0]], "journal")).toEqual([]);
  });
});
