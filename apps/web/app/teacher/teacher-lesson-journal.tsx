"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "../../lib/auth";
import type { TeacherJournalRecord } from "./teacher-student-history";

type JournalEntry = TeacherJournalRecord;
type LessonChoice = { id: string; relationshipId: string; startsAt: string; timeZone: string; status: "SCHEDULED" | "COMPLETED" | "CANCELLED"; title: string | null; relationship: { studentId: string } };

type Props = { studentId: string; onEntriesChange?: (entries: JournalEntry[]) => void };

export default function TeacherLessonJournal({ studentId, onEntriesChange }: Props) {
  const url = `/teacher/students/${studentId}/journal`;
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [completedLessons, setCompletedLessons] = useState<LessonChoice[]>([]);
  const [scheduledLessonId, setScheduledLessonId] = useState("");
  const [summary, setSummary] = useState("");
  const [observations, setObservations] = useState("");
  const [agreements, setAgreements] = useState("");
  const [nextSteps, setNextSteps] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [journalLoaded, setJournalLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lessonsError, setLessonsError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setJournalLoaded(false);
    setError(null);
    setLessonsError(null);
    setEntries([]);
    setCompletedLessons([]);
    onEntriesChange?.([]);
    Promise.allSettled([apiFetch<JournalEntry[]>(url), apiFetch<LessonChoice[]>("/lessons")])
      .then(([journalResult, lessonsResult]) => {
        if (cancelled) return;
        const items = journalResult.status === "fulfilled" ? journalResult.value : [];
        if (journalResult.status === "fulfilled") {
          setEntries(items);
          onEntriesChange?.(items);
          setJournalLoaded(true);
        } else {
          setError("Undervisningsjournalen kunne ikke hentes.");
        }
        if (lessonsResult.status === "fulfilled") {
          setCompletedLessons(lessonsResult.value.filter((lesson) => lesson.relationship.studentId === studentId && lesson.status === "COMPLETED" && !items.some((entry) => entry.scheduledLessonId === lesson.id)));
        } else {
          setLessonsError("Gennemførte undervisningstider kunne ikke hentes.");
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [url, onEntriesChange, studentId, loadAttempt]);

  async function saveEntry() {
    if (!summary.trim() || !scheduledLessonId || saving) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const created = await apiFetch<JournalEntry>(url, {
        method: "POST",
        body: JSON.stringify({
          scheduledLessonId,
          summary: summary.trim(),
          observations: observations.trim(),
          agreements: agreements.trim(),
          nextSteps: nextSteps.trim(),
        }),
      });
      const nextEntries = [created, ...entries].sort((a, b) =>
        Date.parse(b.lessonDate) - Date.parse(a.lessonDate) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
      setEntries(nextEntries);
      onEntriesChange?.(nextEntries);
      setSummary("");
      setCompletedLessons((current) => current.filter((lesson) => lesson.id !== scheduledLessonId));
      setScheduledLessonId("");
      setObservations("");
      setAgreements("");
      setNextSteps("");
      setSuccess("Undervisningen er registreret i journalen.");
    } catch {
      setError("Registreringen kunne ikke gemmes. Kontrollér din aktive elevrelation, og prøv igen.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="teacher-lesson-journal-title" style={{ marginTop: 20 }}>
      <div className="panel-head">
        <div>
          <h3 className="panel-title" id="teacher-lesson-journal-title">Undervisningsjournal</h3>
          <p className="panel-hint">Struktureret dokumentation af gennemførte undervisningstider, faglige observationer, aftaler og næste skridt.</p>
          <p className="panel-hint">Journalen er kun tilgængelig for dig i denne aktive undervisningsrelation. Den deles ikke med eleven eller organisationen.</p>
        </div>
        <span className="mini-tag">Privat</span>
      </div>

      <div className="goal-list" style={{ gap: 12 }}>
        <label className="task-desc">
          Gennemført undervisningstid <span aria-hidden="true">*</span>
          <select required value={scheduledLessonId} onChange={(event) => setScheduledLessonId(event.target.value)}
            style={{ display: "block", width: "100%", marginTop: 6 }}>
            <option value="">Vælg gennemført lektion…</option>
            {completedLessons.map((lesson) => <option key={lesson.id} value={lesson.id}>{new Date(lesson.startsAt).toLocaleString("da-DK", { dateStyle: "medium", timeStyle: "short", timeZone: lesson.timeZone })} · {lesson.title || "Undervisning"}</option>)}
          </select>
        </label>
        <label className="task-desc">
          Opsummering <span aria-hidden="true">*</span>
          <textarea value={summary} onChange={(event) => setSummary(event.target.value)} maxLength={4000}
            rows={3} required placeholder="Hvad arbejdede I med i undervisningen?"
            style={{ display: "block", width: "100%", marginTop: 6 }} />
        </label>
        <label className="task-desc">
          Faglige observationer
          <textarea value={observations} onChange={(event) => setObservations(event.target.value)} maxLength={4000}
            rows={2} placeholder="Hvad observerede du?"
            style={{ display: "block", width: "100%", marginTop: 6 }} />
        </label>
        <label className="task-desc">
          Aftaler
          <textarea value={agreements} onChange={(event) => setAgreements(event.target.value)} maxLength={4000}
            rows={2} placeholder="Hvad aftalte I?"
            style={{ display: "block", width: "100%", marginTop: 6 }} />
        </label>
        <label className="task-desc">
          Næste skridt
          <textarea value={nextSteps} onChange={(event) => setNextSteps(event.target.value)} maxLength={4000}
            rows={2} placeholder="Hvad skal følges op på næste gang?"
            style={{ display: "block", width: "100%", marginTop: 6 }} />
        </label>
        <div>
          <button className="primary-small" type="button" disabled={!summary.trim() || !scheduledLessonId || saving}
            onClick={() => void saveEntry()}>
            {saving ? "Gemmer…" : "Registrér undervisning"}
          </button>
        </div>
      </div>

      {error && <p className="task-desc" role="alert">{error}</p>}
      {lessonsError && <p className="task-desc" role="alert">{lessonsError}</p>}
      {((!journalLoaded && error) || lessonsError) && (
        <button className="text-link" type="button" disabled={loading}
          onClick={() => setLoadAttempt((attempt) => attempt + 1)}>
          {loading ? "Henter…" : "Prøv igen"}
        </button>
      )}
      {success && <p className="task-desc" role="status">{success}</p>}
      {journalLoaded && !lessonsError && completedLessons.length === 0 && <p className="task-desc">Ingen gennemførte undervisningstider venter på journalføring.</p>}
      <div className="panel-head" style={{ marginTop: 16 }}>
        <h4 className="panel-title">Tidligere registreringer</h4>
        <span className="mini-tag">{entries.length}</span>
      </div>
      {loading ? <p className="task-desc">Henter journal…</p>
        : !journalLoaded && error ? null
        : entries.length === 0 ? <p className="task-desc">Der er endnu ingen undervisningsregistreringer.</p>
        : <div className="activity-list">
            {entries.map((entry) => <article className="activity-item" key={entry.id}>
              <div className="activity-mark" aria-hidden="true">▤</div>
              <div className="activity-copy">
                <strong>{new Date(entry.lessonDate).toLocaleDateString("da-DK", { dateStyle: "long", timeZone: "UTC" })}</strong>
                <p style={{ whiteSpace: "pre-wrap", margin: "4px 0" }}>{entry.summary}</p>
                {entry.observations && <small><strong>Observationer:</strong> {entry.observations}</small>}
                {entry.agreements && <small><strong>Aftaler:</strong> {entry.agreements}</small>}
                {entry.nextSteps && <small><strong>Næste skridt:</strong> {entry.nextSteps}</small>}
              </div>
            </article>)}
          </div>}
    </section>
  );
}
