"use client";

import { useEffect, useState } from "react";
import { downloadTeacherProgressReport, fetchTeacherProgressReport, type TeacherProgressReportRow } from "../../lib/auth";

export default function TeacherReportsPanel() {
  const [rows, setRows] = useState<TeacherProgressReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchTeacherProgressReport()
      .then((report) => {
        if (!cancelled) setRows(report.rows);
      })
      .catch(() => {
        if (!cancelled) {
          setLoadFailed(true);
          setNotice("Kunne ikke hente rapporten.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function exportCsv() {
    try {
      const blob = await downloadTeacherProgressReport();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "pil-elevrapport.csv";
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setNotice("Rapporten kunne ikke eksporteres.");
    }
  }

  return (
    <section className="panel" id="rapporter" style={{ marginTop: 16 }}>
      <div className="panel-head">
        <div>
          <h2 className="panel-title">Rapporter og eksport</h2>
          <p className="panel-hint">Et kompakt lærer-overblik over progression, lektier, øvning og delt feedback.</p>
        </div>
        <button className="primary-small" type="button" onClick={() => void exportCsv()} disabled={loading}>
          Eksportér CSV
        </button>
      </div>
      {loading && <p className="task-desc">Henter rapport…</p>}
      {!loading && !loadFailed && rows.length === 0 && <p className="task-desc">Ingen aktive elever at rapportere på.</p>}
      {!loading && rows.length > 0 && (
        <div className="goal-list" role="table" aria-label="Elevrapport">
          {rows.map((row) => (
            <div className="goal-item" role="row" key={row.student.id}>
              <span>
                <strong>{row.student.displayName ?? row.student.email ?? "Elev"}</strong>
                <small style={{ display: "block", opacity: 0.7 }}>
                  Niveau {row.currentLevel?.number ?? "–"} → {row.targetLevel?.number ?? "–"} · {row.assignmentCount} lektier · {row.practiceSessionCount} øvesessioner
                </small>
              </span>
              <span style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <span className="mini-tag">{row.completedPracticeSessionCount} afsluttet</span>
                <span className="mini-tag">{row.feedbackCount} feedback</span>
                {row.lastPracticeAt && (
                  <span className="mini-tag">
                    Sidst {new Date(row.lastPracticeAt).toLocaleDateString("da-DK")}
                  </span>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
      {notice && <p className="task-desc" role="alert">{notice}</p>}
    </section>
  );
}
