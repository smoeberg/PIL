"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { apiFetch, devLogin, type Me } from "../../lib/auth";

const quickUsers = [
  { label: "L\u00e6rer \u00b7 Maria", email: "maria@example.test" },
  { label: "Elev \u00b7 Alma", email: "alma@example.test" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(loginEmail: string) {
    setBusy(true);
    setError(null);
    try {
      await devLogin(loginEmail);
      const me = await apiFetch<Me>("/me");
      router.push(me.teacherOf.length > 0 ? "/teacher" : "/student");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login fejlede.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="landing">
      <nav className="topbar"><Link className="brand" href="/">pil<span>.</span></Link><span className="topnote">PIANO LEARNING</span><span className="demo-pill">DEV-LOGIN</span></nav>
      <section className="hero" style={{ minHeight: "60vh" }}>
        <p className="eyebrow">LOG IND I PROTOTYPEN</p>
        <h1>Velkommen tilbage.<br /><em>Find din arbejdsplads.</em></h1>
        <p className="hero-copy">
          Prototypen bruger et lokalt dev-login med de brugere, seed-scriptet opretter. Uni-Login kobles p&aring; senere.
        </p>
        <form
          className="composer-form"
          style={{ maxWidth: 420, textAlign: "left", margin: "24px auto 0" }}
          onSubmit={(event) => {
            event.preventDefault();
            if (email.trim()) void submit(email.trim());
          }}
        >
          <label>
            E-mail
            <input
              type="email"
              required
              value={email}
              placeholder="maria@example.test"
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <button className="primary-small" type="submit" disabled={busy}>
            {busy ? "Logger ind..." : "Log ind"}
          </button>
        </form>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 16 }}>
          {quickUsers.map((user) => (
            <button key={user.email} className="filter-chip" disabled={busy} onClick={() => void submit(user.email)}>
              {user.label}
            </button>
          ))}
        </div>
        {error && <p className="task-desc" style={{ marginTop: 12 }}>{error}</p>}
        <div className="hero-foot">
          <span>DEV-LOGIN KUN TIL PROTOTYPEN</span>
          <span>UNI-LOGIN PLANLAGT</span>
        </div>
      </section>
    </main>
  );
}
