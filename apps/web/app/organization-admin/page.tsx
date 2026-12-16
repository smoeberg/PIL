"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiFetch, type Me } from "../../lib/auth";
import OrganizationInvitations from "./organization-invitations";

type OrganizationMember = {
  id: string;
  role: "ORGANIZATION_ADMIN" | "TEACHER" | "STUDENT" | "PIL_ADMIN";
  createdAt: string;
  user: { id: string; displayName: string | null; email: string | null; status: string };
};

type OrganizationAuditEvent = {
  id: string;
  action: string;
  occurredAt: string;
  resourceId: string | null;
  actor: { displayName: string | null; email: string | null } | null;
};

type OrganizationOverview = {
  id: string;
  name: string;
  kind: string;
  counts: {
    members: number;
    teachers: number;
    students: number;
    activeTeachingRelationships: number;
    pendingInvitations: number;
  };
  members: OrganizationMember[];
};

const auditActionLabels: Record<string, string> = {
  "relationship.invited": "Elev inviteret",
  "relationship.accepted": "Invitation accepteret",
  "relationship.revoked": "Invitation tilbagekaldt",
  "relationship.ended": "Undervisningsrelation afsluttet",
  "organization.invitation.created": "Organisationsinvitation oprettet",
  "organization.invitation.accepted": "Organisationsinvitation accepteret",
  "organization.invitation.email_sent": "Invitationsmail sendt",
  "organization.invitation.revoked": "Organisationsinvitation tilbagekaldt",
  "organization.updated": "Organisationsprofil opdateret",
};

const roleLabels: Record<OrganizationMember["role"], string> = {
  ORGANIZATION_ADMIN: "Organisationsadministrator",
  TEACHER: "Underviser",
  STUDENT: "Elev",
  PIL_ADMIN: "PIL-administrator",
};

export default function OrganizationAdminPage() {
  const router = useRouter();
  const [organizations, setOrganizations] = useState<OrganizationOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [primaryPortal, setPrimaryPortal] = useState<"/teacher" | "/student" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [auditByOrganization, setAuditByOrganization] = useState<Record<string, OrganizationAuditEvent[]>>({});
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});
  const [savingOrganizationId, setSavingOrganizationId] = useState<string | null>(null);
  const [savedOrganizationId, setSavedOrganizationId] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState("");
  const [memberRoleFilter, setMemberRoleFilter] = useState<"ALL" | OrganizationMember["role"]>("ALL");
  const [memberStatusFilter, setMemberStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const me = await apiFetch<Me>("/me");
        if (me.user.role === "TEACHER" || me.user.role === "STUDENT") {
          setPrimaryPortal(me.user.role === "TEACHER" ? "/teacher" : "/student");
        }
        const hasOrganizationAdminMembership = me.memberships.some(
          (membership) => membership.active && membership.role === "ORGANIZATION_ADMIN",
        );
        if (!hasOrganizationAdminMembership) {
          router.replace(me.user.role === "TEACHER" ? "/teacher" : me.user.role === "STUDENT" ? "/student" : "/");
          return;
        }
        const result = await apiFetch<{ organizations: OrganizationOverview[] }>("/organization-admin/overview");
        if (!cancelled) {
          setOrganizations(result.organizations);
          setNameDrafts(Object.fromEntries(result.organizations.map((organization) => [organization.id, organization.name])));
        }
        const auditResults = await Promise.all(result.organizations.map(async (organization) => {
          try {
            const audit = await apiFetch<{ events: OrganizationAuditEvent[] }>(`/organization-admin/audit?organizationId=${encodeURIComponent(organization.id)}`);
            return [organization.id, audit.events] as const;
          } catch {
            return [organization.id, []] as const;
          }
        }));
        if (!cancelled) setAuditByOrganization(Object.fromEntries(auditResults));
      } catch {
        if (!cancelled) setError("Kunne ikke hente organisationsoversigten. Prøv igen senere.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [router]);

  async function saveOrganizationName(organizationId: string) {
    const name = (nameDrafts[organizationId] ?? "").trim();
    if (!name) {
      setError("Organisationsnavnet må ikke være tomt.");
      return;
    }
    setSavingOrganizationId(organizationId);
    setSavedOrganizationId(null);
    setError(null);
    try {
      const result = await apiFetch<{ organization: { id: string; name: string } }>(
        `/organization-admin/organizations/${encodeURIComponent(organizationId)}`,
        { method: "PATCH", body: JSON.stringify({ name }) },
      );
      setOrganizations((current) => current.map((organization) =>
        organization.id === organizationId ? { ...organization, name: result.organization.name } : organization,
      ));
      setNameDrafts((current) => ({ ...current, [organizationId]: result.organization.name }));
      try {
        const audit = await apiFetch<{ events: OrganizationAuditEvent[] }>(
          `/organization-admin/audit?organizationId=${encodeURIComponent(organizationId)}`,
        );
        setAuditByOrganization((current) => ({ ...current, [organizationId]: audit.events }));
      } catch {
        // Profilændringen er gemt; auditlisten kan genindlæses separat.
      }
      setSavedOrganizationId(organizationId);
    } catch {
      setError("Organisationsnavnet kunne ikke gemmes. Kontrollér din adgang, og prøv igen.");
    } finally {
      setSavingOrganizationId(null);
    }
  }

  if (loading) return <main className="main-area"><p>Henter organisationsoversigt…</p></main>;

  return (
    <main className="main-area">
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL · ORGANISATION</p>
          <h1>Organisationsoversigt</h1>
          <p className="page-sub">Medlemmer, roller og overblik over undervisningsrelationer.</p>
        </div>
        {primaryPortal ? (
          <Link className="text-link" href={primaryPortal}>
            Til {primaryPortal === "/teacher" ? "lærerportalen" : "elevportalen"}
          </Link>
        ) : <a className="text-link" href="/">Tilbage til PIL</a>}
      </header>

      {error && <p role="alert" className="task-desc">{error}</p>}
      {!error && organizations.length === 0 && (
        <section className="panel"><div className="empty-state">Der er endnu ikke knyttet en organisation til din administratoradgang.</div></section>
      )}

      {organizations.map((organization) => (
        <section className="panel" key={organization.id} aria-labelledby={`organization-${organization.id}`}>
          <div className="panel-head">
            <div>
              <p className="section-kicker">ORGANISATION</p>
              <h2 className="panel-title" id={`organization-${organization.id}`}>{organization.name}</h2>
              <p className="panel-hint">{organization.kind}</p>
              <form
                onSubmit={(event) => { event.preventDefault(); void saveOrganizationName(organization.id); }}
                style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 12 }}
              >
                <label style={{ display: "grid", gap: 4 }}>
                  <span className="stat-label">Organisationsnavn</span>
                  <input
                    aria-label={"Organisationsnavn for " + organization.name}
                    required
                    maxLength={120}
                    value={nameDrafts[organization.id] ?? organization.name}
                    onChange={(event) => setNameDrafts((current) => ({ ...current, [organization.id]: event.target.value }))}
                  />
                </label>
                <button type="submit" disabled={savingOrganizationId === organization.id || (nameDrafts[organization.id] ?? organization.name).trim() === organization.name}>
                  {savingOrganizationId === organization.id ? "Gemmer…" : "Gem navn"}
                </button>
                {savedOrganizationId === organization.id && <span role="status" className="student-meta">Navnet er gemt.</span>}
              </form>
            </div>
            <span className="mini-tag">{organization.counts.members} medlemmer</span>
          </div>

          <div className="grid-4" style={{ marginBottom: 22 }}>
            <div className="stat-card"><span className="stat-label">Undervisere</span><div className="stat-value">{organization.counts.teachers}</div></div>
            <div className="stat-card"><span className="stat-label">Elever</span><div className="stat-value">{organization.counts.students}</div></div>
            <div className="stat-card"><span className="stat-label">Aktive relationer</span><div className="stat-value">{organization.counts.activeTeachingRelationships}</div></div>
            <div className="stat-card"><span className="stat-label">Afventende invitationer</span><div className="stat-value">{organization.counts.pendingInvitations}</div></div>
          </div>

          <div className="panel-head">
            <div><h3 className="panel-title">Medlemmer</h3><p className="panel-hint">Kun aktive medlemskaber i denne organisation.</p></div>
          </div>
          <div className="member-filters" style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "end", margin: "12px 0 16px" }}>
            <label style={{ display: "grid", gap: 4 }}>
              <span className="stat-label">Søg medlemmer</span>
              <input
                type="search"
                aria-label="Søg medlemmer på navn eller e-mail"
                placeholder="Navn eller e-mail"
                value={memberSearch}
                onChange={(event) => setMemberSearch(event.target.value)}
              />
            </label>
            <label style={{ display: "grid", gap: 4 }}>
              <span className="stat-label">Filtrér efter rolle</span>
              <select aria-label="Filtrér medlemmer efter rolle" value={memberRoleFilter} onChange={(event) => setMemberRoleFilter(event.target.value as typeof memberRoleFilter)}>
                <option value="ALL">Alle roller</option>
                <option value="ORGANIZATION_ADMIN">Organisationsadministrator</option>
                <option value="TEACHER">Underviser</option>
                <option value="STUDENT">Elev</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: 4 }}>
              <span className="stat-label">Filtrér efter kontostatus</span>
              <select aria-label="Filtrér medlemmer efter kontostatus" value={memberStatusFilter} onChange={(event) => setMemberStatusFilter(event.target.value as typeof memberStatusFilter)}>
                <option value="ALL">Alle konti</option>
                <option value="ACTIVE">Aktive konti</option>
                <option value="INACTIVE">Inaktive konti</option>
              </select>
            </label>
            <span className="student-meta" role="status">{organization.members.filter((member) => {
              const query = memberSearch.trim().toLocaleLowerCase("da-DK");
              const matchesSearch = !query || [member.user.displayName, member.user.email].some((value) => value?.toLocaleLowerCase("da-DK").includes(query));
              const matchesRole = memberRoleFilter === "ALL" || member.role === memberRoleFilter;
              const matchesStatus = memberStatusFilter === "ALL" || (memberStatusFilter === "ACTIVE" ? member.user.status === "ACTIVE" : member.user.status !== "ACTIVE");
              return matchesSearch && matchesRole && matchesStatus;
            }).length} af {organization.members.length} medlemmer</span>
          </div>
          {organization.members.length ? (
            <div className="student-list">
              {organization.members.filter((member) => {
                const query = memberSearch.trim().toLocaleLowerCase("da-DK");
                const matchesSearch = !query || [member.user.displayName, member.user.email].some((value) => value?.toLocaleLowerCase("da-DK").includes(query));
                const matchesRole = memberRoleFilter === "ALL" || member.role === memberRoleFilter;
                const matchesStatus = memberStatusFilter === "ALL" || (memberStatusFilter === "ACTIVE" ? member.user.status === "ACTIVE" : member.user.status !== "ACTIVE");
                return matchesSearch && matchesRole && matchesStatus;
              }).map((member) => (
                <div className="student-row" key={member.id}>
                  <div className="student-info">
                    <div className="student-avatar">{(member.user.displayName ?? member.user.email ?? "?").slice(0, 1).toUpperCase()}</div>
                    <div><div className="student-name">{member.user.displayName ?? "Navn ikke angivet"}</div><div className="student-meta">{member.user.email ?? "Ingen e-mail"}</div></div>
                  </div>
                  <span className="mini-tag">{roleLabels[member.role]}</span>
                  <span className="student-meta">Medlem siden {new Date(member.createdAt).toLocaleDateString("da-DK")}</span>
                  <span className="student-meta">{member.user.status === "ACTIVE" ? "Aktiv konto" : "Inaktiv konto"}</span>
                </div>
              ))}
            </div>
          ) : <div className="empty-state">Ingen aktive medlemmer.</div>}
          {organization.members.length > 0 && !organization.members.some((member) => {
            const query = memberSearch.trim().toLocaleLowerCase("da-DK");
            const matchesSearch = !query || [member.user.displayName, member.user.email].some((value) => value?.toLocaleLowerCase("da-DK").includes(query));
            const matchesRole = memberRoleFilter === "ALL" || member.role === memberRoleFilter;
            const matchesStatus = memberStatusFilter === "ALL" || (memberStatusFilter === "ACTIVE" ? member.user.status === "ACTIVE" : member.user.status !== "ACTIVE");
            return matchesSearch && matchesRole && matchesStatus;
          }) && <div className="empty-state">Ingen medlemmer matcher søgningen og filtrene.</div>}
          <OrganizationInvitations organizationId={organization.id} />
          <div className="panel-head" style={{ marginTop: 26 }}>
            <div><h3 className="panel-title">Seneste administrative hændelser</h3><p className="panel-hint">Invitationer og ændringer i undervisningsrelationer. Maks. 50 hændelser.</p></div>
          </div>
          {(auditByOrganization[organization.id] ?? []).length ? (
            <div className="activity-list">
              {(auditByOrganization[organization.id] ?? []).map((event) => (
                <div className="activity-item" key={event.id}>
                  <div className="activity-copy">
                    <strong>{auditActionLabels[event.action] ?? "Administrativ hændelse"}</strong>
                    <small>
                      {event.actor?.displayName ?? event.actor?.email ?? "Ukendt aktør"} · {new Date(event.occurredAt).toLocaleString("da-DK")}
                    </small>
                  </div>
                </div>
              ))}
            </div>
          ) : <div className="empty-state">Ingen registrerede hændelser endnu.</div>}
          <p className="task-desc" style={{ marginTop: 16 }}>
            Denne oversigt viser ikke elevoptagelser, private noter, individuelle feedbacktekster eller lærerens fortrolige indhold.
          </p>
        </section>
      ))}
    </main>
  );
}
