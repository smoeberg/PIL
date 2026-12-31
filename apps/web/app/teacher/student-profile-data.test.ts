import test from "node:test";
import assert from "node:assert/strict";
import { getTeacherStudentProfileData } from "./student-profile-data.js";
import type { Assignment, Feedback, PracticeSession } from "../../lib/auth.js";

const assignment = (id: string, relationshipId: string) => ({
  id, title: id, relationship: { id: relationshipId },
  pieceVersion: { id: "version", piece: { title: "Stykke", composer: null } },
  levelGoal: null, passages: [], steps: [],
}) as unknown as Assignment;

const session = (id: string, studentId: string, assignmentId: string, startedAt: string, reflectionShared = false) => ({
  id, studentId, assignmentId, startedAt, endedAt: null, reflection: reflectionShared ? "Delt refleksion" : null, reflectionShared,
  progress: [], assignment: { steps: [] },
}) as unknown as PracticeSession;

const feedback = (id: string, assignmentId: string) => ({
  id, assignmentId, assignment: { id: assignmentId, title: assignmentId }, createdAt: "2026-12-15T10:00:00Z",
}) as Feedback;

test("teacher student profile includes only data from the selected active relationship and student", () => {
  const result = getTeacherStudentProfileData({
    relationshipId: "relationship-a",
    studentId: "student-a",
    assignments: [assignment("assignment-a", "relationship-a"), assignment("assignment-b", "relationship-b")],
    sessions: [
      session("session-new", "student-a", "assignment-a", "2026-12-15T12:00:00Z"),
      session("session-old", "student-a", "assignment-a", "2026-12-14T12:00:00Z"),
      session("session-other-student", "student-b", "assignment-a", "2026-12-15T13:00:00Z"),
      session("session-other-assignment", "student-a", "assignment-b", "2026-12-15T14:00:00Z"),
      session("session-shared-old", "student-a", "assignment-b", "2026-12-15T15:00:00Z", true),
    ],
    feedback: [feedback("feedback-a", "assignment-a"), feedback("feedback-b", "assignment-b")],
  });
  assert.deepEqual(result.assignments.map((item) => item.id), ["assignment-a"]);
  assert.deepEqual(result.sessions.map((item) => item.id), ["session-shared-old", "session-new", "session-old"]);
  assert.deepEqual(result.feedback.map((item) => item.id), ["feedback-without-assignment", "feedback-a"]);
});

test("teacher student profile handles undefined input arrays", () => {
  const result = getTeacherStudentProfileData({
    relationshipId: "relationship-a",
    studentId: "student-a",
    assignments: undefined,
    sessions: undefined,
    feedback: undefined,
  });
  assert.deepEqual(result.assignments, []);
  assert.deepEqual(result.sessions, []);
  assert.deepEqual(result.feedback, []);
});

test("teacher student profile keeps feedback when the assignment relation is not included in the API response", () => {
  const missingAssignment = {
    id: "feedback-without-assignment",
    assignmentId: "assignment-a",
    assignment: undefined,
    createdAt: "2026-12-15T10:00:00Z",
  } as unknown as Feedback;
  const result = getTeacherStudentProfileData({
    relationshipId: "relationship-a",
    studentId: "student-a",
    assignments: [assignment("assignment-a", "relationship-a")],
    sessions: [],
    feedback: [missingAssignment, feedback("feedback-a", "assignment-a")],
  });
  assert.deepEqual(result.feedback.map((item) => item.id), ["feedback-a"]);
});
