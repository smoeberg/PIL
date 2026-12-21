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

const panelStyle = {
  border: "1px solid #e2e8e1",
  borderRadius: 12,
  background: "#fff",
  padding: 20,
};
const numberStyle = { fontSize: 26, fontWeight: 700 as const, color: "#20382c" };

function ageLabel(seconds: number | null): string {
  if (seconds === null) return "Ingen kø";
  if (seconds < 60) return `${seconds} sek.`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min.`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} timer`;
  return `${Math.floor(seconds / 86400)} dage`;
}

function Metric({ label, value, warning = false }: { label: string; value: number | string; warning?: boolean }) {
  return (
    <div style={{ minWidth: 105 }}>
      <div style={{ fontSize: 11, color: "#718075", marginBottom: 4 }}>{label}</div>
      <div style={{ ...numberStyle, color: warning ? "#9b452e" : "#20382c" }}>{value}</div>
    </div>
  );
}

function QueuePanel({ title, queue, isAnalysis = false }: { title: string; queue: Queue; isAnalysis?: boolean }) {
  return (
    <section style={panelStyle}>
      <h2 style={{ fontSize: 17, margin: "0 0 16px", color: "#20382c" }}>{title}</h2>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 16 }}>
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
      <p style={{ margin: "16px 0 0", color: "#657468", fontSize: 12 }}>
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
    <section style={panelStyle}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, marginBottom: 14 }}>
        <h2 style={{ fontSize: 17, margin: 0, color: "#20382c" }}>Seneste analysejob</h2>
        <span style={{ fontSize: 12, color: "#718075" }}>Seneste {jobs.length}</span>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
          <thead><tr style={{ color: "#718075", borderBottom: "1px solid #e5eae3" }}>
            <th style={{ padding: "9px 7px" }}>Job</th>
            <th style={{ padding: "9px 7px" }}>Status</th>
            <th style={{ padding: "9px 7px" }}>Motor</th>
            <th style={{ padding: "9px 7px" }}>Forsøg</th>
            <th style={{ padding: "9px 7px" }}>Lyd</th>
            <th style={{ padding: "9px 7px" }}>Oprettet</th>
            <th style={{ padding: "9px 7px" }}>Lease / retention</th>
          </tr></thead>
          <tbody>
            {jobs.map((job) => {
              const expiredLease = job.status === "RUNNING" && job.leaseUntil !== null && new Date(job.leaseUntil).getTime() < Date.now();
              return (
                <tr key={job.id} style={{ borderBottom: "1px solid #edf0eb" }}>
                  <td style={{ padding: "11px 7px", fontFamily: "monospace", whiteSpace: "nowrap" }}>{job.id.slice(0, 8)}</td>
                  <td style={{ padding: "11px 7px", color: job.status === "FAILED" || expiredLease ? "#9b452e" : "#34463b", fontWeight: 650 }}>
                    {statusLabel[job.status] ?? job.status}{expiredLease ? " · lease udløbet" : ""}
                  </td>
                  <td style={{ padding: "11px 7px", whiteSpace: "nowrap" }}>{job.engineName ?? "Ikke valgt"}{job.engineVersion ? ` · ${job.engineVersion}` : ""}</td>
                  <td style={{ padding: "11px 7px" }}>{job.attempts}</td>
                  <td style={{ padding: "11px 7px", whiteSpace: "nowrap" }}>
                    {job.audio ? `${job.audio.kind} · ${job.audio.format}${job.audio.durationSec === null ? "" : ` · ${job.audio.durationSec}s`}` : "Lyd ikke tilgængelig"}
                  </td>
                  <td style={{ padding: "11px 7px", whiteSpace: "nowrap" }}>{new Date(job.createdAt).toLocaleString("da-DK")}</td>
                  <td style={{ padding: "11px 7px", whiteSpace: "nowrap" }}>
                    {job.leaseUntil ? `Lease: ${new Date(job.leaseUntil).toLocaleString("da-DK")}` : "Ingen aktiv lease"}
                    {job.audio?.retentionUntil ? <div style={{ color: "#718075" }}>Sletning: {new Date(job.audio.retentionUntil).toLocaleDateString("da-DK")}</div> : null}
                  </td>
                </tr>
              );
            })}
            {jobs.length === 0 && <tr><td colSpan={7} style={{ padding: 22, textAlign: "center", color: "#718075" }}>Der er endnu ingen analysejob.</td></tr>}
          </tbody>
        </table>
      </div>
      <p style={{ margin: "13px 0 0", color: "#718075", fontSize: 11 }}>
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

  if (loading) return <main className="main-area"><p>Henter driftsstatus…</p></main>;

  return (
    <main className="main-area" style={{ maxWidth: 1100 }}>
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Driftsstatus</h1>
          <p className="page-sub">Analysejob, invitationskøer, retries og udløbne leases.</p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
          <button type="button" onClick={() => void refresh()} disabled={refreshing} style={{
            border: 0, borderRadius: 7, padding: "10px 15px", background: "#315f4c",
            color: "#fff", fontWeight: 600, cursor: "pointer",
          }}>{refreshing ? "Opdaterer…" : "Opdatér status"}</button>
        </div>
      </header>

      {error && <p role="alert" style={{ padding: 12, borderRadius: 7, background: "#f8e9e4", color: "#8d3e2d" }}>{error}</p>}
      {snapshot && <>
        <p style={{ color: "#718075", fontSize: 12, margin: "0 0 16px" }}>
          Senest opdateret {new Date(snapshot.generatedAt).toLocaleString("da-DK")}
        </p>
        <section style={{ ...panelStyle, marginBottom: 14 }}>
          <h2 style={{ fontSize: 17, margin: "0 0 16px", color: "#20382c" }}>Workerstatus</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
            {snapshot.workers.map((worker) => {
              const label = worker.status === "healthy" ? "Sund"
                : worker.status === "unhealthy" ? "Ikke tilgængelig" : "Ikke konfigureret";
              const color = worker.status === "healthy" ? "#315f4c"
                : worker.status === "unhealthy" ? "#9b452e" : "#718075";
              return (
                <div key={worker.service} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
                  <span style={{ fontSize: 13, color: "#34463b" }}>{worker.service}</span>
                  <strong style={{ fontSize: 12, color }}>{label}</strong>
                </div>
              );
            })}
          </div>
        </section>
        <div style={{ display: "grid", gap: 14 }}>
          <QueuePanel title="Muse-analyse" queue={snapshot.analysis} isAnalysis/>
          <QueuePanel title="Undervisningsinvitationer" queue={snapshot.invitationMail}/>
          <QueuePanel title="Organisationsinvitationer" queue={snapshot.organizationInvitationMail}/>
        </div>
        <div style={{ marginTop: 14 }}><RecentAnalysisJobs jobs={snapshot.recentAnalysisJobs ?? []}/></div>
        {snapshot.analysis.latestFailure && <p style={{ marginTop: 16, fontSize: 12, color: "#657468" }}>
          Seneste fejlede analysejob: {new Date(snapshot.analysis.latestFailure.at).toLocaleString("da-DK")}
          {" · "}forsøg {snapshot.analysis.latestFailure.attempts}
        </p>}
      </>}
      <p style={{ color: "#718075", fontSize: 12, marginTop: 18 }}>
        Statusdata læses fra de eksisterende job- og outbox-tabeller. Ingen modtageradresser, invitationstokens eller fejlbeskeder vises her.
      </p>
    </main>
  );
}
