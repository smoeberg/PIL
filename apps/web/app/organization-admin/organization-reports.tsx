"use client";

import { useState } from "react";
import { apiFetch } from "../../lib/auth";

type OrganizationReport = {
  generatedAt: string;
  organization: { id: string; name: string };
  period: { from: string | null; to: string | null };
  metrics: {
    members: number;
    teachers: number;
    students: number;
    activeRelationships: number;
    pendingInvitations: number;
    completedPracticeSessions: number;
    sharedFeedback: number;
  };
};

const metricLabels: [keyof OrganizationReport["metrics"], string][] = [
  ["members", "Aktive medlemmer"],
  ["teachers", "Undervisere"],
  ["students", "Elever"],
  ["activeRelationships", "Aktive relationer"],
  ["pendingInvitations", "Afventende invitationer"],
  ["completedPracticeSessions", "Gennemførte øvesessioner"],
  ["sharedFeedback", "Delt feedback"],
];

export default function OrganizationReports({ organizationId }: { organizationId: string }) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [report, setReport] = useState<OrganizationReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadReport() {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ organizationId });
      if (from) params.set("from", new Date(from).toISOString());
      if (to) params.set("to", new Date(to).toISOString());
      const result = await apiFetch<OrganizationReport>(`/organization-admin/reports?${params.toString()}`);
      setReport(result);
    } catch {
      setError("Rapporten kunne ikke hentes. Kontrollér perioden, og prøv igen.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="panel organization-report" aria-labelledby={`organization-report-${organizationId}`}>
      <div className="panel-head">
        <div>
          <h3 className="panel-title" id={`organization-report-${organizationId}`}>Organisationsrapport</h3>
          <p className="panel-hint">Aggregerede tal uden private elevoplysninger. Vælg en periode eller hent det aktuelle overblik.</p>
        </div>
      </div>
      <div className="organization-report-filters">
        <label>
          <span>Fra (valgfri)</span>
          <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
        </label>
        <label>
          <span>Til (valgfri)</span>
          <input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </label>
        <button type="button" disabled={loading} onClick={() => void loadReport()}>{loading ? "Henter…" : "Hent rapport"}</button>
      </div>
      {error && <p className="organization-report-error" role="alert">{error}</p>}
      {report ? (
        <div className="organization-report-metrics" aria-live="polite">
          {metricLabels.map(([key, label]) => (
            <div key={key}><span>{label}</span><strong>{report.metrics[key]}</strong></div>
          ))}
        </div>
      ) : !error && <p className="organization-report-empty">Rapporten er ikke hentet endnu.</p>}
      <p className="organization-report-note">Rapporten viser ikke optagelser, private noter, refleksioner eller feedbacktekster.</p>
    </section>
  );
}
