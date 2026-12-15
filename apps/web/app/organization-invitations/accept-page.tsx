"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch, type Me } from "../../lib/auth";

type AcceptResult = {
  status: "ACCEPTED";
  role: "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN";
  nextStep: "OPEN_PORTAL" | "SIGN_IN";
};

export default function AcceptOrganizationInvitationPage() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    if (!token) setError("Invitationens link mangler et token.");
  }, [token]);

  async function accept(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await apiFetch<AcceptResult>("/organization-invitations/accept", {
        method: "POST",
        body: JSON.stringify({ token, ...(displayName.trim() ? { displayName: displayName.trim() } : {}) }),
      });
      setComplete(true);
      if (result.nextStep === "SIGN_IN") {
        router.replace("/login");
        return;
      }
      const me = await apiFetch<Me>("/me");
      router.replace(me.user.role === "TEACHER" ? "/teacher" : me.user.role === "STUDENT" ? "/student" : "/organization-admin");
    } catch {
      setError("Invitationen kunne ikke accepteres. Kontrollér linket, og log ind med den inviterede e-mailadresse, hvis du allerede har en konto.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="main-area" style={{ maxWidth: 620 }}>
      <header className="page-head">
        <div>
          <p className="eyebrow">PIL · ORGANISATION</p>
          <h1>Accepter invitation</h1>
          <p className="page-sub">Din konto og dit medlemskab oprettes først, når invitationen accepteres.</p>
        </div>
      </header>
      <section className="panel">
        {complete ? <p role="status">Invitationen er accepteret.</p> : (
          <form onSubmit={accept} style={{ display: "grid", gap: 16 }}>
            <label style={{ display: "grid", gap: 6 }}>
              <span className="stat-label">Dit navn (kun ved oprettelse af ny konto)</span>
              <input value={displayName} maxLength={120} onChange={(event) => setDisplayName(event.target.value)} autoComplete="name" />
            </label>
            {error && <p role="alert" className="task-desc">{error}</p>}
            <button type="submit" disabled={busy || !token}>{busy ? "Accepterer…" : "Accepter invitation"}</button>
            <p className="task-desc">
              Har du allerede en PIL-konto? <a href="/login" target="_blank" rel="noreferrer">Log ind i en anden fane</a>, og vend derefter tilbage hertil for at acceptere.
            </p>
          </form>
        )}
      </section>
    </main>
  );
}
