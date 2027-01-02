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
  if (loading) return <div className="main-area"><p>Henter organisationer…</p></div>;

  return (
    <div className="main-area admin-ui-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Organisationsadministration</h1>
          <p className="page-sub">Globalt overblik over organisationer og deres aggregerede medlems- og relationsstatus.</p>
        </div>
        <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
      </header>

      {error && <p role="alert" className="admin-ui-alert admin-ui-alert-error">{error}</p>}

      <section className="admin-ui-panel admin-ui-panel-compact admin-ui-mb-14" aria-labelledby="create-organization-heading">
        <div className="panel-head">
          <div><h2 className="panel-title" id="create-organization-heading">Ny organisation</h2><p className="panel-hint">Opret en musikskole i det globale organisationsregister.</p></div>
        </div>
        <form aria-label="Opret organisation" onSubmit={createOrganization} className="admin-ui-row-end">
          <label className="admin-ui-label admin-ui-flex-2">
            Organisationsnavn
            <input className="admin-ui-field" required maxLength={200} value={createName} onChange={(event) => setCreateName(event.target.value)} placeholder="Fx Musikskolen Ny" />
          </label>
          <label className="admin-ui-label">
            Type
            <select className="admin-ui-field" value={createKind} onChange={(event) => setCreateKind(event.target.value)}>
              <option value="MUSIC_SCHOOL">Musikskole</option>
            </select>
          </label>
          <button type="submit" disabled={creating || !createName.trim()} className="admin-ui-button">{creating ? "Opretter…" : "Opret organisation"}</button>
        </form>
        {createError && <p role="alert" className="admin-ui-alert admin-ui-alert-error">{createError}</p>}
        {createNotice && <p role="status" className="admin-ui-notice">{createNotice}</p>}
      </section>

      <section className="admin-ui-panel admin-ui-panel-compact admin-ui-mb-14">
        <form onSubmit={submitSearch} className="admin-ui-row-end">
          <label className="admin-ui-label admin-ui-flex-2">
            Søg organisation
            <input className="admin-ui-field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Organisationsnavn" />
          </label>
          <button type="submit" className="admin-ui-button">Søg</button>
        </form>
      </section>

      <section className="admin-ui-panel admin-ui-panel-compact" aria-labelledby="organizations-heading">
        <div className="panel-head">
          <div><h2 className="panel-title" id="organizations-heading">Organisationer</h2><p className="panel-hint">{total} organisationer i alt · side {page} af {pageCount}</p></div>
        </div>
        <div className="admin-ui-table-wrap">
          <table className="admin-ui-table">
            <thead><tr className="admin-ui-table-head">
              <th className="admin-ui-table-cell">Organisation</th>
              <th className="admin-ui-table-cell">Medlemmer</th>
              <th className="admin-ui-table-cell">Undervisere / elever</th>
              <th className="admin-ui-table-cell">Aktive relationer</th>
              <th className="admin-ui-table-cell">Ventende invitationer</th>
            </tr></thead>
            <tbody>
              {organizations.map((organization) => (
                <tr key={organization.id} className="admin-ui-table-row">
                  <td className="admin-ui-table-cell-lg admin-ui-min-190">
                    <strong className="admin-ui-block admin-ui-heading">{organization.name}</strong>
                    <span className="admin-ui-muted">{organization.kind} · Oprettet {new Date(organization.createdAt).toLocaleDateString("da-DK")}</span>
                  </td>
                  <td className="admin-ui-table-cell-lg">{organization.counts.members}</td>
                  <td className="admin-ui-table-cell-lg">{organization.counts.teachers} / {organization.counts.students}</td>
                  <td className="admin-ui-table-cell-lg">{organization.counts.activeRelationships}</td>
                  <td className="admin-ui-table-cell-lg">{organization.counts.pendingInvitations}</td>
                </tr>
              ))}
              {organizations.length === 0 && <tr><td colSpan={5} className="admin-ui-empty">Ingen organisationer matcher søgningen.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="admin-ui-row-between admin-ui-mt-16 admin-ui-muted admin-ui-small">
          <span>Viser {organizations.length} af {total}</span>
          <div className="admin-ui-row admin-ui-gap-8">
            <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="admin-ui-field">Forrige</button>
            <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)} className="admin-ui-field">Næste</button>
          </div>
        </div>
      </section>
      <p className="admin-ui-muted admin-ui-small admin-ui-mt-14">
        Dette er et driftsmæssigt overblik. Det viser ikke elevoptagelser, private noter, feedbackindhold eller analysepayloads og giver ikke i sig selv adgang til organisationernes undervisningsdata.
      </p>
    </div>
  );
}
