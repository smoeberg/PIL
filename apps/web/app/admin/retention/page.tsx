"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, destinationForMe, type Me } from "../../../lib/auth";

type RetentionJob = {
  id: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  attempts: number;
  nextAttemptAt: string;
  leaseUntil: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
type RetentionResult = { generatedAt: string; jobs: RetentionJob[] };

const panelStyle = {
  border: "1px solid #e2e8e1",
  borderRadius: 12,
  background: "#fff",
  padding: 20,
};

const statusLabels: Record<RetentionJob["status"], string> = {
  PENDING: "Planlagt",
  PROCESSING: "Behandles",
  COMPLETED: "Gennemført",
  FAILED: "Fejlet",
};

function dateLabel(value: string | null): string {
  return value ? new Date(value).toLocaleString("da-DK") : "—";
}

export default function AdminRetentionPage() {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<RetentionResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setSnapshot(await apiFetch<RetentionResult>("/admin/retention"));
    } catch {
      setError("Retentionjobbene kunne ikke hentes. Kontrollér API-forbindelsen.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Me>("/me").then((me) => {
      if (cancelled) return;
      if (me.user.role !== "PIL_ADMIN") {
        router.replace(destinationForMe(me));
        return;
      }
      void load().finally(() => { if (!cancelled) setLoading(false); });
    }).catch(() => {
      if (!cancelled) router.replace("/login");
    });
    return () => { cancelled = true; };
  }, [router, load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  if (loading) return <main className="main-area"><p>Henter retentionstatus…</p></main>;

  return (
    <main className="main-area" style={{ maxWidth: 1100 }}>
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Retention og sletning</h1>
          <p className="page-sub">Planlagte og gennemførte sletningsjob for fillager.</p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
          <button type="button" onClick={() => void refresh()} disabled={refreshing} style={{
            border: 0, borderRadius: 7, padding: "10px 15px", background: "#315f4c",
            color: "#fff", fontWeight: 600, cursor: "pointer",
          }}>{refreshing ? "Opdaterer…" : "Opdatér retention"}</button>
        </div>
      </header>

      {error && <p role="alert" style={{ padding: 12, borderRadius: 7, background: "#f8e9e4", color: "#8d3e2d" }}>{error}</p>}
      {snapshot && <>
        <p style={{ color: "#718075", fontSize: 12, margin: "0 0 16px" }}>
          Senest opdateret {new Date(snapshot.generatedAt).toLocaleString("da-DK")}
        </p>
        <section style={panelStyle} aria-labelledby="retention-jobs-heading">
          <div className="panel-head">
            <div>
              <h2 id="retention-jobs-heading" className="panel-title">Sletningsjob</h2>
              <p className="panel-hint">Seneste 25 job med tekniske statusser og tidspunkter.</p>
            </div>
            <span className="mini-tag">{snapshot.jobs.length} job</span>
          </div>
          {snapshot.jobs.length === 0 ? <p className="task-desc">Der er endnu ingen sletningsjob.</p> : <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
              <thead><tr style={{ color: "#718075", borderBottom: "1px solid #e5eae3" }}>
                <th style={{ padding: "9px 7px" }}>Job</th>
                <th style={{ padding: "9px 7px" }}>Status</th>
                <th style={{ padding: "9px 7px" }}>Forsøg</th>
                <th style={{ padding: "9px 7px" }}>Næste forsøg</th>
                <th style={{ padding: "9px 7px" }}>Lease</th>
                <th style={{ padding: "9px 7px" }}>Gennemført</th>
                <th style={{ padding: "9px 7px" }}>Oprettet</th>
              </tr></thead>
              <tbody>
                {snapshot.jobs.map((job) => <tr key={job.id} style={{ borderBottom: "1px solid #edf0eb" }}>
                  <td style={{ padding: "11px 7px", fontFamily: "monospace", whiteSpace: "nowrap" }}>{job.id.slice(0, 8)}</td>
                  <td style={{ padding: "11px 7px", color: job.status === "FAILED" ? "#9b452e" : "#34463b", fontWeight: 650 }}>{statusLabels[job.status] ?? job.status}</td>
                  <td style={{ padding: "11px 7px" }}>{job.attempts}</td>
                  <td style={{ padding: "11px 7px", whiteSpace: "nowrap" }}>{dateLabel(job.nextAttemptAt)}</td>
                  <td style={{ padding: "11px 7px", whiteSpace: "nowrap" }}>{job.leaseUntil ? dateLabel(job.leaseUntil) : "Ingen aktiv lease"}</td>
                  <td style={{ padding: "11px 7px", whiteSpace: "nowrap" }}>{dateLabel(job.completedAt)}</td>
                  <td style={{ padding: "11px 7px", whiteSpace: "nowrap" }}>{dateLabel(job.createdAt)}</td>
                </tr>)}
              </tbody>
            </table>
          </div>}
        </section>
      </>}
      <p style={{ color: "#718075", fontSize: 12, marginTop: 18 }}>
        Oversigten viser ikke fillager-nøgler, elevidentitet eller fejlbeskeder. Retention-workerens sundhedstatus findes under Driftsstatus.
      </p>
    </main>
  );
}
