import { describe, expect, it } from "vitest";

import type { Assignment, Feedback, Note, PracticeSession, Relationship, StudentProgressionEvent } from "../lib/auth";
import { buildPreviousTeacherHistory, buildStudentHistory } from "../app/student/student-history";

describe("buildStudentHistory", () => {
  it("samler sessioner, godkendt progression, delt feedback og private noter i datoorden", () => {
    const sessions = [
      {
        id: "session-1",
        assignmentId: "assignment-1",
        studentId: "student-1",
        startedAt: "2026-12-10T10:00:00.000Z",
        endedAt: "2026-12-10T10:25:00.000Z",
        reflection: "Det gik godt",
        progress: [{ stepId: "step-1", completed: true }],
        assignment: { steps: [{ id: "step-1", position: 1, title: "Øv langsomt", instruction: null }] },
      },
      {
        id: "session-active",
        assignmentId: "assignment-1",
        startedAt: "2026-12-15T10:00:00.000Z",
        endedAt: null,
        reflection: null,
        progress: [],
        assignment: { steps: [] },
      },
    ] as unknown as PracticeSession[];
    const progressionEvents = [{
      id: "decision-1",
      decision: "ADVANCE_LEVEL",
      approvedStatus: null,
      createdAt: "2026-12-12T10:00:00.000Z",
      goal: null,
      fromLevel: { number: 1, title: "Begynder" },
      toLevel: { number: 2, title: "Let øvet" },
    }] as unknown as StudentProgressionEvent[];
    const feedback = [{
      id: "feedback-1",
      content: "Flot arbejde med rytmen.",
      status: "SHARED",
      source: "TEACHER",
      positionSec: null,
      anchor: null,
      createdAt: "2026-12-14T10:00:00.000Z",
      assignment: { id: "assignment-1", title: "Første vals" },
      createdBy: { id: "teacher-1", displayName: "Lærer" },
      audioAsset: null,
    }] as unknown as Feedback[];
    const notes = [{
      id: "note-1",
      content: "Husk at holde tempoet roligt.",
      anchor: null,
      createdAt: "2026-12-15T10:00:00.000Z",
      updatedAt: "2026-12-15T10:00:00.000Z",
      assignment: { id: "assignment-1", title: "Første vals" },
    }] as unknown as Note[];

    const events = buildStudentHistory({
      sessions,
      progressionEvents,
      feedback,
      notes,
      assignments: [{ id: "assignment-1", title: "Første vals" }],
    });

    expect(events.map((event) => event.kind)).toEqual(["note", "feedback", "progression", "practice"]);
    expect(events.map((event) => event.occurredAt)).toEqual([
      "2026-12-15T10:00:00.000Z",
      "2026-12-14T10:00:00.000Z",
      "2026-12-12T10:00:00.000Z",
      "2026-12-10T10:25:00.000Z",
    ]);
    expect(events[3].description).toContain("25 min.");
    expect(events[3].description).toContain("1 af 1 trin gennemført");
    expect(events[0].kind).toBe("note");
    expect(events[1].feedback?.content).toBe("Flot arbejde med rytmen.");
    expect(events.some((event) => event.id.includes("session-active"))).toBe(false);
  });

  it("ignorerer hændelser med ugyldige datoer", () => {
    const events = buildStudentHistory({
      sessions: [],
      progressionEvents: [],
      feedback: [],
      notes: [{
        id: "bad-date",
        content: "Note",
        anchor: null,
        createdAt: "not-a-date",
        updatedAt: "not-a-date",
        assignment: null,
      }] as unknown as Note[],
      assignments: [],
    });
    expect(events).toEqual([]);
  });
});

describe("buildPreviousTeacherHistory", () => {
  it("grupperer kun afsluttede relationer med deres egne lektier", () => {
    const relationships = [
      {
        id: "relationship-active",
        status: "ACTIVE",
        startsAt: "2026-09-01T00:00:00.000Z",
        endsAt: null,
        teacher: { id: "teacher-current", displayName: "Nuværende Lærer", email: "current@example.test" },
      },
      {
        id: "relationship-ended",
        status: "ENDED",
        startsAt: "2026-01-01T00:00:00.000Z",
        endsAt: "2026-06-01T00:00:00.000Z",
        teacher: { id: "teacher-old", displayName: "Tidligere Lærer", email: "old@example.test" },
      },
      {
        id: "relationship-declined",
        status: "DECLINED",
        startsAt: null,
        endsAt: "2026-07-01T00:00:00.000Z",
        teacher: { id: "teacher-declined", displayName: "Afvist Lærer", email: "declined@example.test" },
      },
      {
        id: "relationship-revoked",
        status: "REVOKED",
        startsAt: null,
        endsAt: "2026-08-01T00:00:00.000Z",
        teacher: { id: "teacher-revoked", displayName: "Tidligere Lærer 2", email: "revoked@example.test" },
      },
    ] as unknown as Relationship[];
    const assignments = [
      { id: "assignment-active", title: "Nuværende lektie", relationship: { id: "relationship-active" } },
      { id: "assignment-old-1", title: "Tidligere vals", relationship: { id: "relationship-ended" } },
      { id: "assignment-old-2", title: "Tidligere etude", relationship: { id: "relationship-ended" } },
      { id: "assignment-declined", title: "Afvist lektie", relationship: { id: "relationship-declined" } },
    ] as unknown as Assignment[];

    const history = buildPreviousTeacherHistory({ relationships, assignments });

    expect(history).toEqual([{
      relationshipId: "relationship-ended",
      teacherName: "Tidligere Lærer",
      startsAt: "2026-01-01T00:00:00.000Z",
      endsAt: "2026-06-01T00:00:00.000Z",
      assignments: [
        { id: "assignment-old-1", title: "Tidligere vals" },
        { id: "assignment-old-2", title: "Tidligere etude" },
      ],
    }]);
  });

  it("beholder afsluttede relationer uden lektier og bruger e-mail som navn", () => {
    const relationships = [{
      id: "relationship-ended",
      status: "ENDED",
      startsAt: null,
      endsAt: null,
      teacher: { id: "teacher-old", displayName: null, email: "old@example.test" },
    }] as unknown as Relationship[];

    expect(buildPreviousTeacherHistory({ relationships, assignments: null })).toEqual([{
      relationshipId: "relationship-ended",
      teacherName: "old@example.test",
      startsAt: null,
      endsAt: null,
      assignments: [],
    }]);
  });
});
