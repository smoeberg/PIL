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

const panel = { border: "1px solid #e2e8e1", borderRadius: 12, background: "#fff", padding: 18 };
const control = { border: "1px solid #dfe5dc", borderRadius: 7, padding: "10px 12px", font: "inherit", background: "#fff", color: "#17231e" };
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

  if (loading) return <main className="main-area"><p>Henter undervisningsrelationer…</p></main>;

  return (
    <main className="main-area" style={{ maxWidth: 1180 }}>
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Undervisningsrelationer</h1>
          <p className="page-sub">Read-only fejlsøgning af invitationer og relationsstatus på tværs af PIL.</p>
        </div>
        <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
      </header>

      {error && <p role="alert" style={{ padding: 12, borderRadius: 7, background: "#f8e9e4", color: "#8d3e2d" }}>{error}</p>}

      <section style={{ ...panel, marginBottom: 14 }}>
        <form onSubmit={(event) => event.preventDefault()} style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "end" }}>
          <label style={{ display: "grid", gap: 5, color: "#647268", fontSize: 12, fontWeight: 600, flex: "1 1 280px" }}>
            Søg relation
            <input style={control} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ID, navn eller organisation" />
          </label>
          <label style={{ display: "grid", gap: 5, color: "#647268", fontSize: 12, fontWeight: 600 }}>
            Status
            <select aria-label="Filtrér relationer efter status" style={control} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as "ALL" | RelationshipStatus)}>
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

      <section style={panel} aria-labelledby="relationships-heading">
        <div className="panel-head">
          <div><h2 className="panel-title" id="relationships-heading">Relationer</h2><p className="panel-hint">{total} relationer i alt · seneste 100 vises</p></div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
            <thead><tr style={{ color: "#718075", borderBottom: "1px solid #e5eae3" }}>
              <th style={{ padding: "10px 8px" }}>Relation</th>
              <th style={{ padding: "10px 8px" }}>Lærer</th>
              <th style={{ padding: "10px 8px" }}>Elev</th>
              <th style={{ padding: "10px 8px" }}>Status</th>
              <th style={{ padding: "10px 8px" }}>Organisation</th>
              <th style={{ padding: "10px 8px" }}>Invitation</th>
              <th style={{ padding: "10px 8px" }}>Oprettet</th>
            </tr></thead>
            <tbody>
              {visibleRelationships.map((relationship) => (
                <tr key={relationship.id} data-relationship-id={relationship.id} style={{ borderBottom: "1px solid #edf0eb" }}>
                  <td style={{ padding: "13px 8px", fontFamily: "monospace" }}>{relationship.id.slice(0, 8)}</td>
                  <td style={{ padding: "13px 8px" }}>{relationship.teacher?.displayName ?? relationship.teacherId}</td>
                  <td style={{ padding: "13px 8px" }}>{relationship.student?.displayName ?? relationship.studentId}</td>
                  <td style={{ padding: "13px 8px" }}>{statusLabels[relationship.status]}</td>
                  <td style={{ padding: "13px 8px" }}>{relationship.organizationId ?? "Ingen"}</td>
                  <td style={{ padding: "13px 8px" }}>{relationship.invitationEmailStatus} · {relationship.invitationEmailAttempts} forsøg</td>
                  <td style={{ padding: "13px 8px", whiteSpace: "nowrap" }}>{new Date(relationship.createdAt).toLocaleString("da-DK")}</td>
                </tr>
              ))}
              {visibleRelationships.length === 0 && <tr><td colSpan={7} style={{ padding: 24, textAlign: "center", color: "#718075" }}>Ingen relationer matcher søgningen og filteret.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      <p style={{ color: "#718075", fontSize: 12, marginTop: 14 }}>
        Oversigten viser kun relationsmetadata. Den viser ikke e-mailadresser, private noter, optagelser, feedback eller analysedata og giver ikke adgang til elevens private indhold.
      </p>
    </main>
  );
}
