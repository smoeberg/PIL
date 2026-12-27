"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, destinationForMe, type Me } from "../../../lib/auth";

type ManagedOrganization = {
  id: string;
  name: string;
  kind: string;
  createdAt: string;
  counts: {
    members: number;
    teachers: number;
    students: number;
    activeRelationships: number;
    pendingInvitations: number;
  };
};
type OrganizationResult = {
  organizations: ManagedOrganization[];
  total: number;
  page: number;
  pageSize: number;
};

const panel = { border: "1px solid #e2e8e1", borderRadius: 12, background: "#fff", padding: 18 };
const control = { border: "1px solid #dfe5dc", borderRadius: 7, padding: "10px 12px", font: "inherit", background: "#fff", color: "#17231e" };

export default function AdminOrganizationsPage() {
  const router = useRouter();
  const [organizations, setOrganizations] = useState<ManagedOrganization[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [createName, setCreateName] = useState("");
  const [createKind, setCreateKind] = useState("MUSIC_SCHOOL");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createNotice, setCreateNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    const params = new URLSearchParams({ page: String(page) });
    if (search) params.set("q", search);
    const result = await apiFetch<OrganizationResult>(`/admin/organizations?${params.toString()}`);
    setOrganizations(result.organizations);
    setTotal(result.total);
  }, [page, search]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Me>("/me").then((me) => {
      if (cancelled) return;
      if (me.user.role !== "PIL_ADMIN") { router.replace(destinationForMe(me)); return; }
      void load().catch(() => { if (!cancelled) setError("Organisationslisten kunne ikke hentes."); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }).catch(() => { if (!cancelled) router.replace("/login"); });
    return () => { cancelled = true; };
  }, [router, load]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(query.trim());
  }

  async function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const name = createName.trim();
    if (!name) {
      setCreateError("Organisationsnavnet må ikke være tomt.");
      return;
    }
    setCreating(true);
    setCreateError("");
    setCreateNotice("");
    try {
      const result = await apiFetch<{ organization: { id: string; name: string; kind: string; createdAt: string } }>("/admin/organizations", {
        method: "POST",
        body: JSON.stringify({ name, kind: createKind }),
      });
      setCreateNotice(`Organisationen ${result.organization.name} er oprettet.`);
      setCreateName("");
      try {
        await load();
      } catch {
        setCreateError("Organisationen er oprettet, men listen kunne ikke opdateres. Genindlæs siden.");
      }
    } catch {
      setCreateError("Organisationen kunne ikke oprettes. Kontrollér navnet, og prøv igen.");
    } finally {
      setCreating(false);
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / 50));
  if (loading) return <main className="main-area"><p>Henter organisationer…</p></main>;

  return (
    <main className="main-area" style={{ maxWidth: 1120 }}>
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Organisationsadministration</h1>
          <p className="page-sub">Globalt overblik over organisationer og deres aggregerede medlems- og relationsstatus.</p>
        </div>
        <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
      </header>

      {error && <p role="alert" style={{ padding: 12, borderRadius: 7, background: "#f8e9e4", color: "#8d3e2d" }}>{error}</p>}

      <section style={{ ...panel, marginBottom: 14 }} aria-labelledby="create-organization-heading">
        <div className="panel-head">
          <div><h2 className="panel-title" id="create-organization-heading">Ny organisation</h2><p className="panel-hint">Opret en musikskole i det globale organisationsregister.</p></div>
        </div>
        <form aria-label="Opret organisation" onSubmit={createOrganization} style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "end" }}>
          <label style={{ display: "grid", gap: 5, color: "#647268", fontSize: 12, fontWeight: 600, flex: "1 1 260px" }}>
            Organisationsnavn
            <input style={control} required maxLength={200} value={createName} onChange={(event) => setCreateName(event.target.value)} placeholder="Fx Musikskolen Ny" />
          </label>
          <label style={{ display: "grid", gap: 5, color: "#647268", fontSize: 12, fontWeight: 600 }}>
            Type
            <select style={control} value={createKind} onChange={(event) => setCreateKind(event.target.value)}>
              <option value="MUSIC_SCHOOL">Musikskole</option>
            </select>
          </label>
          <button type="submit" disabled={creating || !createName.trim()} style={{ border: 0, borderRadius: 7, padding: "10px 15px", background: "#315f4c", color: "#fff", fontWeight: 650, cursor: creating || !createName.trim() ? "not-allowed" : "pointer" }}>{creating ? "Opretter…" : "Opret organisation"}</button>
        </form>
        {createError && <p role="alert" style={{ padding: 12, borderRadius: 7, background: "#f8e9e4", color: "#8d3e2d" }}>{createError}</p>}
        {createNotice && <p role="status" style={{ color: "#315f4c" }}>{createNotice}</p>}
      </section>

      <section style={{ ...panel, marginBottom: 14 }}>
        <form onSubmit={submitSearch} style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "end" }}>
          <label style={{ display: "grid", gap: 5, color: "#647268", fontSize: 12, fontWeight: 600, flex: "1 1 260px" }}>
            Søg organisation
            <input style={control} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Organisationsnavn" />
          </label>
          <button type="submit" style={{ border: 0, borderRadius: 7, padding: "10px 15px", background: "#315f4c", color: "#fff", fontWeight: 650, cursor: "pointer" }}>Søg</button>
        </form>
      </section>

      <section style={panel} aria-labelledby="organizations-heading">
        <div className="panel-head">
          <div><h2 className="panel-title" id="organizations-heading">Organisationer</h2><p className="panel-hint">{total} organisationer i alt · side {page} af {pageCount}</p></div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
            <thead><tr style={{ color: "#718075", borderBottom: "1px solid #e5eae3" }}>
              <th style={{ padding: "10px 8px" }}>Organisation</th>
              <th style={{ padding: "10px 8px" }}>Medlemmer</th>
              <th style={{ padding: "10px 8px" }}>Undervisere / elever</th>
              <th style={{ padding: "10px 8px" }}>Aktive relationer</th>
              <th style={{ padding: "10px 8px" }}>Ventende invitationer</th>
            </tr></thead>
            <tbody>
              {organizations.map((organization) => (
                <tr key={organization.id} style={{ borderBottom: "1px solid #edf0eb" }}>
                  <td style={{ padding: "13px 8px", minWidth: 190 }}>
                    <strong style={{ display: "block", color: "#20382c" }}>{organization.name}</strong>
                    <span style={{ color: "#718075" }}>{organization.kind} · Oprettet {new Date(organization.createdAt).toLocaleDateString("da-DK")}</span>
                  </td>
                  <td style={{ padding: "13px 8px" }}>{organization.counts.members}</td>
                  <td style={{ padding: "13px 8px" }}>{organization.counts.teachers} / {organization.counts.students}</td>
                  <td style={{ padding: "13px 8px" }}>{organization.counts.activeRelationships}</td>
                  <td style={{ padding: "13px 8px" }}>{organization.counts.pendingInvitations}</td>
                </tr>
              ))}
              {organizations.length === 0 && <tr><td colSpan={5} style={{ padding: 24, textAlign: "center", color: "#718075" }}>Ingen organisationer matcher søgningen.</td></tr>}
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, color: "#718075", fontSize: 12 }}>
          <span>Viser {organizations.length} af {total}</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} style={{ ...control, cursor: page <= 1 ? "not-allowed" : "pointer" }}>Forrige</button>
            <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)} style={{ ...control, cursor: page >= pageCount ? "not-allowed" : "pointer" }}>Næste</button>
          </div>
        </div>
      </section>
      <p style={{ color: "#718075", fontSize: 12, marginTop: 14 }}>
        Dette er et driftsmæssigt overblik. Det viser ikke elevoptagelser, private noter, feedbackindhold eller analysepayloads og giver ikke i sig selv adgang til organisationernes undervisningsdata.
      </p>
    </main>
  );
}
