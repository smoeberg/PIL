"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../lib/auth";

type InvitationRole = "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN";
type Invitation = {
  id: string;
  email: string;
  role: InvitationRole;
  status: "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";
  expiresAt: string;
  createdAt: string;
  acceptedAt: string | null;
  emailDelivery: { status: string; attempts: number; sentAt: string | null } | null;
};

const roleLabels: Record<InvitationRole, string> = {
  TEACHER: "Underviser",
  STUDENT: "Elev",
  ORGANIZATION_ADMIN: "Organisationsadministrator",
};

export default function OrganizationInvitations({ organizationId, onChanged }: { organizationId: string; onChanged?: () => void | Promise<void> }) {
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InvitationRole>("TEACHER");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await apiFetch<{ invitations: Invitation[] }>(
      `/organization-admin/invitations?organizationId=${encodeURIComponent(organizationId)}`,
    );
    setInvitations(result.invitations);
  }, [organizationId]);

  useEffect(() => {
    void load().catch(() => setError("Invitationer kunne ikke hentes."));
  }, [load]);

  async function createInvitation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch("/organization-admin/invitations", {
        method: "POST",
        body: JSON.stringify({ organizationId, email, role }),
      });
      setEmail("");
      setNotice("Invitationen er oprettet og lagt i e-mailkøen.");
      try {
        await load();
      } catch {
        setError("Invitationen er oprettet, men listen kunne ikke opdateres. Genindlæs siden.");
      }
      await onChanged?.();
    } catch {
      setError("Invitationen kunne ikke oprettes. Kontrollér e-mailen, og se om der allerede findes en aktiv invitation.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/organization-admin/invitations/${id}/revoke`, { method: "POST" });
      setNotice("Invitationen er tilbagekaldt.");
      try {
        await load();
      } catch {
        setError("Invitationen er tilbagekaldt, men listen kunne ikke opdateres. Genindlæs siden.");
      }
      await onChanged?.();
    } catch {
      setError("Invitationen kunne ikke tilbagekaldes. Den kan allerede være accepteret eller udløbet.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby={`invitation-heading-${organizationId}`} style={{ marginTop: 28 }}>
      <div className="panel-head">
        <div>
          <h3 className="panel-title" id={`invitation-heading-${organizationId}`}>Invitér medlemmer</h3>
          <p className="panel-hint">Invitationen opretter først en ny konto, når modtageren accepterer.</p>
        </div>
      </div>
      <form onSubmit={createInvitation} style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "end", marginBottom: 18 }}>
        <label style={{ display: "grid", gap: 6, flex: "2 1 240px" }}>
          <span className="stat-label">E-mailadresse</span>
          <input type="email" required maxLength={200} value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label style={{ display: "grid", gap: 6, flex: "1 1 200px" }}>
          <span className="stat-label">Rolle</span>
          <select value={role} onChange={(event) => setRole(event.target.value as InvitationRole)}>
            <option value="TEACHER">Underviser</option>
            <option value="STUDENT">Elev</option>
            <option value="ORGANIZATION_ADMIN">Organisationsadministrator</option>
          </select>
        </label>
        <button type="submit" disabled={busy || !email.trim()}>{busy ? "Arbejder…" : "Send invitation"}</button>
      </form>
      {error && <p role="alert" className="task-desc">{error}</p>}
      {notice && <p role="status" className="task-desc">{notice}</p>}
      {invitations.length ? (
        <div className="student-list">
          {invitations.map((invitation) => (
            <div className="student-row" key={invitation.id}>
              <div className="student-info">
                <div className="student-avatar">{invitation.email.slice(0, 1).toUpperCase()}</div>
                <div>
                  <div className="student-name">{invitation.email}</div>
                  <div className="student-meta">{roleLabels[invitation.role]} · Udløber {new Date(invitation.expiresAt).toLocaleDateString("da-DK")}</div>
                  <div className="student-meta">E-mail: {invitation.emailDelivery?.status ?? "Ikke registreret"} · {invitation.emailDelivery?.attempts ?? 0} forsøg</div>
                </div>
              </div>
              <span className="mini-tag">{invitation.status}</span>
              {invitation.status === "PENDING" && (
                <button type="button" className="secondary-button" disabled={busy} onClick={() => void revoke(invitation.id)}>Tilbagekald</button>
              )}
            </div>
          ))}
        </div>
      ) : <div className="empty-state">Ingen organisationsinvitationer endnu.</div>}
      <p className="task-desc" style={{ marginTop: 12 }}>
        En invitation giver kun medlemskab. En eventuel lærer-elev-relation skal stadig oprettes særskilt.
      </p>
    </section>
  );
}
