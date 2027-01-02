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

  if (loading) return <div className="main-area"><p>Henter retentionstatus…</p></div>;

  return (
    <div className="main-area admin-ui-page-medium">
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Retention og sletning</h1>
          <p className="page-sub">Planlagte og gennemførte sletningsjob for fillager.</p>
        </div>
        <div className="admin-ui-row admin-ui-gap-10">
          <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
          <button type="button" onClick={() => void refresh()} disabled={refreshing} className="admin-ui-button">{refreshing ? "Opdaterer…" : "Opdatér retention"}</button>
        </div>
      </header>

      {error && <p role="alert" className="admin-ui-alert admin-ui-alert-error">{error}</p>}
      {snapshot && <>
        <p className="admin-ui-muted admin-ui-small admin-ui-mb-16">
          Senest opdateret {new Date(snapshot.generatedAt).toLocaleString("da-DK")}
        </p>
        <section className="admin-ui-panel" aria-labelledby="retention-jobs-heading">
          <div className="panel-head">
            <div>
              <h2 id="retention-jobs-heading" className="panel-title">Sletningsjob</h2>
              <p className="panel-hint">Seneste 25 job med tekniske statusser og tidspunkter.</p>
            </div>
            <span className="mini-tag">{snapshot.jobs.length} job</span>
          </div>
          {snapshot.jobs.length === 0 ? <p className="task-desc">Der er endnu ingen sletningsjob.</p> : <div className="admin-ui-table-wrap">
            <table className="admin-ui-table admin-ui-table-sm">
              <thead><tr className="admin-ui-table-head">
                <th className="admin-ui-table-cell-sm">Job</th>
                <th className="admin-ui-table-cell-sm">Status</th>
                <th className="admin-ui-table-cell-sm">Forsøg</th>
                <th className="admin-ui-table-cell-sm">Næste forsøg</th>
                <th className="admin-ui-table-cell-sm">Lease</th>
                <th className="admin-ui-table-cell-sm">Gennemført</th>
                <th className="admin-ui-table-cell-sm">Oprettet</th>
              </tr></thead>
              <tbody>
                {snapshot.jobs.map((job) => <tr key={job.id} className="admin-ui-table-row">
                  <td className="admin-ui-table-cell-xs admin-ui-mono admin-ui-nowrap">{job.id.slice(0, 8)}</td>
                  <td className={job.status === "FAILED" ? "admin-ui-table-cell-xs admin-ui-status-error admin-ui-weight-600" : "admin-ui-table-cell-xs admin-ui-text admin-ui-weight-600"}>{statusLabels[job.status] ?? job.status}</td>
                  <td className="admin-ui-table-cell-xs">{job.attempts}</td>
                  <td className="admin-ui-table-cell-xs admin-ui-nowrap">{dateLabel(job.nextAttemptAt)}</td>
                  <td className="admin-ui-table-cell-xs admin-ui-nowrap">{job.leaseUntil ? dateLabel(job.leaseUntil) : "Ingen aktiv lease"}</td>
                  <td className="admin-ui-table-cell-xs admin-ui-nowrap">{dateLabel(job.completedAt)}</td>
                  <td className="admin-ui-table-cell-xs admin-ui-nowrap">{dateLabel(job.createdAt)}</td>
                </tr>)}
              </tbody>
            </table>
          </div>}
        </section>
      </>}
      <p className="admin-ui-muted admin-ui-small admin-ui-mt-18">
        Oversigten viser ikke fillager-nøgler, elevidentitet eller fejlbeskeder. Retention-workerens sundhedstatus findes under Driftsstatus.
      </p>
    </div>
  );
}
