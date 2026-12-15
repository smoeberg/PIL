"use client";

import { getTeacherStudentProfileData } from "./student-profile-data";
import { buildTeacherStudentHistory } from "./teacher-student-history";
import type { Assignment, Feedback, PracticeSession, TeacherProgression } from "../../lib/auth";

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

export default function TeacherStudentProfile(props: Props) {
  const { student, progression, onClose } = props;
  const data = getTeacherStudentProfileData({ ...props, studentId: student.id });
  const history = buildTeacherStudentHistory({
    sessions: data.sessions,
    progressionEvents: progression?.history ?? [],
    feedback: data.feedback,
    assignmentTitles: new Map(data.assignments.map((item) => [item.id, item.title])),
  });
  const name = student.displayName ?? "Elev";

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
        <span className="mini-tag">{history.length} hændelser</span>
      </div>
      {history.length
        ? <div className="activity-list">{history.slice(0, 40).map((event) =>
            <div className="activity-item" key={event.id}>
              <div className="activity-mark" aria-hidden="true">
                {event.kind === "practice" ? "♪" : event.kind === "progression" ? "✓" : event.title.startsWith("AI-") ? "AI" : "✎"}
              </div>
              <div className="activity-copy">
                <strong>{event.title}</strong>
                <small>{new Date(event.occurredAt).toLocaleString("da-DK")} · {event.description}</small>
                {event.status && <small><span className="mini-tag">{event.status}</span></small>}
              </div>
            </div>)}</div>
        : <p className="task-desc">Der er endnu ingen registrerede hændelser for eleven.</p>}
      {history.length > 40 && <p className="task-desc">Viser de 40 seneste hændelser.</p>}

      <div className="panel-head" style={{ marginTop: 20 }}>
        <div><h3 className="panel-title">Lektier</h3><p className="panel-hint">Opgaver knyttet til denne undervisningsrelation.</p></div>
      </div>
      {data.assignments.length
        ? <div className="goal-list">{data.assignments.map((item) =>
            <div className="goal-item" key={item.id}>
              <span><strong>{item.title}</strong><small> · {item.pieceVersion.piece.title}{item.levelGoal ? ` · ${item.levelGoal.title}` : ""}</small></span>
              <span className="mini-tag">{item.steps.length} trin</span>
            </div>)}</div>
        : <p className="task-desc">Ingen lektier knyttet til eleven endnu.</p>}
    </section>
  );
}
