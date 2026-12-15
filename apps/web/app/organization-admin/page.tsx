"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, type Me } from "../../lib/auth";

type OrganizationMember = {
  id: string;
  role: "ORGANIZATION_ADMIN" | "TEACHER" | "STUDENT" | "PIL_ADMIN";
  createdAt: string;
  user: { id: string; displayName: string | null; email: string | null; status: string };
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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const me = await apiFetch<Me>("/me");
        if (me.user.role !== "ORGANIZATION_ADMIN") {
          router.replace(me.user.role === "TEACHER" ? "/teacher" : me.user.role === "STUDENT" ? "/student" : "/admin/mail");
          return;
        }
        const result = await apiFetch<{ organizations: OrganizationOverview[] }>("/organization-admin/overview");
        if (!cancelled) setOrganizations(result.organizations);
      } catch {
        if (!cancelled) setError("Kunne ikke hente organisationsoversigten. Prøv igen senere.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [router]);

  if (loading) return <main className="main-area"><p>Henter organisationsoversigt…</p></main>;

  return (
    <main className="main-area">
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL · ORGANISATION</p>
          <h1>Organisationsoversigt</h1>
          <p className="page-sub">Medlemmer, roller og overblik over undervisningsrelationer.</p>
        </div>
        <a className="text-link" href="/">Tilbage til PIL</a>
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
          {organization.members.length ? (
            <div className="student-list">
              {organization.members.map((member) => (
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
          <p className="task-desc" style={{ marginTop: 16 }}>
            Denne oversigt viser ikke elevoptagelser, private noter, individuelle feedbacktekster eller lærerens fortrolige indhold.
          </p>
        </section>
      ))}
    </main>
  );
}
