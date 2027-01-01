"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "../../lib/auth";
import { getTeacherStudentProfileData } from "./student-profile-data";
import { buildTeacherStudentHistory, filterTeacherStudentHistory, type TeacherHistoryFilter, type TeacherJournalRecord } from "./teacher-student-history";
import TeacherLessonJournal from "./teacher-lesson-journal";
import ChildPictureLoginControl from "../../components/child-picture-login-control";
import type { AccessGrant, Assignment, Feedback, PracticeSession, TeacherProgression } from "../../lib/auth";

type TeacherNote = { id: string; content: string; createdAt: string; updatedAt: string };

type Props = {
  student: { id: string; displayName: string | null };
  relationshipId: string;
  progression: TeacherProgression | null;
  assignments: Assignment[];
  sessions: PracticeSession[];
  feedback: Feedback[];
  onClose: () => void;
};

const statusLabel = (status: "NOT_STARTED" | "IN_PROGRESS" | "ACHIEVED") =>
  status === "ACHIEVED" ? "Godkendt" : status === "IN_PROGRESS" ? "I gang" : "Ikke påbegyndt";

const historyFilters: { value: TeacherHistoryFilter; label: string }[] = [
  { value: "ALL", label: "Alle" },
  { value: "practice", label: "Øvesessioner" },
  { value: "progression", label: "Progression" },
  { value: "feedback", label: "Feedback" },
  { value: "journal", label: "Journal" },
];

export default function TeacherStudentProfile(props: Props) {
  const { student, progression, onClose } = props;
  const data = getTeacherStudentProfileData({ ...props, studentId: student.id });
  const name = student.displayName ?? "Elev";
  const [privateNotes, setPrivateNotes] = useState<TeacherNote[]>([]);
  const [accessGrants, setAccessGrants] = useState<AccessGrant[]>([]);
  const [accessGrantsLoading, setAccessGrantsLoading] = useState(true);
  const [accessGrantsError, setAccessGrantsError] = useState(false);
  const accessGrantRequestId = useRef(0);
  const [notesLoading, setNotesLoading] = useState(true);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);
  const [journalEntries, setJournalEntries] = useState<TeacherJournalRecord[]>([]);
  const [historyFilter, setHistoryFilter] = useState<TeacherHistoryFilter>("ALL");
  const onJournalEntriesChange = useCallback((items: TeacherJournalRecord[]) => setJournalEntries(items), []);

  const history = buildTeacherStudentHistory({
    sessions: data.sessions,
    progressionEvents: progression?.history ?? [],
    feedback: data.feedback,
    assignmentTitles: new Map(data.assignments.map((item) => [item.id, item.title])),
    journalEntries,
  });
  const filteredHistory = filterTeacherStudentHistory(history, historyFilter);
  const visibleHistory = filteredHistory.slice(0, 40);

  const notesUrl = `/teacher/students/${student.id}/notes`;
  const loadAccessGrants = useCallback(async () => {
    const requestId = ++accessGrantRequestId.current;
    setAccessGrantsLoading(true);
    setAccessGrantsError(false);
    try {
      const items = await apiFetch<AccessGrant[]>("/access-grants");
      if (requestId === accessGrantRequestId.current) setAccessGrants(items);
    } catch {
      if (requestId === accessGrantRequestId.current) setAccessGrantsError(true);
    } finally {
      if (requestId === accessGrantRequestId.current) setAccessGrantsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAccessGrants();
    return () => { accessGrantRequestId.current += 1; };
  }, [loadAccessGrants]);
  const historyGrant = accessGrants.find((grant) => grant.student.id === student.id);
  useEffect(() => {
    let cancelled = false;
    setNotesLoading(true);
    setNotesError(null);
    setPrivateNotes([]);
    setNoteDraft("");
    setEditingNoteId(null);
    apiFetch<TeacherNote[]>(notesUrl)
      .then((items) => { if (!cancelled) setPrivateNotes(items); })
      .catch(() => { if (!cancelled) setNotesError("Kunne ikke hente dine private undervisningsnoter."); })
      .finally(() => { if (!cancelled) setNotesLoading(false); });
    return () => { cancelled = true; };
  }, [notesUrl]);

  async function savePrivateNote() {
    const content = noteDraft.trim();
    if (!content || savingNote) return;
    setSavingNote(true);
    setNotesError(null);
    try {
      if (editingNoteId) {
        const updated = await apiFetch<TeacherNote>(`/teacher/notes/${editingNoteId}`, {
          method: "PATCH", body: JSON.stringify({ content }),
        });
        setPrivateNotes((items) => items.map((item) => item.id === updated.id ? updated : item)
          .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)));
      } else {
        const created = await apiFetch<TeacherNote>(notesUrl, {
          method: "POST", body: JSON.stringify({ content }),
        });
        setPrivateNotes((items) => [created, ...items]);
      }
      setNoteDraft("");
      setEditingNoteId(null);
    } catch {
      setNotesError("Noten kunne ikke gemmes. Kontrollér din aktive elevrelation, og prøv igen.");
    } finally {
      setSavingNote(false);
    }
  }

  async function deletePrivateNote(id: string) {
    if (!window.confirm("Vil du slette denne private undervisningsnote?")) return;
    setNotesError(null);
    try {
      await apiFetch<void>(`/teacher/notes/${id}`, { method: "DELETE" });
      setPrivateNotes((items) => items.filter((item) => item.id !== id));
      if (editingNoteId === id) { setEditingNoteId(null); setNoteDraft(""); }
    } catch {
      setNotesError("Noten kunne ikke slettes.");
    }
  }

  return (
    <section className="panel" aria-label={`Elevprofil: ${name}`} style={{ marginTop: 16 }}>
      <div className="panel-head">
        <div>
          <p className="section-kicker">INDIVIDUEL ELEVPROFIL</p>
          <h2 className="panel-title">{name}</h2>
          <p className="panel-hint">Lektier, øveaktivitet, feedback og lærer-godkendt udvikling samlet ét sted.</p>
        </div>
        <button className="text-link" type="button" onClick={onClose}>Luk profil</button>
      </div>

      <div className="goal-list" style={{ marginBottom: 16 }}>
        <div className="goal-item">
          <span>Aktuelt niveau</span>
          <strong>{progression ? `${progression.currentLevel.number} · ${progression.currentLevel.title}` : "Ikke startet"}</strong>
        </div>
        <div className="goal-item">
          <span>Målniveau</span>
          <strong>{progression ? `${progression.targetLevel.number} · ${progression.targetLevel.title}` : "Ikke fastsat"}</strong>
        </div>
        <div className="goal-item">
          <span>Lektier</span>
          <strong>{data.assignments.length}</strong>
        </div>
        <div className="goal-item">
          <span>Øvesessioner</span>
          <strong>{data.sessions.length}</strong>
        </div>
      </div>

      <ChildPictureLoginControl studentId={student.id} studentName={name} />

      <div className="panel-head">
        <div><h3 className="panel-title">Læringsmål og status</h3><p className="panel-hint">Kun lærer-godkendte målstatusser vises som gældende progression.</p></div>
      </div>
      {progression && progression.areaProgress.length > 0
        ? <div className="goal-list">{progression.areaProgress.map((item) =>
            <div className="goal-item" key={item.id}>
              <span>{item.goal.title} <small>· {item.area.title}</small></span>
              <span className="mini-tag">{statusLabel(item.status)}</span>
            </div>)}</div>
        : <p className="task-desc">Der er endnu ingen godkendte læringsmål.</p>}

      <div className="panel-head" style={{ marginTop: 20 }}>
        <div>
          <h3 className="panel-title">Samlet undervisningshistorik</h3>
          <p className="panel-hint">Øvesessioner, elevens delte refleksioner, feedback og godkendte progressionsbeslutninger – sorteret efter dato.</p>
        </div>
        <span className="mini-tag">{filteredHistory.length} {filteredHistory.length === 1 ? "hændelse" : "hændelser"}</span>
      </div>
      {accessGrantsLoading && <p className="task-desc" role="status" style={{ marginTop: 8 }}>Henter status for adgang til tidligere historik…</p>}
      {accessGrantsError && (
        <p className="task-desc" role="alert" style={{ marginTop: 8 }}>
          Status for adgang til tidligere historik kunne ikke hentes. <button className="text-link" type="button" disabled={accessGrantsLoading} onClick={() => void loadAccessGrants()}>Prøv igen</button>
        </p>
      )}
      {!accessGrantsLoading && !accessGrantsError && historyGrant && (
        <p className="task-desc" role="status" style={{ marginTop: 8 }}>
          {historyGrant.status === "PENDING" && "Adgang til elevens tidligere historik afventer elevens godkendelse. Du kan se data fra den aktive undervisningsrelation."}
          {historyGrant.status === "GRANTED" && "Eleven har givet dig adgang til elevens tidligere historik."}
          {historyGrant.status === "REVOKED" && "Eleven har tilbagekaldt adgangen til elevens tidligere historik."}
        </p>
      )}
      <div className="filter-row" role="group" aria-label="Filtrér undervisningshistorik">
        {historyFilters.map((filter) => (
          <button
            key={filter.value}
            type="button"
            className={historyFilter === filter.value ? "filter-chip selected" : "filter-chip"}
            aria-pressed={historyFilter === filter.value}
            onClick={() => setHistoryFilter(filter.value)}
          >{filter.label}</button>
        ))}
      </div>
      {filteredHistory.length
        ? <div className="activity-list">{visibleHistory.map((event) =>
            <div className="activity-item" key={event.id}>
              <div className="activity-mark" aria-hidden="true">
                {event.kind === "practice" ? "♪" : event.kind === "progression" ? "✓" : event.kind === "journal" ? "▤" : event.title.startsWith("AI-") ? "AI" : "✎"}
              </div>
              <div className="activity-copy">
                <strong>{event.title}</strong>
                <small>{new Date(event.occurredAt).toLocaleString("da-DK")} · {event.description}</small>
                {event.status && <small><span className="mini-tag">{event.status}</span></small>}
              </div>
            </div>)}</div>
        : <p className="task-desc">{history.length ? "Ingen hændelser matcher filteret." : "Der er endnu ingen registrerede hændelser for eleven."}</p>}
      {filteredHistory.length > 40 && <p className="task-desc">Viser de 40 seneste hændelser i filteret.</p>}

      <TeacherLessonJournal studentId={student.id} onEntriesChange={onJournalEntriesChange} />

      <section aria-labelledby="private-teaching-notes-title" style={{ marginTop: 20 }}>
        <div className="panel-head">
          <div>
            <h3 className="panel-title" id="private-teaching-notes-title">Mine private undervisningsnoter</h3>
            <p className="panel-hint">Kun du kan læse disse noter. De deles ikke med eleven, andre lærere eller organisationen.</p>
          </div>
          <span className="mini-tag">Privat</span>
        </div>
        <label className="task-desc" htmlFor="teacher-private-note">Ny note eller redigering</label>
        <textarea id="teacher-private-note" value={noteDraft}
          onChange={(event) => setNoteDraft(event.target.value)} maxLength={8000} rows={4}
          placeholder="Skriv egne observationer, aftaler eller forberedelse til næste undervisning…"
          style={{ width: "100%", marginTop: 6 }} />
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8, flexWrap: "wrap" }}>
          <button className="primary-small" type="button" disabled={!noteDraft.trim() || savingNote} onClick={() => void savePrivateNote()}>
            {savingNote ? "Gemmer…" : editingNoteId ? "Gem ændring" : "Gem privat note"}
          </button>
          {editingNoteId && <button className="text-link" type="button" onClick={() => { setEditingNoteId(null); setNoteDraft(""); }}>Annuller</button>}
        </div>
        {notesError && <p className="task-desc" role="alert">{notesError}</p>}
        {notesLoading ? <p className="task-desc">Henter private noter…</p>
          : privateNotes.length === 0 ? <p className="task-desc">Du har endnu ikke skrevet private noter til denne elev.</p>
          : <div className="activity-list" style={{ marginTop: 12 }}>
              {privateNotes.map((note) => <article className="activity-item" key={note.id}>
                <div className="activity-mark" aria-hidden="true">✎</div>
                <div className="activity-copy">
                  <small>{new Date(note.updatedAt).toLocaleString("da-DK")}</small>
                  <p style={{ whiteSpace: "pre-wrap", margin: "4px 0" }}>{note.content}</p>
                  <div style={{ display: "flex", gap: 12 }}>
                    <button className="text-link" type="button" onClick={() => { setEditingNoteId(note.id); setNoteDraft(note.content); }}>Rediger</button>
                    <button className="text-link" type="button" onClick={() => void deletePrivateNote(note.id)}>Slet</button>
                  </div>
                </div>
              </article>)}
            </div>}
      </section>

      <div className="panel-head" style={{ marginTop: 20 }}>
        <div><h3 className="panel-title">Lektier</h3><p className="panel-hint">Opgaver knyttet til denne undervisningsrelation.</p></div>
      </div>
      {data.assignments.length
        ? <div className="goal-list">{data.assignments.map((item) =>
            <div className="goal-item" key={item.id}>
              <span><strong>{item.title}</strong><small> · {item.pieceVersion?.piece?.title ?? "—"}{item.levelGoal ? ` · ${item.levelGoal.title}` : ""}</small></span>
              <span className="mini-tag">{item.steps.length} trin</span>
            </div>)}</div>
        : <p className="task-desc">Ingen lektier knyttet til eleven endnu.</p>}
    </section>
  );
}
