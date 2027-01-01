"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, destinationForMe, type Me } from "../../../lib/auth";

type AuditEvent = {
  id: string;
  action: string;
  resource: string;
  resourceId: string | null;
  occurredAt: string;
  actor: { displayName: string | null; email: string | null } | null;
};
type AuditResult = { generatedAt: string; events: AuditEvent[] };

const panel = { border: "1px solid #e2e8e1", borderRadius: 12, background: "#fff", padding: 18 };
const actionLabels: Record<string, string> = {
  "admin.user.disabled": "Brugerkonto deaktiveret",
  "admin.user.enabled": "Brugerkonto genaktiveret",
  "child_picture_login.activated": "Billedlogin slået til af en voksen",
  "child_picture_login.configured": "Elev valgte egne billeder",
  "child_picture_login.disabled": "Billedlogin fjernet",
  "admin.mail.config.updated": "Mailserverindstillinger opdateret",
  "admin.mail.server.verified": "Mailserver verificeret",
  "admin.mail.test.sent": "Testmail sendt",
  "admin.mail.template.updated": "Mailskabelon opdateret",
  "admin.mail.template.test.sent": "Skabelontestmail sendt",
  "platform_profile.updated": "Virksomhedsprofil opdateret",
  "organization.created": "Organisation oprettet",
  "organization.member_role_changed": "Organisationsrolle ændret",
  "relationship.invited": "Undervisningsrelation inviteret",
  "relationship.accepted": "Undervisningsrelation accepteret",
  "relationship.declined": "Undervisningsinvitation afvist",
  "relationship.revoked": "Undervisningsrelation tilbagekaldt",
  "relationship.ended": "Undervisningsrelation afsluttet",
  "teacher_lesson_record.created": "Undervisning registreret",
  "teacher_lesson_record.retention_purged": "Journalpost slettet efter retention",
};

export default function AdminAuditPage() {
  const router = useRouter();
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [generatedAt, setGeneratedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [actionFilter, setActionFilter] = useState("ALL");

  const load = useCallback(async () => {
    setError("");
    try {
      const result = await apiFetch<AuditResult>("/admin/audit?limit=100");
      setEvents(result.events);
      setGeneratedAt(result.generatedAt);
    } catch {
      setError("Auditloggen kunne ikke hentes. Kontrollér administratoradgangen og API-forbindelsen.");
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

  const actionOptions = useMemo(
    () => Array.from(new Set(events.map((event) => event.action))).sort((a, b) => a.localeCompare(b, "da-DK")),
    [events],
  );
  const filteredEvents = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("da-DK");
    return events.filter((event) => {
      if (actionFilter !== "ALL" && event.action !== actionFilter) return false;
      if (!normalizedQuery) return true;
      const searchable = [
        event.action,
        actionLabels[event.action] ?? event.action,
        event.actor?.displayName || event.actor?.email || "System",
        event.actor?.email,
        event.resource,
        event.resourceId,
      ].filter((value): value is string => Boolean(value));
      return searchable.some((value) => value.toLocaleLowerCase("da-DK").includes(normalizedQuery));
    });
  }, [events, query, actionFilter]);

  if (loading) return <main className="main-area"><p>Henter platformens auditlog…</p></main>;

  return (
    <main className="main-area" style={{ maxWidth: 1120 }}>
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL PLATFORM</p>
          <h1>Platformens auditlog</h1>
          <p className="page-sub">Seneste administrative og brugerrelaterede hændelser på tværs af PIL.</p>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <a className="text-link" href="/admin">Tilbage til PIL-admin</a>
          <button type="button" onClick={() => void refresh()} disabled={refreshing} style={{
            border: 0, borderRadius: 7, padding: "10px 15px", background: "#315f4c",
            color: "#fff", fontWeight: 600, cursor: "pointer",
          }}>{refreshing ? "Opdaterer…" : "Opdatér log"}</button>
        </div>
      </header>

      {error && <p role="alert" style={{ padding: 12, borderRadius: 7, background: "#f8e9e4", color: "#8d3e2d" }}>{error}</p>}
      <section style={panel} aria-labelledby="audit-events-heading">
        <div className="panel-head">
          <div>
            <h2 id="audit-events-heading" className="panel-title">Hændelser</h2>
            <p className="panel-hint">Viser op til 100 seneste hændelser. Følsomme audit-metadata og privat indhold vises ikke.</p>
          </div>
          <span className="mini-tag">{filteredEvents.length} af {events.length} hændelser</span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "end", marginBottom: 16 }}>
          <label style={{ display: "grid", gap: 6, flex: "2 1 240px" }}>
            <span className="stat-label">Søg i auditloggen</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Aktør, hændelse eller ressource"
              style={{ width: "100%", padding: 10, border: "1px solid #dfe5dc", borderRadius: 7, font: "inherit" }}
            />
          </label>
          <label style={{ display: "grid", gap: 6, flex: "1 1 200px" }}>
            <span className="stat-label">Filtrér efter hændelse</span>
            <select value={actionFilter} onChange={(event) => setActionFilter(event.target.value)} style={{ width: "100%", padding: 10, border: "1px solid #dfe5dc", borderRadius: 7, font: "inherit" }}>
              <option value="ALL">Alle hændelser</option>
              {actionOptions.map((action) => <option key={action} value={action}>{actionLabels[action] ?? action}</option>)}
            </select>
          </label>
        </div>
        {generatedAt && <p className="panel-hint">Opdateret {new Date(generatedAt).toLocaleString("da-DK")}.</p>}
        {events.length === 0 && !error ? <p className="task-desc">Der er endnu ingen registrerede audit-hændelser.</p> : filteredEvents.length === 0 && events.length > 0 ? <p className="task-desc">Ingen hændelser matcher søgningen og filtrene.</p> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 13 }}>
              <thead><tr style={{ color: "#718075", borderBottom: "1px solid #e5eae3" }}>
                <th scope="col" style={{ padding: "10px 8px" }}>Tidspunkt</th>
                <th scope="col" style={{ padding: "10px 8px" }}>Hændelse</th>
                <th scope="col" style={{ padding: "10px 8px" }}>Aktør</th>
                <th scope="col" style={{ padding: "10px 8px" }}>Ressource</th>
              </tr></thead>
              <tbody>
                {filteredEvents.map((event) => (
                  <tr key={event.id} style={{ borderBottom: "1px solid #edf0eb" }}>
                    <td style={{ padding: "12px 8px", whiteSpace: "nowrap", color: "#526258" }}>
                      <time dateTime={event.occurredAt}>{new Date(event.occurredAt).toLocaleString("da-DK")}</time>
                    </td>
                    <td style={{ padding: "12px 8px", color: "#20382c", fontWeight: 600 }}>
                      {actionLabels[event.action] ?? event.action}
                    </td>
                    <td style={{ padding: "12px 8px", color: "#34463b" }}>
                      {event.actor?.displayName || event.actor?.email || "System"}
                      {event.actor?.displayName && event.actor.email && <small style={{ display: "block", color: "#718075" }}>{event.actor.email}</small>}
                    </td>
                    <td style={{ padding: "12px 8px", color: "#526258" }}>
                      <span>{event.resource}</span>
                      {event.resourceId && <small style={{ display: "block", color: "#718075", fontFamily: "monospace" }}>{event.resourceId}</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="panel-hint" style={{ marginTop: 14 }}>Auditloggen er skrivebeskyttet. Den giver ikke adgang til private noter, elevrefleksioner, optagelser eller journalindhold.</p>
    </main>
  );
}
