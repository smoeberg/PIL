"use client";

import { useEffect, useState } from "react";
import { fetchStudentApprovedAnalyses, type StudentApprovedAnalysis } from "../../lib/auth";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Dato ikke registreret"
    : date.toLocaleString("da-DK", { dateStyle: "medium", timeStyle: "short" });
}

function formatDuration(seconds: number | null): string {
  if (seconds === null) return "Varighed ikke registreret";
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return minutes > 0 ? `${minutes} min. ${remainingSeconds.toString().padStart(2, "0")} sek.` : `${remainingSeconds} sek.`;
}

export default function StudentApprovedAnalysis() {
  const [items, setItems] = useState<StudentApprovedAnalysis[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchStudentApprovedAnalyses()
      .then((result) => { if (!cancelled) setItems(result); })
      .catch(() => { if (!cancelled) setError("Analysefeedback kunne ikke hentes."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  const approvedCount = items.reduce((count, item) => count + item.interpretations.length, 0);
  const retry = () => {
    setLoading(true);
    setError(null);
    fetchStudentApprovedAnalyses()
      .then(setItems)
      .catch(() => setError("Analysefeedback kunne ikke hentes. Prøv igen."))
      .finally(() => setLoading(false));
  };

  return (
    <section className="panel" aria-labelledby="student-approved-analysis-title" style={{ marginTop: 16 }}>
      <div className="panel-head">
        <div>
          <p className="section-kicker">FEEDBACK FRA DIN LÆRER</p>
          <h2 className="panel-title" id="student-approved-analysis-title">Analysefeedback fra din lærer</h2>
          <p className="panel-hint">Her vises kun analyseforslag, som din lærer har godkendt eller justeret.</p>
        </div>
      </div>
      {loading && <p className="task-desc" role="status">Henter godkendt feedback…</p>}
      {error && <p className="task-desc" role="alert">{error} <button className="text-link" type="button" onClick={retry}>Prøv igen</button></p>}
      {!loading && !error && approvedCount === 0 && (
        <p className="task-desc">Der er endnu ingen lærer-godkendt analysefeedback. Når din lærer har vurderet en analyse, vises den her.</p>
      )}
      {!loading && !error && approvedCount > 0 && (
        <div className="goal-list">
          {items.flatMap((job) => job.interpretations.map((interpretation) => (
            <article className="goal-item" key={interpretation.id}>
              <div>
                <strong>{job.audioAsset.assignment?.title ?? "Din øveoptagelse"}</strong>
                <p className="task-desc" style={{ margin: "4px 0 8px" }}>
                  Optaget {formatDate(job.audioAsset.createdAt)} · {formatDuration(job.audioAsset.durationSec)}
                </p>
                <p className="task-desc">{interpretation.content}</p>
                <small className="task-desc">Lærerens vurdering · {formatDate(interpretation.createdAt)}</small>
              </div>
              <span className="mini-tag">{interpretation.status === "ADJUSTED" ? "Justeret af din lærer" : "Godkendt af din lærer"}</span>
            </article>
          )))}
        </div>
      )}
    </section>
  );
}
