import type { Feedback, PracticeSession, StudentProgressionEvent } from "../../lib/auth";

export type TeacherHistoryKind = "practice" | "progression" | "feedback";

export type TeacherHistoryEvent = {
  id: string;
  kind: TeacherHistoryKind;
  occurredAt: string;
  title: string;
  description: string;
  status?: string;
};

type Input = {
  sessions: PracticeSession[];
  progressionEvents: StudentProgressionEvent[];
  feedback: Feedback[];
  assignmentTitles: Map<string, string>;
};

const statusLabels: Record<NonNullable<StudentProgressionEvent["approvedStatus"]>, string> = {
  NOT_STARTED: "Ikke påbegyndt",
  IN_PROGRESS: "I gang",
  ACHIEVED: "Godkendt",
};

function duration(startedAt: string, endedAt: string | null): string {
  if (!endedAt) return "Sessionen er stadig i gang";
  const minutes = Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 60000));
  return minutes < 1 ? "Under 1 min." : `${minutes} min.`;
}

export function buildTeacherStudentHistory(input: Input): TeacherHistoryEvent[] {
  const events: TeacherHistoryEvent[] = [];

  for (const session of input.sessions) {
    const occurredAt = session.endedAt ?? session.startedAt;
    const completed = session.progress.filter((item) => item.completed).length;
    const total = session.assignment.steps.length;
    const reflection = session.reflection?.trim();
    events.push({
      id: `practice:${session.id}`,
      kind: "practice",
      occurredAt,
      title: input.assignmentTitles.get(session.assignmentId) ?? "Øvesession",
      description: [
        duration(session.startedAt, session.endedAt),
        total > 0 ? `${completed} af ${total} trin gennemført` : null,
        reflection ? `Elevens delte refleksion: “${reflection}”` : null,
      ].filter(Boolean).join(" · "),
      status: session.endedAt ? "Afsluttet" : "I gang",
    });
  }

  for (const event of input.progressionEvents) {
    const advanced = event.decision === "ADVANCE_LEVEL" && event.toLevel;
    events.push({
      id: `progression:${event.id}`,
      kind: "progression",
      occurredAt: event.createdAt,
      title: advanced
        ? `Niveau ${event.fromLevel?.number ?? "–"} → ${event.toLevel!.number}: ${event.toLevel!.title}`
        : event.goal?.title ?? "Læringsmål opdateret",
      description: advanced
        ? "Godkendt niveaubeslutning"
        : [event.goal?.area.title, event.approvedStatus ? statusLabels[event.approvedStatus] : "Lærerbeslutning"].filter(Boolean).join(" · "),
      status: "Godkendt",
    });
  }

  for (const item of input.feedback) {
    events.push({
      id: `feedback:${item.id}`,
      kind: "feedback",
      occurredAt: item.createdAt,
      title: item.source === "AI_SUGGESTION" ? "AI-forslag delt af lærer" : "Lærerfeedback",
      description: [item.assignment?.title, item.content].filter(Boolean).join(" · "),
      status: item.status === "DRAFT" ? "Kladde – ikke delt" : item.status === "ACKNOWLEDGED" ? "Set af eleven" : "Delt med eleven",
    });
  }

  return events
    .filter((event) => Number.isFinite(Date.parse(event.occurredAt)))
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || a.id.localeCompare(b.id));
}
