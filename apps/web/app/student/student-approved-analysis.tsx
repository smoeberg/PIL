"use client";

import { useEffect, useState } from "react";
import { fetchStudentApprovedAnalyses, type StudentApprovedAnalysis } from "../../lib/auth";

export default function StudentApprovedAnalysis() {
  const [items, setItems] = useState<StudentApprovedAnalysis[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchStudentApprovedAnalyses()
      .then((result) => { if (!cancelled) setItems(result); })
      .catch(() => { if (!cancelled) setError("Analysefeedback kunne ikke hentes. Prøv igen."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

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
      {error && <p className="task-desc" role="alert">{error}</p>}
      {!loading && !error && items.length === 0 && (
        <p className="task-desc">Der er endnu ingen lærer-godkendt analysefeedback. Når din lærer har vurderet en analyse, vises den her.</p>
      )}
      {!loading && !error && items.some((item) => item.interpretations.length > 0) && (
        <div className="goal-list">
          {items.flatMap((job) => job.interpretations.map((interpretation) => (
            <article className="goal-item" key={interpretation.id}>
              <div>
                <strong>{job.audioAsset.assignment?.title ?? "Din øveoptagelse"}</strong>
                <p className="task-desc">{interpretation.adjustedSuggestion ?? interpretation.suggestion}</p>
              </div>
              <span className="mini-tag">{interpretation.status === "ADJUSTED" ? "Justeret af din lærer" : "Godkendt af din lærer"}</span>
            </article>
          )))}
        </div>
      )}
    </section>
  );
}
