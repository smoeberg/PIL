import type { Assignment, Feedback, Note, PracticeSession, Relationship, StudentProgressionEvent } from "../../lib/auth";

export type StudentHistoryKind = "practice" | "progression" | "feedback" | "note";

export type StudentHistoryEvent = {
  id: string;
  kind: StudentHistoryKind;
  occurredAt: string;
  title: string;
  description: string;
  feedback?: Feedback;
};

type HistoryInput = {
  sessions: PracticeSession[];
  progressionEvents: StudentProgressionEvent[];
  feedback: Feedback[];
  notes: Note[];
  assignments: Pick<Assignment, "id" | "title">[];
};

const progressionStatusLabels: Record<NonNullable<StudentProgressionEvent["approvedStatus"]>, string> = {
  NOT_STARTED: "Ikke påbegyndt",
  IN_PROGRESS: "I gang",
  ACHIEVED: "Gennemført",
};

export function buildStudentHistory(input: HistoryInput): StudentHistoryEvent[] {
  const assignmentTitles = new Map(input.assignments.map((assignment) => [assignment.id, assignment.title]));
  const events: StudentHistoryEvent[] = [];

  for (const session of input.sessions) {
    if (!session.endedAt) continue;
    const duration = Math.max(0, Math.round((Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 60000));
    const completed = session.progress.filter((item) => item.completed).length;
    const total = session.assignment.steps.length;
    const title = assignmentTitles.get(session.assignmentId) ?? "Øvesession";
    const reflection = session.reflection?.trim();
    events.push({
      id: `practice:${session.id}`,
      kind: "practice",
      occurredAt: session.endedAt,
      title: `Du afsluttede: ${title}`,
      description: `${duration} min. · ${completed} af ${total} trin gennemført${reflection ? ` · “${reflection}”` : ""}`,
    });
  }

  for (const decision of input.progressionEvents) {
    const advanced = decision.decision === "ADVANCE_LEVEL" && decision.toLevel;
    const title = advanced
      ? `Du rykkede til niveau ${decision.toLevel!.number} – ${decision.toLevel!.title}`
      : decision.goal?.title ?? "Dit læringsmål blev opdateret";
    const detail = advanced
      ? decision.fromLevel
        ? `Fra niveau ${decision.fromLevel.number} – ${decision.fromLevel.title}`
        : "Nyt niveau godkendt af din lærer"
      : [decision.goal?.area.title, decision.approvedStatus ? progressionStatusLabels[decision.approvedStatus] : "Lærerbeslutning"]
          .filter(Boolean)
          .join(" · ");
    events.push({
      id: `progression:${decision.id}`,
      kind: "progression",
      occurredAt: decision.createdAt,
      title,
      description: detail,
    });
  }

  for (const item of input.feedback) {
    const source = item.source === "AI_SUGGESTION" ? "AI-forslag delt af din lærer" : "Feedback fra din lærer";
    const assignment = item.assignment?.title;
    events.push({
      id: `feedback:${item.id}`,
      kind: "feedback",
      occurredAt: item.createdAt,
      title: assignment ? `${source} · ${assignment}` : source,
      description: item.content,
      feedback: item,
    });
  }

  for (const note of input.notes) {
    const assignment = note.assignment?.title;
    events.push({
      id: `note:${note.id}`,
      kind: "note",
      occurredAt: note.createdAt,
      title: "Din private note",
      description: assignment ? `${assignment} · ${note.content}` : note.content,
    });
  }

  return events
    .filter((event) => Number.isFinite(Date.parse(event.occurredAt)))
    .sort((left, right) => Date.parse(right.occurredAt) - Date.parse(left.occurredAt) || left.id.localeCompare(right.id));
}

export function buildPreviousTeacherHistory(input: {
  relationships: Relationship[];
  assignments: Pick<Assignment, "id" | "title" | "relationship">[] | null;
}) {
  const assignmentsByRelationship = new Map<string, { id: string; title: string }[]>();
  for (const assignment of input.assignments ?? []) {
    const related = assignmentsByRelationship.get(assignment.relationship.id) ?? [];
    related.push({ id: assignment.id, title: assignment.title });
    assignmentsByRelationship.set(assignment.relationship.id, related);
  }

  return input.relationships
    .filter((relationship) => relationship.status === "ENDED")
    .map((relationship) => ({
      relationshipId: relationship.id,
      teacherName: relationship.teacher.displayName ?? relationship.teacher.email ?? "Ukendt lærer",
      startsAt: relationship.startsAt,
      endsAt: relationship.endsAt,
      assignments: assignmentsByRelationship.get(relationship.id) ?? [],
    }));
}
