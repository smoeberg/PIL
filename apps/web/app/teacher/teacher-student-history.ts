import type { Feedback, PracticeSession, StudentProgressionEvent } from "../../lib/auth";

export type TeacherHistoryKind = "practice" | "progression" | "feedback" | "journal";
export type TeacherHistoryFilter = "ALL" | TeacherHistoryKind;

export type TeacherJournalRecord = {
  id: string;
  lessonDate: string;
  scheduledLessonId?: string | null;
  summary: string;
  observations: string;
  agreements: string;
  nextSteps: string;
  createdAt: string;
};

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
  journalEntries?: TeacherJournalRecord[];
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

  for (const entry of input.journalEntries ?? []) {
    const date = typeof entry.lessonDate === "string" ? entry.lessonDate.slice(0, 10) : "";
    const lessonTimestamp = `${date}T12:00:00.000Z`;
    const occurredAt = date && Number.isFinite(Date.parse(lessonTimestamp))
      ? new Date(lessonTimestamp).toISOString()
      : entry.createdAt;
    const summary = typeof entry.summary === "string" ? entry.summary.trim().slice(0, 90) : "";
    events.push({
      id: `journal:${entry.id}`,
      kind: "journal",
      occurredAt,
      title: `Undervisning · ${summary}`,
      description: [
        entry.observations ? `Observationer: ${entry.observations}` : null,
        entry.agreements ? `Aftaler: ${entry.agreements}` : null,
        entry.nextSteps ? `Næste skridt: ${entry.nextSteps}` : null,
      ].filter(Boolean).join(" · ") || "Undervisning registreret i lærerens private journal",
      status: "Privat journal",
    });
  }

  return events
    .filter((event) => Number.isFinite(Date.parse(event.occurredAt)))
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt) || a.id.localeCompare(b.id));
}

export function filterTeacherStudentHistory(events: TeacherHistoryEvent[], filter: TeacherHistoryFilter): TeacherHistoryEvent[] {
  return filter === "ALL" ? events : events.filter((event) => event.kind === filter);
}
