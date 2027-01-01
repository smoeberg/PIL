"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, destinationForMe, type Me } from "../../lib/auth";

type OperationsSnapshot = {
  generatedAt: string;
  workers: { service: string; status: "healthy" | "unhealthy" | "not-configured" }[];
  analysis: { pending: number; running: number; completed: number; failed: number; expiredLeases: number };
  invitationMail: { pending: number; processing: number; sent: number; failed: number; deadLetters: number; expiredLeases: number };
  organizationInvitationMail: { pending: number; processing: number; sent: number; failed: number; deadLetters: number; expiredLeases: number };
};

const panelStyle = { border: "1px solid #e2e8e1", borderRadius: 12, background: "#fff", padding: 20 };
const metricStyle = { fontSize: 26, fontWeight: 700 as const, color: "#20382c" };

function Metric({ label, value, warning = false }: { label: string; value: number; warning?: boolean }) {
  return <div><div style={{ color: "#718075", fontSize: 12, marginBottom: 5 }}>{label}</div><div style={{ ...metricStyle, color: warning ? "#9b452e" : "#20382c" }}>{value}</div></div>;
}

function workerLabel(service: string): string {
  const labels: Record<string, string> = {
    "muse-worker": "Muse-analyse",
    "retention-worker": "Retention",
    "invitation-mailer": "Lærerinvitationer",
    "organization-invitation-mailer": "Organisationsinvitationer",
  };
  return labels[service] ?? service;
}

function statusLabel(status: OperationsSnapshot["workers"][number]["status"]): string {
  if (status === "healthy") return "Sund";
  if (status === "unhealthy") return "Ikke tilgængelig";
  return "Ikke konfigureret";
}

export default function AdminHome() {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<OperationsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setSnapshot(await apiFetch<OperationsSnapshot>("/admin/operations"));
    } catch {
      setError("Platformens driftsstatus kunne ikke hentes. Du kan stadig åbne de enkelte administrationsområder.");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Me>("/me").then((me) => {
      if (cancelled) return;
      if (me.user.role !== "PIL_ADMIN") { router.replace(destinationForMe(me)); return; }
      void load().finally(() => { if (!cancelled) setLoading(false); });
    }).catch(() => { if (!cancelled) router.replace("/login"); });
    return () => { cancelled = true; };
  }, [router, load]);

  async function refresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const failed = snapshot ? snapshot.analysis.failed + snapshot.invitationMail.failed + snapshot.organizationInvitationMail.failed : 0;
  const deadLetters = snapshot ? snapshot.invitationMail.deadLetters + snapshot.organizationInvitationMail.deadLetters : 0;
  const attentionWorkers = snapshot?.workers.filter((worker) => worker.status !== "healthy").length ?? 0;

  if (loading) return <div className="main-area"><p>Henter platformsoverblik…</p></div>;

  return (
    <div className="main-area pil-admin-page" style={{ maxWidth: 1120 }}>
      <header className="page-head">
        <div><p className="eyebrow">PIL PLATFORM</p><h1>Platformsoverblik</h1><p className="page-sub">Samlet indgang til brugere, e-mail og den tekniske drift.</p></div>
        <div className="head-actions"><Link className="text-link" href="/account">Konto og profil</Link><button type="button" onClick={() => void refresh()} disabled={refreshing} style={{ border: 0, borderRadius: 7, padding: "10px 15px", background: "#315f4c", color: "#fff", fontWeight: 600, cursor: "pointer" }}>{refreshing ? "Opdaterer…" : "Opdatér status"}</button></div>
      </header>

      {error && <p role="alert" style={{ padding: 12, borderRadius: 7, background: "#f8e9e4", color: "#8d3e2d" }}>{error}</p>}

      <section style={{ ...panelStyle, marginBottom: 14 }} aria-labelledby="platform-status-heading">
        <div className="panel-head"><div><h2 id="platform-status-heading" className="panel-title">Systemstatus</h2><p className="panel-hint">Status fra API'ets driftskontrol.</p></div>
          {snapshot && <span className="mini-tag">{attentionWorkers || failed || deadLetters ? "Kræver opmærksomhed" : "Ingen registrerede fejl"}</span>}
        </div>
        {snapshot ? <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 18 }}>
            <Metric label="Fejlede job og mails" value={failed} warning={failed > 0} />
            <Metric label="Dead letters" value={deadLetters} warning={deadLetters > 0} />
            <Metric label="Workers uden sund status" value={attentionWorkers} warning={attentionWorkers > 0} />
            <Metric label="Ventende analysejob" value={snapshot.analysis.pending} warning={snapshot.analysis.pending > 0} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10, marginTop: 22 }}>
            {snapshot.workers.map((worker) => <div key={worker.service} style={{ display: "flex", justifyContent: "space-between", gap: 10, borderTop: "1px solid #edf0eb", paddingTop: 11 }}>
              <span style={{ color: "#34463b", fontSize: 13 }}>{workerLabel(worker.service)}</span>
              <strong style={{ color: worker.status === "healthy" ? "#315f4c" : worker.status === "unhealthy" ? "#9b452e" : "#718075", fontSize: 12 }}>{statusLabel(worker.status)}</strong>
            </div>)}
          </div>
          <p style={{ color: "#718075", fontSize: 12, margin: "16px 0 0" }}>Senest opdateret {new Date(snapshot.generatedAt).toLocaleString("da-DK")}.</p>
        </> : <p className="task-desc">Driftsstatus er ikke tilgængelig lige nu. Brug navigationen til at åbne administrationen.</p>}
      </section>

      <section aria-labelledby="admin-areas-heading">
        <h2 id="admin-areas-heading" className="panel-title" style={{ marginBottom: 12 }}>Administrationsområder</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
          <Link href="/admin/platform-profile" style={{ ...panelStyle, color: "inherit", textDecoration: "none" }}><h3 style={{ margin: "0 0 8px", color: "#20382c", fontSize: 16 }}>Virksomhedsprofil</h3><p style={{ margin: 0, color: "#657468", fontSize: 13 }}>Administrér platformens virksomheds- og kontaktoplysninger. Ingen oplysninger er forudfyldt.</p></Link>
          <Link href="/admin/users" style={{ ...panelStyle, color: "inherit", textDecoration: "none" }}><h3 style={{ margin: "0 0 8px", color: "#20382c", fontSize: 16 }}>Brugere</h3><p style={{ margin: 0, color: "#657468", fontSize: 13 }}>Søg brugere, se globale roller og administrér kontostatus.</p></Link>
          <Link href="/admin/organizations" style={{ ...panelStyle, color: "inherit", textDecoration: "none" }}><h3 style={{ margin: "0 0 8px", color: "#20382c", fontSize: 16 }}>Organisationer</h3><p style={{ margin: 0, color: "#657468", fontSize: 13 }}>Se organisationer og aggregeret medlems- og relationsstatus på tværs af PIL.</p></Link>
          <Link href="/admin/relationships" style={{ ...panelStyle, color: "inherit", textDecoration: "none" }}><h3 style={{ margin: "0 0 8px", color: "#20382c", fontSize: 16 }}>Undervisningsrelationer</h3><p style={{ margin: 0, color: "#657468", fontSize: 13 }}>Fejlsøg invitationer og relationsstatus uden adgang til privat elevindhold.</p></Link>
          <Link href="/admin/mail" style={{ ...panelStyle, color: "inherit", textDecoration: "none" }}><h3 style={{ margin: "0 0 8px", color: "#20382c", fontSize: 16 }}>E-mail</h3><p style={{ margin: 0, color: "#657468", fontSize: 13 }}>Konfigurér mailserver, test forbindelse og vedligehold skabeloner.</p></Link>
          <Link href="/admin/operations" style={{ ...panelStyle, color: "inherit", textDecoration: "none" }}><h3 style={{ margin: "0 0 8px", color: "#20382c", fontSize: 16 }}>Driftsstatus</h3><p style={{ margin: 0, color: "#657468", fontSize: 13 }}>Undersøg jobkøer, invitationer, retries og workerstatus.</p></Link>
          <Link href="/admin/operations-settings" style={{ ...panelStyle, color: "inherit", textDecoration: "none" }}><h3 style={{ margin: "0 0 8px", color: "#20382c", fontSize: 16 }}>Driftsindstillinger</h3><p style={{ margin: 0, color: "#657468", fontSize: 13 }}>Udfyld leverandører, regioner og genopretningsmål via formular uden forudfyldte værdier.</p></Link>
          <Link href="/admin/retention" style={{ ...panelStyle, color: "inherit", textDecoration: "none" }}><h3 style={{ margin: "0 0 8px", color: "#20382c", fontSize: 16 }}>Retention</h3><p style={{ margin: 0, color: "#657468", fontSize: 13 }}>Se planlagte og gennemførte sletningsjob uden fillager-nøgler.</p></Link>
          <Link href="/admin/storage" style={{ ...panelStyle, color: "inherit", textDecoration: "none" }}><h3 style={{ margin: "0 0 8px", color: "#20382c", fontSize: 16 }}>Fillager og backup</h3><p style={{ margin: 0, color: "#657468", fontSize: 13 }}>Se aggregeret lagerstatus, retention og restore-vejledning uden filnøgler.</p></Link>
          <Link href="/admin/audit" style={{ ...panelStyle, color: "inherit", textDecoration: "none" }}><h3 style={{ margin: "0 0 8px", color: "#20382c", fontSize: 16 }}>Auditlog</h3><p style={{ margin: 0, color: "#657468", fontSize: 13 }}>Se seneste administrative hændelser og systemhandlinger.</p></Link>
        </div>
      </section>
      <p style={{ color: "#718075", fontSize: 12, marginTop: 18 }}>Overblikket viser aggregerede driftsdata. Det giver ikke adgang til private elevoptagelser, noter eller undervisningsindhold.</p>
    </div>
  );
}
