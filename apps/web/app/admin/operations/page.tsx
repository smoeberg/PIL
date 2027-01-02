"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, destinationForMe, type Me } from "../../../lib/auth";

type Queue = {
  pending: number;
  processing?: number;
  running?: number;
  completed?: number;
  sent?: number;
  failed: number;
  deadLetters?: number;
  retryScheduled?: number;
  expiredLeases: number;
  oldestPendingAgeSeconds: number | null;
};
type RecentAnalysisJob = {
  id: string;
  status: string;
  engineName: string | null;
  engineVersion: string | null;
  attempts: number;
  leaseUntil: string | null;
  createdAt: string;
  updatedAt: string;
  audio: { kind: string; format: string; durationSec: number | null; retentionUntil: string | null } | null;
};
type OperationsSnapshot = {
  generatedAt: string;
  recentAnalysisJobs: RecentAnalysisJob[];
  workers: { service: string; status: "healthy" | "unhealthy" | "not-configured" }[];
  analysis: Queue & { completed: number; running: number; latestFailure: { at: string; attempts: number } | null };
  invitationMail: Queue & { sent: number; deadLetters: number; retryScheduled: number };
  organizationInvitationMail: Queue & { sent: number; deadLetters: number; retryScheduled: number };
};


function ageLabel(seconds: number | null): string {
  if (seconds === null) return "Ingen kø";
  if (seconds < 60) return `${seconds} sek.`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min.`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} timer`;
  return `${Math.floor(seconds / 86400)} dage`;
}

function Metric({ label, value, warning = false }: { label: string; value: number | string; warning?: boolean }) {
  return (
    <div className="admin-ui-metric">
      <div className="admin-ui-metric-label">{label}</div>
      <div className={warning ? "admin-ui-metric-value admin-ui-status-error" : "admin-ui-metric-value"}>{value}</div>
    </div>
  );
}

function QueuePanel({ title, queue, isAnalysis = false }: { title: string; queue: Queue; isAnalysis?: boolean }) {
  return (
    <section className="admin-ui-panel">
      <h2 className="admin-ui-section-title admin-ui-mb-16">{title}</h2>
      <div className="admin-ui-grid admin-ui-grid-queue">
        <Metric label="Afventer" value={queue.pending} warning={queue.pending > 0} />
        {isAnalysis
          ? <Metric label="Kører" value={queue.running ?? 0} />
          : <Metric label="Behandles" value={queue.processing ?? 0} />}
        {isAnalysis
          ? <Metric label="Fuldført" value={queue.completed ?? 0} />
          : <Metric label="Sendt" value={queue.sent ?? 0} />}
        <Metric label="Fejlet" value={queue.failed} warning={queue.failed > 0} />
        <Metric label="Dead letters" value={queue.deadLetters ?? 0} warning={(queue.deadLetters ?? 0) > 0} />
        <Metric label="Udløbne leases" value={queue.expiredLeases} warning={queue.expiredLeases > 0} />
      </div>
      <p className="admin-ui-subtle admin-ui-small admin-ui-mt-16">
        Ældste ventende: <strong>{ageLabel(queue.oldestPendingAgeSeconds)}</strong>
        {!isAnalysis && <> · Retry planlagt: <strong>{queue.retryScheduled ?? 0}</strong></>}
      </p>
    </section>
  );
}

function RecentAnalysisJobs({ jobs }: { jobs: RecentAnalysisJob[] }) {
  const statusLabel: Record<string, string> = {
    PENDING: "Afventer",
    RUNNING: "Kører",
    COMPLETED: "Fuldført",
    FAILED: "Fejlet",
  };
  return (
    <section className="admin-ui-panel">
      <div className="admin-ui-row-between admin-ui-mb-14">
        <h2 className="admin-ui-section-title admin-ui-m-0">Seneste analysejob</h2>
        <span className="admin-ui-muted admin-ui-small">Seneste {jobs.length}</span>
      </div>
      <div className="admin-ui-table-wrap">
        <table className="admin-ui-table admin-ui-table-sm">
          <thead><tr className="admin-ui-table-head">
            <th className="admin-ui-table-cell-sm">Job</th>
            <th className="admin-ui-table-cell-sm">Status</th>
            <th className="admin-ui-table-cell-sm">Motor</th>
            <th className="admin-ui-table-cell-sm">Forsøg</th>
            <th className="admin-ui-table-cell-sm">Lyd</th>
            <th className="admin-ui-table-cell-sm">Oprettet</th>
            <th className="admin-ui-table-cell-sm">Lease / retention</th>
          </tr></thead>
          <tbody>
            {jobs.map((job) => {
              const expiredLease = job.status === "RUNNING" && job.leaseUntil !== null && new Date(job.leaseUntil).getTime() < Date.now();
              return (
                <tr key={job.id} className="admin-ui-table-row">
                  <td className="admin-ui-table-cell-xs admin-ui-mono admin-ui-nowrap">{job.id.slice(0, 8)}</td>
                  <td className={job.status === "FAILED" || expiredLease ? "admin-ui-table-cell-xs admin-ui-status-error admin-ui-weight-600" : "admin-ui-table-cell-xs admin-ui-text admin-ui-weight-600"}>
                    {statusLabel[job.status] ?? job.status}{expiredLease ? " · lease udløbet" : ""}
                  </td>
                  <td className="admin-ui-table-cell-xs admin-ui-nowrap">{job.engineName ?? "Ikke valgt"}{job.engineVersion ? ` · ${job.engineVersion}` : ""}</td>
                  <td className="admin-ui-table-cell-xs">{job.attempts}</td>
                  <td className="admin-ui-table-cell-xs admin-ui-nowrap">
                    {job.audio ? `${job.audio.kind} · ${job.audio.format}${job.audio.durationSec === null ? "" : ` · ${job.audio.durationSec}s`}` : "Lyd ikke tilgængelig"}
                  </td>
                  <td className="admin-ui-table-cell-xs admin-ui-nowrap">{new Date(job.createdAt).toLocaleString("da-DK")}</td>
                  <td className="admin-ui-table-cell-xs admin-ui-nowrap">
                    {job.leaseUntil ? `Lease: ${new Date(job.leaseUntil).toLocaleString("da-DK")}` : "Ingen aktiv lease"}
                    {job.audio?.retentionUntil ? <div className="admin-ui-muted">Sletning: {new Date(job.audio.retentionUntil).toLocaleDateString("da-DK")}</div> : null}
                  </td>
                </tr>
              );
            })}
            {jobs.length === 0 && <tr><td colSpan={7} className="admin-ui-empty admin-ui-empty-sm">Der er endnu ingen analysejob.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="admin-ui-muted admin-ui-tiny admin-ui-mt-13">
        Listen viser tekniske jobmetadata. Den viser ikke elevidentitet, lydindhold, analysefejl, observationer eller AI-fortolkninger.
      </p>
    </section>
  );
}

export default function AdminOperationsPage() {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<OperationsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const result = await apiFetch<OperationsSnapshot>("/admin/operations");
      setSnapshot(result);
    } catch {
      setError("Driftsstatus kunne ikke hentes. Kontrollér API-forbindelsen.");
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

  if (loading) return <div className="main-area"><p>Henter driftsstatus…</p></div>;

  return (
    <div className="main-area admin-ui-page-medium">
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Driftsstatus</h1>
          <p className="page-sub">Analysejob, invitationskøer, retries og udløbne leases.</p>
        </div>
        <div className="admin-ui-row admin-ui-gap-10">
          <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
          <button type="button" onClick={() => void refresh()} disabled={refreshing} className="admin-ui-button">{refreshing ? "Opdaterer…" : "Opdatér status"}</button>
        </div>
      </header>

      {error && <p role="alert" className="admin-ui-alert admin-ui-alert-error">{error}</p>}
      {snapshot && <>
        <p className="admin-ui-muted admin-ui-small admin-ui-mb-16">
          Senest opdateret {new Date(snapshot.generatedAt).toLocaleString("da-DK")}
        </p>
        <section className="admin-ui-panel admin-ui-mb-14">
          <h2 className="admin-ui-section-title admin-ui-mb-16">Workerstatus</h2>
          <div className="admin-ui-grid admin-ui-grid-workers">
            {snapshot.workers.map((worker) => {
              const label = worker.status === "healthy" ? "Sund"
                : worker.status === "unhealthy" ? "Ikke tilgængelig" : "Ikke konfigureret";
              return (
                <div key={worker.service} className="admin-ui-row-between admin-ui-gap-10">
                  <span className="admin-ui-text admin-ui-small">{worker.service}</span>
                  <strong className={worker.status === "healthy" ? "admin-ui-small admin-ui-status-ok" : worker.status === "unhealthy" ? "admin-ui-small admin-ui-status-error" : "admin-ui-small admin-ui-muted"}>{label}</strong>
                </div>
              );
            })}
          </div>
        </section>
        <div className="admin-ui-stack">
          <QueuePanel title="Muse-analyse" queue={snapshot.analysis} isAnalysis/>
          <QueuePanel title="Undervisningsinvitationer" queue={snapshot.invitationMail}/>
          <QueuePanel title="Organisationsinvitationer" queue={snapshot.organizationInvitationMail}/>
        </div>
        <div className="admin-ui-mt-14"><RecentAnalysisJobs jobs={snapshot.recentAnalysisJobs ?? []}/></div>
        {snapshot.analysis.latestFailure && <p className="admin-ui-subtle admin-ui-small admin-ui-mt-16">
          Seneste fejlede analysejob: {new Date(snapshot.analysis.latestFailure.at).toLocaleString("da-DK")}
          {" · "}forsøg {snapshot.analysis.latestFailure.attempts}
        </p>}
      </>}
      <p className="admin-ui-muted admin-ui-small admin-ui-mt-18">
        Statusdata læses fra de eksisterende job- og outbox-tabeller. Ingen modtageradresser, invitationstokens eller fejlbeskeder vises her.
      </p>
    </div>
  );
}
