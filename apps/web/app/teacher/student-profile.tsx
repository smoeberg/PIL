"use client";

import { getTeacherStudentProfileData } from "./student-profile-data";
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

function duration(startedAt: string, endedAt: string | null) {
  if (!endedAt) return "I gang";
  const minutes = Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 60000));
  return minutes < 1 ? "Under 1 min." : `${minutes} min.`;
}

export default function TeacherStudentProfile(props: Props) {
  const { student, progression, onClose } = props;
  const data = getTeacherStudentProfileData({ ...props, studentId: student.id });
  const assignmentTitles = new Map(data.assignments.map((item) => [item.id, item.title]));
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
        <div><h3 className="panel-title">Udviklingshistorik</h3><p className="panel-hint">Registrerede lærerbeslutninger – ikke AI-forslag.</p></div>
      </div>
      {progression?.history.length
        ? <div className="activity-list">{progression.history.map((event) => {
            const description = event.decision === "ADVANCE_LEVEL"
              ? `Niveau ændret fra ${event.fromLevel?.number ?? "–"} til ${event.toLevel?.number ?? "–"}`
              : `${event.goal?.title ?? "Læringsmål"} · ${statusLabel(event.approvedStatus ?? "NOT_STARTED")}`;
            return <div className="activity-item" key={event.id}>
              <div className="activity-mark">✓</div>
              <div className="activity-copy"><strong>{description}</strong><small>{event.goal?.area.title ? `${event.goal.area.title} · ` : ""}{new Date(event.createdAt).toLocaleDateString("da-DK")}</small></div>
            </div>;
          })}</div>
        : <p className="task-desc">Ingen tidligere lærerbeslutninger registreret.</p>}

      <div className="panel-head" style={{ marginTop: 20 }}>
        <div><h3 className="panel-title">Lektier og øvning</h3><p className="panel-hint">Elevens opgaver og seneste øvesessioner.</p></div>
      </div>
      {data.assignments.length
        ? <div className="goal-list">{data.assignments.map((item) =>
            <div className="goal-item" key={item.id}>
              <span><strong>{item.title}</strong><small> · {item.pieceVersion.piece.title}{item.levelGoal ? ` · ${item.levelGoal.title}` : ""}</small></span>
              <span className="mini-tag">{item.steps.length} trin</span>
            </div>)}</div>
        : <p className="task-desc">Ingen lektier knyttet til eleven endnu.</p>}
      {data.sessions.length
        ? <div className="activity-list" style={{ marginTop: 10 }}>{data.sessions.slice(0, 10).map((session) =>
            <div className="activity-item" key={session.id}>
              <div className="activity-mark">♪</div>
              <div className="activity-copy">
                <strong>{assignmentTitles.get(session.assignmentId) ?? "Øvesession"}</strong>
                <small>{new Date(session.startedAt).toLocaleString("da-DK")} · {duration(session.startedAt, session.endedAt)} · {session.progress.filter((item) => item.completed).length}/{session.assignment.steps.length} trin gennemført</small>
                {session.reflection && <small>Elevens refleksion: {session.reflection}</small>}
              </div>
            </div>)}</div>
        : <p className="task-desc">Ingen øvesessioner registreret endnu.</p>}

      <div className="panel-head" style={{ marginTop: 20 }}>
        <div><h3 className="panel-title">Feedback</h3><p className="panel-hint">Feedback knyttet til elevens lektier.</p></div>
      </div>
      {data.feedback.length
        ? <div className="activity-list">{data.feedback.slice(0, 10).map((item: Feedback) =>
            <div className="activity-item" key={item.id}>
              <div className="activity-mark">{item.source === "AI_SUGGESTION" ? "AI" : "✎"}</div>
              <div className="activity-copy">
                <strong>{item.source === "AI_SUGGESTION" ? "AI-forslag delt af lærer" : "Lærerfeedback"} · {item.assignment?.title ?? "Lektie"}</strong>
                <small>{new Date(item.createdAt).toLocaleString("da-DK")} · {item.status === "ACKNOWLEDGED" ? "Set af eleven" : item.status === "SHARED" ? "Delt" : "Kladde"}</small>
                <small>{item.content}</small>
              </div>
            </div>)}</div>
        : <p className="task-desc">Ingen feedback registreret endnu.</p>}
    </section>
  );
}
