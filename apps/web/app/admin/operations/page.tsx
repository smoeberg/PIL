"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, type Me } from "../../../lib/auth";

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
type OperationsSnapshot = {
  generatedAt: string;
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
        router.replace("/");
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
        <button type="button" onClick={() => void refresh()} disabled={refreshing} style={{
          border: 0, borderRadius: 7, padding: "10px 15px", background: "#315f4c",
          color: "#fff", fontWeight: 600, cursor: "pointer",
        }}>{refreshing ? "Opdaterer…" : "Opdatér status"}</button>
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
