"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "../../lib/auth";

type TeacherLink = {
  relationshipId: string;
  student: { id: string; displayName: string | null };
};
type Lesson = {
  id: string;
  relationshipId: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED";
  title: string | null;
  relationship: {
    id: string;
    student: { id: string; displayName: string | null };
  };
  assignments: { id: string; title: string; instructions: string | null; dueAt: string | null }[];
};
type Assignment = {
  id: string;
  title: string;
  relationship: { id: string };
  lessonId?: string | null;
};

function localDateTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function formatDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("da-DK", {
    weekday: "long", day: "numeric", month: "long",
    hour: "2-digit", minute: "2-digit", timeZone,
  }).format(new Date(value));
}
function formatTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("da-DK", { hour: "2-digit", minute: "2-digit", timeZone }).format(new Date(value));
}

export default function TeacherLessonCalendar({ teacherOf }: { teacherOf: TeacherLink[] }) {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [relationshipId, setRelationshipId] = useState(teacherOf[0]?.relationshipId ?? "");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [title, setTitle] = useState("");
  const [timeZone, setTimeZone] = useState("Europe/Copenhagen");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [linkChoices, setLinkChoices] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    const [lessonRows, assignmentRows] = await Promise.all([
      apiFetch<Lesson[]>("/lessons"),
      apiFetch<Assignment[]>("/assignments"),
    ]);
    setLessons(lessonRows);
    setAssignments(assignmentRows);
  }, []);

  useEffect(() => {
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (zone) setTimeZone(zone);
    } catch { /* Keep the Danish default if the browser cannot resolve a zone. */ }
    void refresh().catch(() => setNote("Kalenderen kunne ikke indlæses. Prøv at genindlæse siden."));
  }, [refresh]);

  const studentNames = useMemo(
    () => new Map(teacherOf.map((link) => [link.relationshipId, link.student.displayName ?? "Elev"])),
    [teacherOf],
  );
  const sortedLessons = useMemo(
    () => [...lessons].sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    [lessons],
  );

  async function createLesson(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!relationshipId || !startsAt || !endsAt) return;
    setBusy(true);
    setNote(null);
    try {
      await apiFetch<Lesson>("/lessons", {
        method: "POST",
        body: JSON.stringify({
          relationshipId,
          startsAt: new Date(startsAt).toISOString(),
          endsAt: new Date(endsAt).toISOString(),
          timeZone,
          title: title.trim() || undefined,
        }),
      });
      setTitle("");
      setNote("Undervisningstiden er oprettet.");
      await refresh();
    } catch {
      setNote("Undervisningstiden kunne ikke oprettes. Kontrollér tidspunkt og elevens aktive relation.");
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(lesson: Lesson, status: "COMPLETED" | "CANCELLED") {
    setBusy(true);
    setNote(null);
    try {
      await apiFetch<Lesson>(`/lessons/${lesson.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNote(status === "COMPLETED" ? "Lektionen er markeret som gennemført." : "Lektionen er aflyst.");
      await refresh();
    } catch {
      setNote("Lektionen kunne ikke opdateres.");
    } finally {
      setBusy(false);
    }
  }

  async function linkAssignment(lesson: Lesson) {
    const assignmentId = linkChoices[lesson.id];
    if (!assignmentId) return;
    setBusy(true);
    setNote(null);
    try {
      await apiFetch(`/assignments/${assignmentId}`, {
        method: "PATCH",
        body: JSON.stringify({ lessonId: lesson.id }),
      });
      setLinkChoices((current) => ({ ...current, [lesson.id]: "" }));
      setNote("Lektien er knyttet til undervisningstiden.");
      await refresh();
    } catch {
      setNote("Lektien kunne ikke knyttes til undervisningstiden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" id="kalender">
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Undervisningskalender</h2>
          <p className="panel-hint">Planlæg en konkret undervisningstid, og knyt elevens lektier direkte til lektionen.</p>
        </div>
      </div>
      <form className="composer-form" onSubmit={(event) => void createLesson(event)}>
        <label>Elev
          <select required value={relationshipId} onChange={(event) => setRelationshipId(event.target.value)}>
            <option value="" disabled>Vælg elev</option>
            {teacherOf.map((link) => <option key={link.relationshipId} value={link.relationshipId}>{link.student.displayName ?? "Elev"}</option>)}
          </select>
        </label>
        <label>Start
          <input required type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
        </label>
        <label>Slut
          <input required type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
        </label>
        <label style={{ gridColumn: "1 / -1" }}>Titel / fokus (valgfri)
          <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} placeholder="Fx klaverlektion – rytme og frasering" />
        </label>
        <button className="primary-small" type="submit" disabled={busy || !teacherOf.length}>＋ Planlæg undervisning</button>
        <span className="task-desc" style={{ alignSelf: "center" }}>Tider vises i {timeZone}.</span>
      </form>
      {note && <p className="task-desc" role="status" style={{ marginTop: 12 }}>{note}</p>}
      <div className="activity-list" style={{ marginTop: 20 }}>
        {sortedLessons.map((lesson) => {
          const linkedIds = new Set(lesson.assignments.map((assignment) => assignment.id));
          const available = assignments.filter((assignment) =>
            assignment.relationship.id === lesson.relationshipId &&
            !assignment.lessonId &&
            !lessons.some((row) => row.assignments.some((item) => item.id === assignment.id)),
          );
          const studentName = studentNames.get(lesson.relationshipId) ?? lesson.relationship.student.displayName ?? "Elev";
          return (
            <article className="activity-item" key={lesson.id} style={{ borderTop: "1px solid #edf0eb", paddingTop: 14 }}>
              <div className="activity-mark">♪</div>
              <div className="activity-copy" style={{ flex: 1, minWidth: 0 }}>
                <strong>{studentName} · {lesson.title || "Undervisning"}</strong>
                <small>{formatDate(lesson.startsAt, lesson.timeZone)}–{formatTime(lesson.endsAt, lesson.timeZone)} · {lesson.status === "SCHEDULED" ? "Planlagt" : lesson.status === "COMPLETED" ? "Gennemført" : "Aflyst"}</small>
                {lesson.assignments.length > 0 && <div style={{ marginTop: 7 }}>Lektier: {lesson.assignments.map((assignment) => assignment.title).join(", ")}</div>}
                {lesson.status === "SCHEDULED" && (
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", marginTop: 9 }}>
                    {available.length > 0 && <>
                      <select aria-label={`Vælg lektie til ${studentName}`} value={linkChoices[lesson.id] ?? ""} onChange={(event) => setLinkChoices((current) => ({ ...current, [lesson.id]: event.target.value }))}>
                        <option value="">Knyt eksisterende lektie…</option>
                        {available.map((assignment) => <option key={assignment.id} value={assignment.id}>{assignment.title}</option>)}
                      </select>
                      <button type="button" className="text-link" disabled={busy || !linkChoices[lesson.id]} onClick={() => void linkAssignment(lesson)}>Knyt lektie</button>
                    </>}
                    <button type="button" className="text-link" disabled={busy} onClick={() => void changeStatus(lesson, "COMPLETED")}>Markér gennemført</button>
                    <button type="button" className="text-link" disabled={busy} onClick={() => void changeStatus(lesson, "CANCELLED")}>Aflys</button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
        {sortedLessons.length === 0 && <div className="empty-state">{teacherOf.length ? "Ingen undervisningstider planlagt endnu." : "Du har ingen aktive elever at planlægge undervisning med."}</div>}
      </div>
    </section>
  );
}
