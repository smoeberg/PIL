"use client";

import { useEffect, useState } from "react";
import { ApiError, apiFetch } from "../../lib/auth";

type MembershipRole = "ORGANIZATION_ADMIN" | "TEACHER" | "STUDENT" | "PIL_ADMIN";

type Member = {
  id: string;
  role: MembershipRole;
  user: { displayName: string | null; email: string | null };
};

const editableRoles: Exclude<MembershipRole, "PIL_ADMIN">[] = [
  "ORGANIZATION_ADMIN",
  "TEACHER",
  "STUDENT",
];

const roleLabels: Record<MembershipRole, string> = {
  ORGANIZATION_ADMIN: "Organisationsadministrator",
  TEACHER: "Underviser",
  STUDENT: "Elev",
  PIL_ADMIN: "PIL-administrator",
};

export default function OrganizationMemberRoleControl({
  organizationId,
  member,
  onChanged,
}: {
  organizationId: string;
  member: Member;
  onChanged: () => Promise<void>;
}) {
  const [selectedRole, setSelectedRole] = useState<Exclude<MembershipRole, "PIL_ADMIN"> | "PIL_ADMIN">(member.role);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const memberName = member.user.displayName ?? member.user.email ?? "medlem";

  useEffect(() => {
    setSelectedRole(member.role);
  }, [member.id, member.role]);

  if (member.role === "PIL_ADMIN") {
    return <span className="mini-tag">{roleLabels.PIL_ADMIN}</span>;
  }

  async function saveRole() {
    if (selectedRole === member.role || selectedRole === "PIL_ADMIN") return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(
        `/organization-admin/organizations/${encodeURIComponent(organizationId)}/members/${encodeURIComponent(member.id)}`,
        { method: "PATCH", body: JSON.stringify({ role: selectedRole }) },
      );
      // The PATCH is the authoritative save result. Show success immediately;
      // refreshing the overview/audit feed is a separate best-effort operation.
      setNotice("Medlemsrollen er opdateret.");
      try {
        await onChanged();
      } catch {
        setError("Rollen er gemt, men medlemsoversigten kunne ikke opdateres. Genindlæs siden.");
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        setError("Ændringen blev afvist. Afslut aktive undervisningsrelationer først, eller kontrollér om dette er organisationens sidste aktive administrator. Opdater siden.");
      } else if (cause instanceof ApiError && cause.status === 403) {
        setError("Din administratoradgang er ikke længere aktiv. Genindlæs siden.");
      } else if (cause instanceof ApiError && cause.status === 404) {
        setError("Medlemskabet findes ikke længere i denne organisation. Opdater siden.");
      } else {
        setError("Rollen kunne ikke ændres. Prøv igen senere.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function removeMember() {
    if (!window.confirm('Fraknyt ' + memberName + ' fra organisationen? Historiske data slettes ikke.')) return;
    setSaving(true); setError(null); setNotice(null);
    try {
      await apiFetch('/organization-admin/organizations/' + encodeURIComponent(organizationId) + '/members/' + encodeURIComponent(member.id), { method: 'DELETE' });
      setNotice('Medlemmet er fraknyttet organisationen.');
      try { await onChanged(); } catch { setError('Medlemmet er fraknyttet, men oversigten kunne ikke opdateres. Genindlæs siden.'); }
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) setError('Medlemmet kan ikke fraknyttes, før aktive undervisningsrelationer er afsluttet. Organisationens sidste administrator kan heller ikke fjernes.');
      else if (cause instanceof ApiError && cause.status === 403) setError('Din administratoradgang er ikke længere aktiv. Genindlæs siden.');
      else if (cause instanceof ApiError && cause.status === 404) setError('Medlemskabet findes ikke længere i denne organisation. Opdater siden.');
      else setError('Medlemmet kunne ikke fraknyttes. Prøv igen senere.');
    } finally { setSaving(false); }
  }

  return (
    <div className="admin-ui-stack admin-ui-gap-6 admin-ui-items-start">
      <label className="admin-ui-field-label">
        <span className="stat-label">Organisationsrolle</span>
        <select
          aria-label={`Rolle for ${memberName}`}
          value={selectedRole}
          disabled={saving}
          onChange={(event) => {
            setSelectedRole(event.target.value as Exclude<MembershipRole, "PIL_ADMIN">);
            setError(null);
            setNotice(null);
          }}
        >
          {editableRoles.map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
        </select>
      </label>
      <button type="button" className="secondary-button" disabled={saving || selectedRole === member.role} onClick={() => void saveRole()}>
        {saving ? "Gemmer rolle…" : "Gem rolle"}
      </button>
      <button type="button" className="secondary-button" disabled={saving} onClick={() => void removeMember()}>Fraknyt medlem</button>
      {error && <span role="alert" className="task-desc">{error}</span>}
      {notice && <span role="status" className="student-meta">{notice}</span>}
    </div>
  );
}
