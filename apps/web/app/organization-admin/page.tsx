"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiFetch, type Me } from "../../lib/auth";
import OrganizationInvitations from "./organization-invitations";
import OrganizationMemberRoleControl from "./organization-member-role-control";
import OrganizationReports from "./organization-reports";
import { filterOrganizationMembers } from "../../lib/organization-members";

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
  contactPerson: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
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
  "relationship.declined": "Elev afviste invitation",
  "organization.invitation.created": "Organisationsinvitation oprettet",
  "organization.invitation.accepted": "Organisationsinvitation accepteret",
  "organization.invitation.email_sent": "Invitationsmail sendt",
  "organization.invitation.revoked": "Organisationsinvitation tilbagekaldt",
  "organization.updated": "Organisationsprofil opdateret",
  "organization.member_role_changed": "Medlemsrolle ændret",
  "organization.member_removed": "Medlem fraknyttet organisation",
};

export default function OrganizationAdminPage() {
  const router = useRouter();
  const [organizations, setOrganizations] = useState<OrganizationOverview[]>([]);
  const [loading, setLoading] = useState(true);
  const [primaryPortal, setPrimaryPortal] = useState<"/teacher" | "/student" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [auditByOrganization, setAuditByOrganization] = useState<Record<string, OrganizationAuditEvent[]>>({});
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});
  const [contactDrafts, setContactDrafts] = useState<Record<string, { contactPerson: string; contactEmail: string; contactPhone: string }>>({});
  const [savingOrganizationId, setSavingOrganizationId] = useState<string | null>(null);
  const [savingContactOrganizationId, setSavingContactOrganizationId] = useState<string | null>(null);
  const [savedContactOrganizationId, setSavedContactOrganizationId] = useState<string | null>(null);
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
          setContactDrafts(Object.fromEntries(result.organizations.map((organization) => [organization.id, {
            contactPerson: organization.contactPerson ?? "",
            contactEmail: organization.contactEmail ?? "",
            contactPhone: organization.contactPhone ?? "",
          }])));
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

  async function refreshOrganizationData(organizationId: string) {
    const result = await apiFetch<{ organizations: OrganizationOverview[] }>("/organization-admin/overview");
    setOrganizations(result.organizations);
    setNameDrafts((current) => ({
      ...current,
      ...Object.fromEntries(result.organizations.map((organization) => [organization.id, organization.name])),
    }));
    setContactDrafts((current) => ({
      ...current,
      ...Object.fromEntries(result.organizations.map((organization) => [organization.id, {
        contactPerson: organization.contactPerson ?? "",
        contactEmail: organization.contactEmail ?? "",
        contactPhone: organization.contactPhone ?? "",
      }])),
    }));
    const audit = await apiFetch<{ events: OrganizationAuditEvent[] }>(
      `/organization-admin/audit?organizationId=${encodeURIComponent(organizationId)}`,
    );
    setAuditByOrganization((current) => ({ ...current, [organizationId]: audit.events }));
  }

  async function refreshOrganizationAudit(organizationId: string) {
    const audit = await apiFetch<{ events: OrganizationAuditEvent[] }>(
      `/organization-admin/audit?organizationId=${encodeURIComponent(organizationId)}`,
    ).catch(() => null);
    if (audit) {
      setAuditByOrganization((current) => ({ ...current, [organizationId]: audit.events }));
    }
  }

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

  async function saveOrganizationContact(organizationId: string) {
    const draft = contactDrafts[organizationId] ?? { contactPerson: "", contactEmail: "", contactPhone: "" };
    setSavingContactOrganizationId(organizationId);
    setSavedContactOrganizationId(null);
    setError(null);
    try {
      const result = await apiFetch<{ organization: OrganizationOverview }>(
        `/organization-admin/organizations/${encodeURIComponent(organizationId)}`,
        { method: "PATCH", body: JSON.stringify({
          contactPerson: draft.contactPerson.trim() || null,
          contactEmail: draft.contactEmail.trim() || null,
          contactPhone: draft.contactPhone.trim() || null,
        }) },
      );
      setOrganizations((current) => current.map((organization) => organization.id === organizationId
        ? { ...organization, contactPerson: result.organization.contactPerson, contactEmail: result.organization.contactEmail, contactPhone: result.organization.contactPhone }
        : organization));
      setContactDrafts((current) => ({ ...current, [organizationId]: {
        contactPerson: result.organization.contactPerson ?? "",
        contactEmail: result.organization.contactEmail ?? "",
        contactPhone: result.organization.contactPhone ?? "",
      } }));
      try {
        const audit = await apiFetch<{ events: OrganizationAuditEvent[] }>(`/organization-admin/audit?organizationId=${encodeURIComponent(organizationId)}`);
        setAuditByOrganization((current) => ({ ...current, [organizationId]: audit.events }));
      } catch {
        // Profilændringen er gemt; auditlisten kan genindlæses separat.
      }
      setSavedContactOrganizationId(organizationId);
    } catch {
      setError("Organisationens kontaktoplysninger kunne ikke gemmes. Kontrollér e-mailadressen, og prøv igen.");
    } finally {
      setSavingContactOrganizationId(null);
    }
  }

  if (loading) return <div className="main-area"><p>Henter organisationsoversigt…</p></div>;

  return (
    <div className="main-area organization-admin-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL · ORGANISATION</p>
          <h1>Organisationsoversigt</h1>
          <p className="page-sub">Medlemmer, roller og overblik over undervisningsrelationer.</p>
        </div>
        <div className="head-actions">
          <Link className="text-link" href="/account">Konto og profil</Link>
          {primaryPortal ? (
          <Link className="text-link" href={primaryPortal}>
            Til {primaryPortal === "/teacher" ? "lærerportalen" : "elevportalen"}
          </Link>
        ) : <a className="text-link" href="/">Tilbage til PIL</a>}
        </div>
      </header>

      {error && <p role="alert" className="task-desc">{error}</p>}
      {!error && organizations.length === 0 && (
        <section className="panel"><div className="empty-state">Der er endnu ikke knyttet en organisation til din administratoradgang.</div></section>
      )}

      {organizations.map((organization) => {
        const filteredMembers = filterOrganizationMembers(organization.members, memberSearch, memberRoleFilter, memberStatusFilter);
        return (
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
              <form
                onSubmit={(event) => { event.preventDefault(); void saveOrganizationContact(organization.id); }}
                style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: 8, marginTop: 12, maxWidth: 760, minWidth: 0 }}
              >
                <label style={{ display: "grid", gap: 4, minWidth: 0 }}>
                  <span className="stat-label">Kontaktperson</span>
                  <input aria-label={"Kontaktperson for " + organization.name} maxLength={120}
                    value={contactDrafts[organization.id]?.contactPerson ?? organization.contactPerson ?? ""}
                    onChange={(event) => setContactDrafts((current) => ({ ...current, [organization.id]: {
                      contactPerson: event.target.value,
                      contactEmail: current[organization.id]?.contactEmail ?? organization.contactEmail ?? "",
                      contactPhone: current[organization.id]?.contactPhone ?? organization.contactPhone ?? "",
                    } }))} />
                </label>
                <label style={{ display: "grid", gap: 4, minWidth: 0 }}>
                  <span className="stat-label">Kontakt-e-mail</span>
                  <input type="email" aria-label={"Kontakt-e-mail for " + organization.name} maxLength={254}
                    value={contactDrafts[organization.id]?.contactEmail ?? organization.contactEmail ?? ""}
                    onChange={(event) => setContactDrafts((current) => ({ ...current, [organization.id]: {
                      contactPerson: current[organization.id]?.contactPerson ?? organization.contactPerson ?? "",
                      contactEmail: event.target.value,
                      contactPhone: current[organization.id]?.contactPhone ?? organization.contactPhone ?? "",
                    } }))} />
                </label>
                <label style={{ display: "grid", gap: 4, minWidth: 0 }}>
                  <span className="stat-label">Telefon</span>
                  <input type="tel" aria-label={"Telefon for " + organization.name} maxLength={40}
                    value={contactDrafts[organization.id]?.contactPhone ?? organization.contactPhone ?? ""}
                    onChange={(event) => setContactDrafts((current) => ({ ...current, [organization.id]: {
                      contactPerson: current[organization.id]?.contactPerson ?? organization.contactPerson ?? "",
                      contactEmail: current[organization.id]?.contactEmail ?? organization.contactEmail ?? "",
                      contactPhone: event.target.value,
                    } }))} />
                </label>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <button type="submit" disabled={savingContactOrganizationId === organization.id}>
                    {savingContactOrganizationId === organization.id ? "Gemmer…" : "Gem kontaktoplysninger"}
                  </button>
                  {savedContactOrganizationId === organization.id && <span role="status" className="student-meta">Kontaktoplysningerne er gemt.</span>}
                </div>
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

          <OrganizationReports organizationId={organization.id} />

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
                <option value="PIL_ADMIN">PIL-administrator</option>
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
            <span className="student-meta" role="status">{filteredMembers.length} af {organization.members.length} medlemmer</span>
          </div>
          {filteredMembers.length ? (
            <div className="student-list">
              {filteredMembers.map((member) => (
                <div className="student-row organization-member-row" key={member.id}>
                  <div className="student-info">
                    <div className="student-avatar">{(member.user.displayName ?? member.user.email ?? "?").slice(0, 1).toUpperCase()}</div>
                    <div><div className="student-name">{member.user.displayName ?? "Navn ikke angivet"}</div><div className="student-meta">{member.user.email ?? "Ingen e-mail"}</div></div>
                  </div>
                  <OrganizationMemberRoleControl key={member.user.id} organizationId={organization.id} member={member} onChanged={() => refreshOrganizationData(organization.id)} />
                  <span className="student-meta">Medlem siden {new Date(member.createdAt).toLocaleDateString("da-DK")}</span>
                  <span className="student-meta">{member.user.status === "ACTIVE" ? "Aktiv konto" : "Inaktiv konto"}</span>
                </div>
              ))}
            </div>
          ) : <div className="empty-state">{organization.members.length ? "Ingen medlemmer matcher søgningen og filtrene." : "Ingen aktive medlemmer."}</div>}
          <OrganizationInvitations organizationId={organization.id} onChanged={() => refreshOrganizationAudit(organization.id)} />
          <div className="panel-head" style={{ marginTop: 26 }}>
            <div><h3 className="panel-title">Seneste administrative hændelser</h3><p className="panel-hint">Medlemsroller, invitationer og ændringer i undervisningsrelationer. Maks. 50 hændelser.</p></div>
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
      );
      })}
    </div>
  );
}
