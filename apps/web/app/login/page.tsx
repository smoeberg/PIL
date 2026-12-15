"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiFetch, devLogin, registerTeacher, requestMagicLink, type Me } from "../../lib/auth";

function destinationForMe(me: Me) {
  if (me.memberships.some((membership) => membership.active && membership.role === "ORGANIZATION_ADMIN")) {
    return "/organization-admin";
  }
  if (me.user.role === "TEACHER") return "/teacher";
  if (me.user.role === "STUDENT") return "/student";
  if (me.user.role === "ORGANIZATION_ADMIN") return "/organization-admin";
  return "/admin/mail";
}

const quickUsers = [
  { label: "Lærer · Maria", email: "maria@example.test" },
  { label: "Elev · Alma", email: "alma@example.test" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("magisk") === "ugyldig") {
      setError("Login-linket er ugyldigt eller udløbet. Bed om et nyt link nedenfor.");
    } else if (params.get("udloebet") === "1") {
      setError("Din session er udløbet. Log ind igen.");
    } else if (params.get("magisk") === "ok") {
      setNotice("Du er logget ind – sender dig videre…");
      apiFetch<Me>("/me")
        .then((me) => router.push(destinationForMe(me)))
        .catch(() => setError("Log ind fejlede. Prøv igen."));
    }
  }, [router]);

  async function sendMagicLink() {
    setBusy(true);
    setError(null);
    setNotice(null);
    setDevLink(null);
    try {
      const link = await requestMagicLink(email.trim());
      setNotice(`Vi har sendt et login-link til ${email.trim()}. Tjek din indbakke – linket virker i 15 minutter.`);
      if (link) setDevLink(link);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kunne ikke sende login-link.");
    } finally {
      setBusy(false);
    }
  }

  async function submitRegister() {
    setBusy(true);
    setError(null);
    setNotice(null);
    setDevLink(null);
    try {
      const link = await registerTeacher(regEmail.trim(), regName.trim());
      setNotice(`Lærerkontoen er oprettet. Vi har sendt et login-link til ${regEmail.trim()} – linket virker i 15 minutter.`);
      if (link) setDevLink(link);
      setRegName("");
      setRegEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kunne ikke oprette lærerkontoen.");
    } finally {
      setBusy(false);
    }
  }

  async function submitDevLogin(loginEmail: string) {
    setBusy(true);
    setError(null);
    try {
      await devLogin(loginEmail);
      const me = await apiFetch<Me>("/me");
      router.push(destinationForRole(me.user.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login fejlede.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="landing">
      <nav className="topbar"><Link className="brand" href="/">pil<span>.</span></Link><span className="topnote">PIANO LEARNING</span></nav>
      <section className="hero" style={{ minHeight: "60vh" }}>
        <p className="eyebrow">LOG IND</p>
        <h1>Velkommen tilbage.<br /><em>Find din arbejdsplads.</em></h1>
        <p className="hero-copy">
          Skriv din e-mail, så sender vi et login-link.
        </p>
        <form
          className="composer-form"
          style={{ maxWidth: 420, textAlign: "left", margin: "24px auto 0" }}
          onSubmit={(event) => {
            event.preventDefault();
            if (email.trim()) void sendMagicLink();
          }}
        >
          <label>
            E-mail
            <input
              type="email"
              required
              value={email}
              placeholder="din@musikskole.dk"
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <button className="primary-small" type="submit" disabled={busy}>
            {busy ? "Sender..." : "Send login-link"}
          </button>
        </form>
        {notice && <p className="task-desc" style={{ marginTop: 12 }}>{notice}</p>}
        {devLink && (
          <p className="task-desc" style={{ marginTop: 8 }}>
            <a href={devLink}>Åbn login-linket her (kun i udvikling)</a>
          </p>
        )}
        <div style={{ maxWidth: 420, textAlign: "left", margin: "24px auto 0", borderTop: "1px solid rgba(0,0,0,0.08)", paddingTop: 16 }}>
          <p className="eyebrow">NY LÆRER?</p>
          <form
            className="composer-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (regEmail.trim() && regName.trim()) void submitRegister();
            }}
          >
            <label>
              Navn
              <input
                required
                value={regName}
                placeholder="Fx Birte Holm"
                onChange={(event) => setRegName(event.target.value)}
              />
            </label>
            <label>
              E-mail
              <input
                type="email"
                required
                value={regEmail}
                placeholder="din@musikskole.dk"
                onChange={(event) => setRegEmail(event.target.value)}
              />
            </label>
            <button className="primary-small" type="submit" disabled={busy}>
              {busy ? "Opretter..." : "Opret lærerkonto"}
            </button>
          </form>
          <p className="task-desc" style={{ marginTop: 8 }}>
            Elever oprettes aldrig her – læreren inviterer eleven, når kontoen findes.
          </p>
        </div>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 24 }}>
          {quickUsers.map((user) => (
            <button key={user.email} className="filter-chip" disabled={busy} onClick={() => void submitDevLogin(user.email)}>
              {user.label}
            </button>
          ))}
        </div>
        <p className="task-desc" style={{ marginTop: 8 }}>Dev-login (kun til prototypen med seed-brugere).</p>
        {error && <p className="task-desc" style={{ marginTop: 12 }}>{error}</p>}
        <div className="hero-foot">
          <span>MAGIC LINK · 15 MINUTTER · ÉT BRUG</span>
          <span>UNI-LOGIN PLANLAGT</span>
        </div>
      </section>
    </main>
  );
}
