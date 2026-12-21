"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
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
type Piece = {
  id: string;
  title: string;
  composer: string | null;
  versions: { id: string; version: number }[];
};
type HomeworkDraft = { pieceVersionId: string; title: string; instructions: string; steps: string };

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
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [homeworkDrafts, setHomeworkDrafts] = useState<Record<string, HomeworkDraft>>({});
  const [relationshipId, setRelationshipId] = useState(teacherOf[0]?.relationshipId ?? "");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [title, setTitle] = useState("");
  const [timeZone, setTimeZone] = useState("Europe/Copenhagen");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [linkChoices, setLinkChoices] = useState<Record<string, string>>({});

  const refresh = useCallback(async () => {
    const [lessonRows, assignmentRows, pieceRows] = await Promise.all([
      apiFetch<Lesson[]>("/lessons"),
      apiFetch<Assignment[]>("/assignments"),
      apiFetch<Piece[]>("/pieces"),
    ]);
    setLessons(lessonRows);
    setAssignments(assignmentRows);
    setPieces(pieceRows);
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

  async function createLesson(event: FormEvent<HTMLFormElement>) {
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
      try {
        await refresh();
      } catch {
        setNote("Undervisningstiden er oprettet, men kalenderen kunne ikke opdateres. Genindlæs siden.");
      }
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
      try {
        await refresh();
      } catch {
        setNote("Statusændringen er gemt, men kalenderen kunne ikke opdateres. Genindlæs siden.");
      }
    } catch {
      setNote("Lektionen kunne ikke opdateres.");
    } finally {
      setBusy(false);
    }
  }

  function updateHomeworkDraft(lessonId: string, patch: Partial<HomeworkDraft>) {
    setHomeworkDrafts((current) => {
      const existing = current[lessonId];
      return {
        ...current,
        [lessonId]: {
          pieceVersionId: patch.pieceVersionId ?? existing?.pieceVersionId ?? "",
          title: patch.title ?? existing?.title ?? "",
          instructions: patch.instructions ?? existing?.instructions ?? "",
          steps: patch.steps ?? existing?.steps ?? "",
        },
      };
    });
  }

  async function createHomework(event: FormEvent<HTMLFormElement>, lesson: Lesson) {
    event.preventDefault();
    const draft = homeworkDrafts[lesson.id];
    if (!draft?.pieceVersionId || !draft.title.trim()) return;
    setBusy(true);
    setNote(null);
    try {
      await apiFetch("/assignments", {
        method: "POST",
        body: JSON.stringify({
          relationshipId: lesson.relationshipId,
          lessonId: lesson.id,
          pieceVersionId: draft.pieceVersionId,
          title: draft.title.trim(),
          instructions: draft.instructions.trim() || undefined,
          steps: draft.steps.split("\n").map((step) => step.trim()).filter(Boolean).map((step) => ({ title: step })),
        }),
      });
      setHomeworkDrafts((current) => ({ ...current, [lesson.id]: { pieceVersionId: "", title: "", instructions: "", steps: "" } }));
      setNote("Lektien er oprettet og knyttet til undervisningstiden.");
      try {
        await refresh();
      } catch {
        setNote("Lektien er oprettet og knyttet til undervisningstiden, men kalenderen kunne ikke opdateres. Genindlæs siden.");
      }
    } catch {
      setNote("Lektien kunne ikke oprettes. Kontrollér repertoiret og lektionens status.");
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
      try {
        await refresh();
      } catch {
        setNote("Lektien er knyttet til undervisningstiden, men kalenderen kunne ikke opdateres. Genindlæs siden.");
      }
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
                    <form className="composer-form" onSubmit={(event) => void createHomework(event, lesson)} style={{ flexBasis: "100%", marginTop: 8 }}>
                      <strong>Opret lektie til denne undervisningstid</strong>
                      <label>Stykke
                        <select required aria-label={`Stykke til lektie for ${studentName}`} value={homeworkDrafts[lesson.id]?.pieceVersionId ?? ""} onChange={(event) => updateHomeworkDraft(lesson.id, { pieceVersionId: event.target.value })}>
                          <option value="">Vælg stykke fra repertoire…</option>
                          {pieces.flatMap((piece) => piece.versions.map((version) => (
                            <option key={version.id} value={version.id}>{piece.title}{piece.composer ? ` – ${piece.composer}` : ""} · v{version.version}</option>
                          )))}
                        </select>
                      </label>
                      <label>Lektietitel
                        <input required maxLength={200} value={homeworkDrafts[lesson.id]?.title ?? ""} onChange={(event) => updateHomeworkDraft(lesson.id, { title: event.target.value })} placeholder="Fx Øv takt 1–8" />
                      </label>
                      <label style={{ gridColumn: "1 / -1" }}>Instruktioner (valgfri)
                        <textarea maxLength={2000} value={homeworkDrafts[lesson.id]?.instructions ?? ""} onChange={(event) => updateHomeworkDraft(lesson.id, { instructions: event.target.value })} placeholder="Hvad skal eleven arbejde med inden næste undervisning?" />
                      </label>
                      <label style={{ gridColumn: "1 / -1" }}>Øvetrin (ét pr. linje, valgfrit)
                        <textarea value={homeworkDrafts[lesson.id]?.steps ?? ""} onChange={(event) => updateHomeworkDraft(lesson.id, { steps: event.target.value })} placeholder={"Fx\nSpil langsomt med højre hånd\nSæt hænderne sammen"} />
                      </label>
                      <button className="primary-small" type="submit" disabled={busy || !pieces.some((piece) => piece.versions.some((version) => version.id === homeworkDrafts[lesson.id]?.pieceVersionId))}>＋ Opret lektie til lektionen</button>
                    </form>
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
