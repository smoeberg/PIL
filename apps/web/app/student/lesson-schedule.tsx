"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "../../lib/auth";
import { groupLessonsByPeriod } from "./lesson-schedule-groups";

type StudentLesson = {
  id: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED";
  title: string | null;
  relationship: {
    teacher: { displayName: string | null };
  };
  assignments: {
    id: string;
    title: string;
    instructions: string | null;
    dueAt: string | null;
  }[];
};

function formatLessonDate(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("da-DK", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));
}

function formatLessonTime(value: string, timeZone: string) {
  return new Intl.DateTimeFormat("da-DK", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));
}

export default function StudentLessonSchedule() {
  const [lessons, setLessons] = useState<StudentLesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<StudentLesson[]>("/lessons")
      .then((rows) => {
        if (active) {
          setLessons(rows);
          setError(false);
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const groups = useMemo(() => {
    const now = new Date();
    const upcoming = lessons
      .filter((lesson) => lesson.status === "SCHEDULED" && new Date(lesson.startsAt).getTime() >= now.getTime())
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    return groupLessonsByPeriod(upcoming, now);
  }, [lessons]);

  return (
    <section className="panel" id="undervisning" style={{ marginTop: 16 }}>
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Kommende undervisning</h2>
          <p className="panel-hint">Dine aftaler med læreren og de lektier, der hører til hver undervisningstid.</p>
        </div>
      </div>
      {loading && <p className="task-desc" role="status">Henter dine undervisningstider…</p>}
      {error && <div className="empty-state" role="alert">Undervisningstiderne kunne ikke hentes. Prøv at genindlæse siden.</div>}
      {!loading && !error && groups.length === 0 && (
        <div className="empty-state">Du har ingen kommende undervisningstider endnu. Når din lærer planlægger en tid, vises den her.</div>
      )}
      {!loading && !error && groups.length > 0 && (
        <div className="activity-list">
          {groups.map((group) => (
            <div className="lesson-period-group" key={group.key} style={{ marginBottom: 18 }}>
              <h3 style={{ fontSize: 15, margin: "0 0 10px", color: "#20382c" }}>{group.label}</h3>
              {group.lessons.map((lesson) => (
            <article className="activity-item" key={lesson.id} style={{ borderTop: "1px solid #edf0eb", paddingTop: 14 }}>
              <div className="activity-mark">♫</div>
              <div className="activity-copy" style={{ flex: 1, minWidth: 0 }}>
                <strong>{lesson.title || "Undervisning"} · {lesson.relationship.teacher.displayName || "Din lærer"}</strong>
                <small>{formatLessonDate(lesson.startsAt, lesson.timeZone)}–{formatLessonTime(lesson.endsAt, lesson.timeZone)}</small>
                {lesson.assignments.length > 0 ? (
                  <div style={{ marginTop: 10 }}>
                    <strong>Lektier til denne gang</strong>
                    <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>
                      {lesson.assignments.map((assignment) => (
                        <li key={assignment.id} style={{ marginTop: 5 }}>
                          <span>{assignment.title}</span>
                          {assignment.instructions && <p className="task-desc">{assignment.instructions}</p>}
                          {assignment.dueAt && <small>Frist: {formatLessonDate(assignment.dueAt, lesson.timeZone)}</small>}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : <p className="task-desc" style={{ marginTop: 8 }}>Der er endnu ikke knyttet lektier til denne undervisningstid.</p>}
              </div>
            </article>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
