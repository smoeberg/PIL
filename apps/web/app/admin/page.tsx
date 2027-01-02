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


function Metric({ label, value, warning = false }: { label: string; value: number; warning?: boolean }) {
  return <div><div className="admin-ui-metric-label">{label}</div><div className={warning ? "admin-ui-metric-value admin-ui-status-error" : "admin-ui-metric-value"}>{value}</div></div>;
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
    <div className="main-area pil-admin-page admin-ui-page">
      <header className="page-head">
        <div><p className="eyebrow">PIL PLATFORM</p><h1>Platformsoverblik</h1><p className="page-sub">Samlet indgang til brugere, e-mail og den tekniske drift.</p></div>
        <div className="head-actions"><Link className="text-link" href="/account">Konto og profil</Link><button type="button" onClick={() => void refresh()} disabled={refreshing} className="admin-ui-button">{refreshing ? "Opdaterer…" : "Opdatér status"}</button></div>
      </header>

      {error && <p role="alert" className="admin-ui-alert admin-ui-alert-error">{error}</p>}

      <section className="admin-ui-panel admin-ui-mb-14" aria-labelledby="platform-status-heading">
        <div className="panel-head"><div><h2 id="platform-status-heading" className="panel-title">Systemstatus</h2><p className="panel-hint">Status fra API'ets driftskontrol.</p></div>
          {snapshot && <span className="mini-tag">{attentionWorkers || failed || deadLetters ? "Kræver opmærksomhed" : "Ingen registrerede fejl"}</span>}
        </div>
        {snapshot ? <>
          <div className="admin-ui-grid admin-ui-grid-metrics">
            <Metric label="Fejlede job og mails" value={failed} warning={failed > 0} />
            <Metric label="Dead letters" value={deadLetters} warning={deadLetters > 0} />
            <Metric label="Workers uden sund status" value={attentionWorkers} warning={attentionWorkers > 0} />
            <Metric label="Ventende analysejob" value={snapshot.analysis.pending} warning={snapshot.analysis.pending > 0} />
          </div>
          <div className="admin-ui-grid admin-ui-grid-worker-list admin-ui-mt-22">
            {snapshot.workers.map((worker) => <div key={worker.service} className="admin-ui-row-between admin-ui-worker-row admin-ui-gap-10">
              <span className="admin-ui-text admin-ui-small">{workerLabel(worker.service)}</span>
              <strong className={worker.status === "healthy" ? "admin-ui-small admin-ui-status-ok" : worker.status === "unhealthy" ? "admin-ui-small admin-ui-status-error" : "admin-ui-small admin-ui-muted"}>{statusLabel(worker.status)}</strong>
            </div>)}
          </div>
          <p className="admin-ui-muted admin-ui-small admin-ui-mt-16">Senest opdateret {new Date(snapshot.generatedAt).toLocaleString("da-DK")}.</p>
        </> : <p className="task-desc">Driftsstatus er ikke tilgængelig lige nu. Brug navigationen til at åbne administrationen.</p>}
      </section>

      <section aria-labelledby="admin-areas-heading">
        <h2 id="admin-areas-heading" className="panel-title admin-ui-mb-12">Administrationsområder</h2>
        <div className="admin-ui-grid admin-ui-grid-cards">
          <Link href="/admin/platform-profile" className="admin-ui-card"><h3 className="admin-ui-card-title">Virksomhedsprofil</h3><p className="admin-ui-card-copy">Administrér platformens virksomheds- og kontaktoplysninger. Ingen oplysninger er forudfyldt.</p></Link>
          <Link href="/admin/users" className="admin-ui-card"><h3 className="admin-ui-card-title">Brugere</h3><p className="admin-ui-card-copy">Søg brugere, se globale roller og administrér kontostatus.</p></Link>
          <Link href="/admin/organizations" className="admin-ui-card"><h3 className="admin-ui-card-title">Organisationer</h3><p className="admin-ui-card-copy">Se organisationer og aggregeret medlems- og relationsstatus på tværs af PIL.</p></Link>
          <Link href="/admin/relationships" className="admin-ui-card"><h3 className="admin-ui-card-title">Undervisningsrelationer</h3><p className="admin-ui-card-copy">Fejlsøg invitationer og relationsstatus uden adgang til privat elevindhold.</p></Link>
          <Link href="/admin/mail" className="admin-ui-card"><h3 className="admin-ui-card-title">E-mail</h3><p className="admin-ui-card-copy">Konfigurér mailserver, test forbindelse og vedligehold skabeloner.</p></Link>
          <Link href="/admin/operations" className="admin-ui-card"><h3 className="admin-ui-card-title">Driftsstatus</h3><p className="admin-ui-card-copy">Undersøg jobkøer, invitationer, retries og workerstatus.</p></Link>
          <Link href="/admin/operations-settings" className="admin-ui-card"><h3 className="admin-ui-card-title">Driftsindstillinger</h3><p className="admin-ui-card-copy">Udfyld leverandører, regioner og genopretningsmål via formular uden forudfyldte værdier.</p></Link>
          <Link href="/admin/retention" className="admin-ui-card"><h3 className="admin-ui-card-title">Retention</h3><p className="admin-ui-card-copy">Se planlagte og gennemførte sletningsjob uden fillager-nøgler.</p></Link>
          <Link href="/admin/storage" className="admin-ui-card"><h3 className="admin-ui-card-title">Fillager og backup</h3><p className="admin-ui-card-copy">Se aggregeret lagerstatus, retention og restore-vejledning uden filnøgler.</p></Link>
          <Link href="/admin/audit" className="admin-ui-card"><h3 className="admin-ui-card-title">Auditlog</h3><p className="admin-ui-card-copy">Se seneste administrative hændelser og systemhandlinger.</p></Link>
        </div>
      </section>
      <p className="admin-ui-muted admin-ui-small admin-ui-mt-18">Overblikket viser aggregerede driftsdata. Det giver ikke adgang til private elevoptagelser, noter eller undervisningsindhold.</p>
    </div>
  );
}
