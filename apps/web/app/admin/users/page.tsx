"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, destinationForMe, type Me } from "../../../lib/auth";

type ManagedUser = {
  id: string;
  displayName: string | null;
  email: string | null;
  role: "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN" | "PIL_ADMIN";
  status: string;
  memberships: { id: string; role: "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN"; active: boolean; organization: { id: string; name: string; kind: string } | null }[];
};
type UserResult = { users: ManagedUser[]; total: number; page: number; pageSize: number };

const roleLabels: Record<ManagedUser["role"], string> = {
  TEACHER: "Underviser",
  STUDENT: "Elev",
  ORGANIZATION_ADMIN: "Organisationsadmin",
  PIL_ADMIN: "PIL-administrator",
};

export default function AdminUsersPage() {
  const router = useRouter();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setError("");
    const params = new URLSearchParams({ page: String(page), status });
    if (search) params.set("q", search);
    if (role !== "ALL") params.set("role", role);
    const result = await apiFetch<UserResult>(`/admin/users?${params.toString()}`);
    setUsers(result.users);
    setTotal(result.total);
  }, [page, role, search, status]);

  useEffect(() => {
    let cancelled = false;
    apiFetch<Me>("/me").then((me) => {
      if (cancelled) return;
      if (me.user.role !== "PIL_ADMIN") { router.replace(destinationForMe(me)); return; }
      void load().catch(() => { if (!cancelled) setError("Brugerlisten kunne ikke hentes."); })
        .finally(() => { if (!cancelled) setLoading(false); });
    }).catch(() => { if (!cancelled) router.replace("/login"); });
    return () => { cancelled = true; };
  }, [router, load]);

  async function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(query.trim());
  }

  async function changeStatus(user: ManagedUser) {
    const nextStatus = user.status === "ACTIVE" ? "DISABLED" : "ACTIVE";
    const action = nextStatus === "DISABLED" ? "deaktivere" : "genaktivere";
    if (!window.confirm(`Vil du ${action} kontoen for ${user.displayName || user.email || "denne bruger"}?`)) return;
    setSavingId(user.id);
    setError("");
    setNotice("");
    try {
      await apiFetch(`/admin/users/${user.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice(nextStatus === "DISABLED" ? "Brugerkontoen er deaktiveret." : "Brugerkontoen er genaktiveret.");
      await load();
    } catch {
      setError("Ændringen kunne ikke gennemføres. Kontrollér administratorrettighederne og prøv igen.");
    } finally {
      setSavingId("");
    }
  }

  async function changeRole(user: ManagedUser, nextRole: ManagedUser["role"]) {
    if (nextRole === user.role) return;
    setSavingId(user.id);
    setError("");
    setNotice("");
    try {
      await apiFetch(`/admin/users/${user.id}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role: nextRole }),
      });
      setNotice(`Den globale rolle for ${user.displayName || user.email || "brugeren"} er ændret til ${roleLabels[nextRole]}.`);
      await load();
    } catch {
      setUsers((current) => current.map((item) => item.id === user.id ? { ...item, role: user.role } : item));
      setError("Rolleændringen kunne ikke gennemføres. Kontrollér rettighederne og relationerne, og prøv igen.");
    } finally {
      setSavingId("");
    }
  }

  const pageCount = Math.max(1, Math.ceil(total / 50));
  if (loading) return <div className="main-area"><p>Henter brugere…</p></div>;

  return (
    <div className="main-area admin-ui-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Brugeradministration</h1>
          <p className="page-sub">Søg efter brugere, adskil globale roller fra organisationsmedlemskaber, og administrér kontostatus.</p>
        </div>
        <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
      </header>

      {error && <p role="alert" className="admin-ui-alert admin-ui-alert-error">{error}</p>}
      {notice && <p role="status" className="admin-ui-alert admin-ui-alert-success">{notice}</p>}

      <section className="admin-ui-panel admin-ui-panel-compact admin-ui-mb-14">
        <form onSubmit={submitSearch} className="admin-ui-grid admin-ui-grid-user-filters">
          <label className="admin-ui-label">
            Søg navn eller e-mail
            <input className="admin-ui-field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Navn eller e-mailadresse" />
          </label>
          <label className="admin-ui-label">
            Rolle
            <select className="admin-ui-field" value={role} onChange={(event) => { setRole(event.target.value); setPage(1); }}>
              <option value="ALL">Alle roller</option>
              <option value="STUDENT">Elev</option>
              <option value="TEACHER">Underviser</option>
              <option value="ORGANIZATION_ADMIN">Organisationsadmin</option>
              <option value="PIL_ADMIN">PIL-administrator</option>
            </select>
          </label>
          <label className="admin-ui-label">
            Kontostatus
            <select className="admin-ui-field" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="ALL">Alle</option>
              <option value="ACTIVE">Aktive</option>
              <option value="DISABLED">Deaktiverede</option>
            </select>
          </label>
          <button type="submit" className="admin-ui-button">Søg</button>
        </form>
      </section>

      <section className="admin-ui-panel admin-ui-panel-compact">
        <div className="admin-ui-row-between admin-ui-mb-14">
          <h2 className="admin-ui-section-title admin-ui-m-0">Brugere <span className="admin-ui-muted admin-ui-weight-500">({total})</span></h2>
          <button type="button" onClick={() => void load()} className="admin-ui-button admin-ui-button-secondary">Opdatér</button>
        </div>
        <div className="admin-ui-table-wrap">
          <table className="admin-ui-table">
            <thead><tr className="admin-ui-table-head">
              <th className="admin-ui-table-cell">Bruger</th><th className="admin-ui-table-cell">Global rolle</th><th className="admin-ui-table-cell">Organisationsmedlemskaber</th><th className="admin-ui-table-cell">Status</th><th className="admin-ui-table-cell admin-ui-right">Handling</th>
            </tr></thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} className="admin-ui-table-row">
                  <td className="admin-ui-table-cell-lg admin-ui-min-220">
                    <strong className="admin-ui-block admin-ui-heading">{user.displayName || "Uden navn"}</strong>
                    <span className="admin-ui-muted">{user.email || "Ingen e-mail"}</span>
                  </td>
                  <td className="admin-ui-table-cell-lg admin-ui-text admin-ui-nowrap">
                    <select
                      aria-label={`Skift global rolle for ${user.displayName || user.email || "bruger"}`}
                      className="admin-ui-field"
                      value={user.role}
                      disabled={savingId === user.id}
                      onChange={(event) => {
                        const nextRole = event.target.value as ManagedUser["role"];
                        if (nextRole === user.role) return;
                        if (!window.confirm(`Vil du ændre den globale rolle for ${user.displayName || user.email || "denne bruger"} fra ${roleLabels[user.role]} til ${roleLabels[nextRole]}? Organisationsmedlemskaber ændres ikke.`)) {
                          event.currentTarget.value = user.role;
                          return;
                        }
                        void changeRole(user, nextRole);
                      }}
                    >
                      {(Object.keys(roleLabels) as ManagedUser["role"][]).map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
                    </select>
                  </td>
                  <td className="admin-ui-table-cell-lg admin-ui-min-250">
                    {user.memberships.length === 0 ? <span className="admin-ui-muted">Ingen medlemskaber</span> : (
                      <div className="admin-ui-stack admin-ui-gap-6">
                        {user.memberships.map((membership) => (
                          <div key={membership.id} className="admin-ui-row admin-ui-gap-6">
                            <strong className="admin-ui-text admin-ui-weight-600">{membership.organization?.name ?? "Ukendt organisation"}</strong>
                            <span className="admin-ui-muted">· {roleLabels[membership.role as ManagedUser["role"]] ?? membership.role}</span>
                            <span className={membership.active ? "admin-ui-tiny admin-ui-status-ok admin-ui-weight-600" : "admin-ui-tiny admin-ui-status-error admin-ui-weight-600"}>
                              {membership.active ? "Aktivt" : "Inaktivt"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="admin-ui-table-cell-lg">
                    <span className={user.status === "ACTIVE" ? "admin-ui-status-ok admin-ui-weight-600" : "admin-ui-status-error admin-ui-weight-600"}>
                      {user.status === "ACTIVE" ? "Aktiv" : "Deaktiveret"}
                    </span>
                  </td>
                  <td className="admin-ui-table-cell-lg admin-ui-right">
                    <button type="button" disabled={savingId === user.id} onClick={() => void changeStatus(user)} className={user.status === "ACTIVE" ? "admin-ui-button admin-ui-button-danger" : "admin-ui-button admin-ui-button-secondary"}>{savingId === user.id ? "Gemmer…" : user.status === "ACTIVE" ? "Deaktivér" : "Genaktivér"}</button>
                  </td>
                </tr>
              ))}
              {users.length === 0 && <tr><td colSpan={5} className="admin-ui-empty">Ingen brugere matcher søgningen.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="admin-ui-row-between admin-ui-mt-16 admin-ui-muted admin-ui-small">
          <span>Side {page} af {pageCount}</span>
          <div className="admin-ui-row admin-ui-gap-8">
            <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} className="admin-ui-field">Forrige</button>
            <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)} className="admin-ui-field">Næste</button>
          </div>
        </div>
      </section>
      <p className="admin-ui-muted admin-ui-small admin-ui-mt-14">
        Global rolle styrer kontoens portaladgang og kan ændres separat med bekræftelse. Organisationsmedlemskaber ændres ikke. Deaktivering blokerer login; den sidste aktive PIL-administrator kan ikke deaktiveres eller nedgraderes, og aktive undervisningsrelationer blokerer rolleændring.
      </p>
    </div>
  );
}
