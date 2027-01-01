"use client";

import { useEffect, useState, type FormEvent } from "react";
import PortalShell from "../../components/portal-shell";
import ChildPictureSetupControl from "../../components/child-picture-setup-control";
import StudentPersonalSettings from "../../components/student-personal-settings";
import { apiFetch, logout, updateMyProfile, type Me } from "../../lib/auth";

export default function AccountPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<Me>("/me")
      .then((result) => {
        if (!active) return;
        setMe(result);
        setDisplayName(result.user.displayName ?? "");
      })
      .catch(() => { if (active) setError("Kontooplysningerne kunne ikke hentes. Prøv at logge ind igen."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextName = displayName.trim();
    if (!nextName || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const user = await updateMyProfile(nextName);
      setMe((current) => current ? { ...current, user: { ...current.user, ...user } } : current);
      setDisplayName(user.displayName ?? "");
      setNotice("Dit navn er gemt.");
    } catch {
      setError("Navnet kunne ikke gemmes. Kontrollér forbindelsen, og prøv igen.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalShell sectionLabel="KONTO" userLabel={me?.user.email ?? "Konto og profil"} navigation={[]}>
      <div className="main-area">
        <header className="page-head">
          <div>
            <p className="section-kicker">PERSONLIGE INDSTILLINGER</p>
            <h1>Konto og profil</h1>
            <p className="page-sub">Administrér de oplysninger, der vises i PIL.</p>
          </div>
        </header>
        <section className="panel" aria-labelledby="profile-title">
          <div className="panel-head">
            <div>
              <h2 className="panel-title" id="profile-title">Profiloplysninger</h2>
              <p className="panel-hint">Dit navn vises for de personer, du har en aktiv relation eller relevant adgang med.</p>
            </div>
          </div>
          {loading ? <p className="task-desc" role="status">Henter konto…</p> : me ? (
            <form onSubmit={(event) => void saveProfile(event)} className="account-form">
              <label className="form-label" htmlFor="account-display-name">Navn</label>
              <input id="account-display-name" className="form-input" value={displayName} maxLength={120} required onChange={(event) => setDisplayName(event.target.value)} />
              <label className="form-label" htmlFor="account-email">E-mailadresse</label>
              <input id="account-email" className="form-input" value={me.user.email ?? ""} readOnly aria-describedby="account-email-help" />
              <p className="panel-hint" id="account-email-help">E-mailadressen bruges til login. Ændring kræver en separat bekræftelsesproces og kan ikke foretages her.</p>
              <div className="head-actions">
                <button className="primary-small" type="submit" disabled={saving || !displayName.trim() || displayName.trim() === (me.user.displayName ?? "")}>
                  {saving ? "Gemmer…" : "Gem ændringer"}
                </button>
                <button className="text-link" type="button" onClick={logout}>Log ud</button>
              </div>
              {notice && <p className="task-desc" role="status">{notice}</p>}
              {error && <p className="task-desc" role="alert">{error}</p>}
            </form>
          ) : <p className="task-desc" role="alert">{error ?? "Kontoen kunne ikke indlæses."}</p>}
        </section>
        {me?.user.role === "STUDENT" && <StudentPersonalSettings />}
        {me?.user.role === "STUDENT" && <ChildPictureSetupControl />}
      </div>
    </PortalShell>
  );
}
