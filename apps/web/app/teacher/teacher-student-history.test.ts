import test from "node:test";
import assert from "node:assert/strict";
import { buildTeacherStudentHistory } from "./teacher-student-history.js";
import type { Feedback, PracticeSession, StudentProgressionEvent } from "../../lib/auth.js";

const session = (overrides: Partial<PracticeSession> = {}) => ({
  id: "session-1",
  studentId: "student-1",
  assignmentId: "assignment-1",
  startedAt: "2026-12-10T10:00:00.000Z",
  endedAt: "2026-12-10T10:20:00.000Z",
  reflection: "Jeg skal øve langsommere",
  progress: [{ stepId: "step-1", completed: true }],
  assignment: { steps: [{ id: "step-1", position: 1, title: "Øv", instruction: null }] },
  ...overrides,
}) as unknown as PracticeSession;

const progression = {
  id: "decision-1",
  decision: "ADVANCE_LEVEL",
  approvedStatus: null,
  createdAt: "2026-12-12T10:00:00.000Z",
  goal: null,
  fromLevel: { number: 1, title: "Begynder" },
  toLevel: { number: 2, title: "Let øvet" },
} as unknown as StudentProgressionEvent;

const feedback = (status: Feedback["status"], id: string, createdAt: string) => ({
  id,
  content: "God rytme",
  status,
  source: "TEACHER",
  positionSec: null,
  anchor: null,
  createdAt,
  assignment: { id: "assignment-1", title: "Vals" },
  createdBy: { id: "teacher-1", displayName: "Lærer" },
  audioAsset: null,
}) as unknown as Feedback;

test("teacher history combines sessions, approved progression and feedback chronologically", () => {
  const history = buildTeacherStudentHistory({
    sessions: [session()],
    progressionEvents: [progression],
    feedback: [feedback("SHARED", "feedback-1", "2026-12-14T10:00:00.000Z")],
    assignmentTitles: new Map([["assignment-1", "Vals"]]),
  });
  assert.deepEqual(history.map((event) => event.kind), ["feedback", "progression", "practice"]);
  assert.match(history[2].description, /Elevens delte refleksion/);
  assert.match(history[2].description, /1 af 1 trin/);
});

test("teacher history clearly labels drafts and active sessions and excludes invalid dates", () => {
  const history = buildTeacherStudentHistory({
    sessions: [session({ id: "active", endedAt: null, reflection: null })],
    progressionEvents: [],
    feedback: [
      feedback("DRAFT", "draft", "2026-12-15T10:00:00.000Z"),
      feedback("SHARED", "invalid-date", "not-a-date"),
    ],
    assignmentTitles: new Map([["assignment-1", "Vals"]]),
  });
  assert.equal(history.length, 2);
  assert.equal(history[0].status, "Kladde – ikke delt");
  assert.equal(history[1].status, "I gang");
  assert.match(history[1].description, /Sessionen er stadig i gang/);
});


test("teacher history includes private journal entries on their lesson date", () => {
  const history = buildTeacherStudentHistory({
    sessions: [],
    progressionEvents: [],
    feedback: [],
    assignmentTitles: new Map(),
    journalEntries: [{
      id: "journal-1", lessonDate: "2026-12-16T12:00:00.000Z",
      summary: "Arbejdede med frasering", observations: "Tempoet var stabilt",
      agreements: "Øv langsomt", nextSteps: "Følg op næste gang", createdAt: "2026-12-16T13:00:00.000Z",
    }],
  });
  assert.equal(history.length, 1);
  assert.equal(history[0].kind, "journal");
  assert.equal(history[0].occurredAt, "2026-12-16T12:00:00.000Z");
  assert.match(history[0].title, /Arbejdede med frasering/);
  assert.match(history[0].description, /Tempoet var stabilt/);
  assert.match(history[0].description, /Følg op næste gang/);
  assert.equal(history[0].status, "Privat journal");
});

test("teacher history handles missing or invalid journal dates and summaries", () => {
  const history = buildTeacherStudentHistory({
    sessions: [],
    progressionEvents: [],
    feedback: [],
    assignmentTitles: new Map(),
    journalEntries: [
      {
        id: "journal-missing",
        lessonDate: undefined as unknown as string,
        summary: undefined as unknown as string,
        observations: "",
        agreements: "",
        nextSteps: "",
        createdAt: "2026-12-16T13:00:00.000Z",
      },
      {
        id: "journal-invalid",
        lessonDate: "not-a-date",
        summary: "Ugyldig dato",
        observations: "",
        agreements: "",
        nextSteps: "",
        createdAt: "2026-12-16T14:00:00.000Z",
      },
    ],
  });
  assert.equal(history.length, 2);
  const missing = history.find((event) => event.id === "journal:journal-missing");
  assert.equal(missing?.occurredAt, "2026-12-16T13:00:00.000Z");
  assert.match(missing?.title ?? "", /Undervisning ·/);
  const invalid = history.find((event) => event.id === "journal:journal-invalid");
  assert.equal(invalid?.occurredAt, "2026-12-16T14:00:00.000Z");
});
