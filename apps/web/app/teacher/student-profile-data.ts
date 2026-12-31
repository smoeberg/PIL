import type { Assignment, Feedback, PracticeSession } from "../../lib/auth";

export function getTeacherStudentProfileData(input: {
  relationshipId: string;
  studentId: string;
  assignments: Assignment[] | undefined | null;
  sessions: PracticeSession[] | undefined | null;
  feedback: Feedback[] | undefined | null;
}) {
  const assignments = (input.assignments ?? []).filter((item) => item.relationship.id === input.relationshipId);
  const assignmentIds = new Set(assignments.map((item) => item.id));
  return {
    assignments,
    sessions: (input.sessions ?? [])
      .filter((item) => item.studentId === input.studentId && (assignmentIds.has(item.assignmentId) || item.reflectionShared))
      .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)),
    feedback: (input.feedback ?? [])
      .filter((item) => item.assignment?.id != null && assignmentIds.has(item.assignment.id))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
  };
}
