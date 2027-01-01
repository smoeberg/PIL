"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch } from "../../lib/auth";

type Props = {
  displayName: string | null;
  email: string | null;
};

export default function StudentAccount({ displayName, email }: Props) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function deleteAccount() {
    if (deleting) return;
    setDeleting(true);
    setError(null);
    try {
      const result = await apiFetch<{ status?: string }>("/me", { method: "DELETE" });
      if (result.status !== "DELETED") throw new Error("Unexpected delete response");
      router.replace("/login?slettet=1");
    } catch {
      setError("Kontoen kunne ikke slettes. Prøv igen, eller kontakt din lærer.");
      setDeleting(false);
    }
  }

  return (
    <section className="panel" id="konto" aria-labelledby="student-account-title" style={{ marginTop: 16 }}>
      <div className="panel-head">
        <div>
          <p className="section-kicker">DIN KONTO</p>
          <h2 className="panel-title" id="student-account-title">Konto og profil</h2>
          <p className="panel-hint">{displayName ?? "Elev"}{email ? ` · ${email}` : ""}</p>
          <Link className="text-link" href="/account">Åbn kontoindstillinger</Link>
        </div>
        <span className="mini-tag">Privat</span>
      </div>
      <p className="task-desc">Du kan slette din PIL-konto. Handlingen kan ikke fortrydes.</p>
      <ul className="task-desc">
        <li>Aktive undervisningsrelationer afsluttes.</li>
        <li>Dine optagelser, private noter og elevlag slettes.</li>
        <li>Historik og audit kan bevares pseudonymt efter gældende regler.</li>
      </ul>
      {!confirming ? (
        <button className="text-link" type="button" onClick={() => setConfirming(true)}>Slet min konto</button>
      ) : (
        <div role="group" aria-label="Bekræft sletning af konto">
          <p className="task-desc" role="alert">Vil du virkelig slette din konto? Alle aktive relationer afsluttes, og dine egne data slettes.</p>
          <div className="head-actions">
            <button className="primary-small" type="button" disabled={deleting} onClick={() => void deleteAccount()}>
              {deleting ? "Sletter…" : "Ja, slet min konto"}
            </button>
            <button className="text-link" type="button" disabled={deleting} onClick={() => setConfirming(false)}>Annullér</button>
          </div>
        </div>
      )}
      {error && <p className="task-desc" role="alert">{error}</p>}
    </section>
  );
}
