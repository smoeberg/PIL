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

const panel = { border: "1px solid #e2e8e1", borderRadius: 12, background: "#fff", padding: 18 };
const control = { border: "1px solid #dfe5dc", borderRadius: 7, padding: "10px 12px", font: "inherit", background: "#fff", color: "#17231e" };
const primaryButton = { border: 0, borderRadius: 7, padding: "9px 13px", background: "#315f4c", color: "#fff", fontWeight: 650, cursor: "pointer" as const };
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
    <div className="main-area" style={{ maxWidth: 1120 }}>
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Brugeradministration</h1>
          <p className="page-sub">Søg efter brugere, adskil globale roller fra organisationsmedlemskaber, og administrér kontostatus.</p>
        </div>
        <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
      </header>

      {error && <p role="alert" style={{ padding: 12, borderRadius: 7, background: "#f8e9e4", color: "#8d3e2d" }}>{error}</p>}
      {notice && <p role="status" style={{ padding: 12, borderRadius: 7, background: "#e7f0e7", color: "#315f4c" }}>{notice}</p>}

      <section style={{ ...panel, marginBottom: 14 }}>
        <form onSubmit={submitSearch} style={{ display: "grid", gridTemplateColumns: "minmax(220px, 1fr) repeat(2, minmax(150px, 190px)) auto", gap: 10, alignItems: "end" }}>
          <label style={{ display: "grid", gap: 5, color: "#647268", fontSize: 12, fontWeight: 600 }}>
            Søg navn eller e-mail
            <input style={control} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Navn eller e-mailadresse" />
          </label>
          <label style={{ display: "grid", gap: 5, color: "#647268", fontSize: 12, fontWeight: 600 }}>
            Rolle
            <select style={control} value={role} onChange={(event) => { setRole(event.target.value); setPage(1); }}>
              <option value="ALL">Alle roller</option>
              <option value="STUDENT">Elev</option>
              <option value="TEACHER">Underviser</option>
              <option value="ORGANIZATION_ADMIN">Organisationsadmin</option>
              <option value="PIL_ADMIN">PIL-administrator</option>
            </select>
          </label>
          <label style={{ display: "grid", gap: 5, color: "#647268", fontSize: 12, fontWeight: 600 }}>
            Kontostatus
            <select style={control} value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="ALL">Alle</option>
              <option value="ACTIVE">Aktive</option>
              <option value="DISABLED">Deaktiverede</option>
            </select>
          </label>
          <button type="submit" style={primaryButton}>Søg</button>
        </form>
      </section>

      <section style={panel}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 17, color: "#20382c" }}>Brugere <span style={{ color: "#718075", fontWeight: 500 }}>({total})</span></h2>
          <button type="button" onClick={() => void load()} style={{ ...primaryButton, background: "#e8eee8", color: "#315f4c" }}>Opdatér</button>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, textAlign: "left" }}>
            <thead><tr style={{ color: "#718075", borderBottom: "1px solid #e5eae3" }}>
              <th style={{ padding: "10px 8px" }}>Bruger</th><th style={{ padding: "10px 8px" }}>Global rolle</th><th style={{ padding: "10px 8px" }}>Organisationsmedlemskaber</th><th style={{ padding: "10px 8px" }}>Status</th><th style={{ padding: "10px 8px", textAlign: "right" }}>Handling</th>
            </tr></thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id} style={{ borderBottom: "1px solid #edf0eb" }}>
                  <td style={{ padding: "13px 8px", minWidth: 220 }}>
                    <strong style={{ display: "block", color: "#20382c" }}>{user.displayName || "Uden navn"}</strong>
                    <span style={{ color: "#718075" }}>{user.email || "Ingen e-mail"}</span>
                  </td>
                  <td style={{ padding: "13px 8px", color: "#34463b", whiteSpace: "nowrap" }}>
                    <select
                      aria-label={`Skift global rolle for ${user.displayName || user.email || "bruger"}`}
                      style={control}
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
                  <td style={{ padding: "13px 8px", minWidth: 250 }}>
                    {user.memberships.length === 0 ? <span style={{ color: "#89948b" }}>Ingen medlemskaber</span> : (
                      <div style={{ display: "grid", gap: 6 }}>
                        {user.memberships.map((membership) => (
                          <div key={membership.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                            <strong style={{ color: "#34463b", fontWeight: 600 }}>{membership.organization?.name ?? "Ukendt organisation"}</strong>
                            <span style={{ color: "#718075" }}>· {roleLabels[membership.role as ManagedUser["role"]] ?? membership.role}</span>
                            <span style={{ color: membership.active ? "#315f4c" : "#9b452e", fontSize: 11, fontWeight: 650 }}>
                              {membership.active ? "Aktivt" : "Inaktivt"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: "13px 8px" }}>
                    <span style={{ color: user.status === "ACTIVE" ? "#315f4c" : "#9b452e", fontWeight: 650 }}>
                      {user.status === "ACTIVE" ? "Aktiv" : "Deaktiveret"}
                    </span>
                  </td>
                  <td style={{ padding: "13px 8px", textAlign: "right" }}>
                    <button type="button" disabled={savingId === user.id} onClick={() => void changeStatus(user)} style={{
                      ...primaryButton, background: user.status === "ACTIVE" ? "#f5e9e5" : "#e8eee8",
                      color: user.status === "ACTIVE" ? "#8d3e2d" : "#315f4c",
                      opacity: savingId === user.id ? 0.6 : 1,
                    }}>{savingId === user.id ? "Gemmer…" : user.status === "ACTIVE" ? "Deaktivér" : "Genaktivér"}</button>
                  </td>
                </tr>
              ))}
              {users.length === 0 && <tr><td colSpan={5} style={{ padding: 24, textAlign: "center", color: "#718075" }}>Ingen brugere matcher søgningen.</td></tr>}
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, color: "#718075", fontSize: 12 }}>
          <span>Side {page} af {pageCount}</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)} style={{ ...control, cursor: page <= 1 ? "not-allowed" : "pointer" }}>Forrige</button>
            <button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => value + 1)} style={{ ...control, cursor: page >= pageCount ? "not-allowed" : "pointer" }}>Næste</button>
          </div>
        </div>
      </section>
      <p style={{ color: "#718075", fontSize: 12, marginTop: 14 }}>
        Global rolle styrer kontoens portaladgang og kan ændres separat med bekræftelse. Organisationsmedlemskaber ændres ikke. Deaktivering blokerer login; den sidste aktive PIL-administrator kan ikke deaktiveres eller nedgraderes, og aktive undervisningsrelationer blokerer rolleændring.
      </p>
    </div>
  );
}
