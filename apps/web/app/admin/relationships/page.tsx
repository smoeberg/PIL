"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, destinationForMe, type Me } from "../../../lib/auth";

type RelationshipStatus = "PENDING" | "ACTIVE" | "ENDED" | "REVOKED" | "DECLINED";
type Relationship = {
  id: string;
  teacherId: string;
  studentId: string;
  organizationId: string | null;
  status: RelationshipStatus;
  startsAt: string | null;
  endsAt: string | null;
  invitationEmailStatus: string;
  invitationEmailAttempts: number;
  invitationEmailSentAt: string | null;
  createdAt: string;
  teacher: { id: string; displayName: string | null } | null;
  student: { id: string; displayName: string | null } | null;
};
type RelationshipResult = { total: number; relationships: Relationship[] };

const statusLabels: Record<RelationshipStatus, string> = {
  PENDING: "Afventer",
  ACTIVE: "Aktiv",
  ENDED: "Afsluttet",
  REVOKED: "Tilbagekaldt",
  DECLINED: "Afvist",
};

export default function AdminRelationshipsPage() {
  const router = useRouter();
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState<"ALL" | RelationshipStatus>("ALL");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = statusFilter === "ALL" ? "" : `?status=${statusFilter}`;
      const result = await apiFetch<RelationshipResult>(`/admin/relationships${params}`);
      setRelationships(result.relationships);
      setTotal(result.total);
    } catch {
      setError("Relationerne kunne ikke hentes. Prøv igen.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Me>("/me").then((me) => {
      if (cancelled) return;
      if (me.user.role !== "PIL_ADMIN") {
        router.replace(destinationForMe(me));
        return;
      }
      void load();
    }).catch(() => { if (!cancelled) router.replace("/login"); });
    return () => { cancelled = true; };
  }, [router, load]);

  const visibleRelationships = useMemo(() => {
    const search = query.trim().toLocaleLowerCase("da-DK");
    if (!search) return relationships;
    return relationships.filter((relationship) => [
      relationship.id,
      relationship.teacherId,
      relationship.studentId,
      relationship.organizationId,
      relationship.teacher?.displayName,
      relationship.student?.displayName,
    ].filter(Boolean).join(" ").toLocaleLowerCase("da-DK").includes(search));
  }, [query, relationships]);

  if (loading) return <div className="main-area"><p>Henter undervisningsrelationer…</p></div>;

  return (
    <div className="main-area admin-ui-page-wide">
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Undervisningsrelationer</h1>
          <p className="page-sub">Read-only fejlsøgning af invitationer og relationsstatus på tværs af PIL.</p>
        </div>
        <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
      </header>

      {error && <p role="alert" className="admin-ui-alert admin-ui-alert-error">{error}</p>}

      <section className="admin-ui-panel admin-ui-panel-compact admin-ui-mb-14">
        <form onSubmit={(event) => event.preventDefault()} className="admin-ui-row-end">
          <label className="admin-ui-label admin-ui-flex-2">
            Søg relation
            <input className="admin-ui-field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ID, navn eller organisation" />
          </label>
          <label className="admin-ui-label">
            Status
            <select aria-label="Filtrér relationer efter status" className="admin-ui-field" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as "ALL" | RelationshipStatus)}>
              <option value="ALL">Alle</option>
              <option value="PENDING">Afventer</option>
              <option value="ACTIVE">Aktiv</option>
              <option value="ENDED">Afsluttet</option>
              <option value="REVOKED">Tilbagekaldt</option>
              <option value="DECLINED">Afvist</option>
            </select>
          </label>
        </form>
      </section>

      <section className="admin-ui-panel admin-ui-panel-compact" aria-labelledby="relationships-heading">
        <div className="panel-head">
          <div><h2 className="panel-title" id="relationships-heading">Relationer</h2><p className="panel-hint">{total} relationer i alt · seneste 100 vises</p></div>
        </div>
        <div className="admin-ui-table-wrap">
          <table className="admin-ui-table">
            <thead><tr className="admin-ui-table-head">
              <th className="admin-ui-table-cell">Relation</th>
              <th className="admin-ui-table-cell">Lærer</th>
              <th className="admin-ui-table-cell">Elev</th>
              <th className="admin-ui-table-cell">Status</th>
              <th className="admin-ui-table-cell">Organisation</th>
              <th className="admin-ui-table-cell">Invitation</th>
              <th className="admin-ui-table-cell">Oprettet</th>
            </tr></thead>
            <tbody>
              {visibleRelationships.map((relationship) => (
                <tr key={relationship.id} data-relationship-id={relationship.id} className="admin-ui-table-row">
                  <td className="admin-ui-table-cell-lg admin-ui-mono">{relationship.id.slice(0, 8)}</td>
                  <td className="admin-ui-table-cell-lg">{relationship.teacher?.displayName ?? relationship.teacherId}</td>
                  <td className="admin-ui-table-cell-lg">{relationship.student?.displayName ?? relationship.studentId}</td>
                  <td className="admin-ui-table-cell-lg">{statusLabels[relationship.status]}</td>
                  <td className="admin-ui-table-cell-lg">{relationship.organizationId ?? "Ingen"}</td>
                  <td className="admin-ui-table-cell-lg">{relationship.invitationEmailStatus} · {relationship.invitationEmailAttempts} forsøg</td>
                  <td className="admin-ui-table-cell-lg admin-ui-nowrap">{new Date(relationship.createdAt).toLocaleString("da-DK")}</td>
                </tr>
              ))}
              {visibleRelationships.length === 0 && <tr><td colSpan={7} className="admin-ui-empty">Ingen relationer matcher søgningen og filteret.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <p className="admin-ui-muted admin-ui-small admin-ui-mt-14">
        Oversigten viser kun relationsmetadata. Den viser ikke e-mailadresser, private noter, optagelser, feedback eller analysedata og giver ikke adgang til elevens private indhold.
      </p>
    </div>
  );
}
