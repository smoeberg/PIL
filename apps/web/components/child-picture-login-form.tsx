"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { apiFetch, destinationForMe, type Me } from "../lib/auth";
import { loginWithChildPicture, type ChildPictureId } from "../lib/child-picture-login";
import PictureSequencePicker from "./picture-sequence-picker";

export default function ChildPictureLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sequence, setSequence] = useState<ChildPictureId[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || sequence.length < 6) return;
    setBusy(true);
    setError(null);
    try {
      await loginWithChildPicture(email, sequence);
      const me = await apiFetch<Me>("/me");
      router.push(destinationForMe(me));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Billedlogin kunne ikke gennemføres.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="landing child-login-page">
      <nav className="topbar"><Link className="brand" href="/">pil<span>.</span></Link><span className="topnote">PIANO LEARNING</span></nav>
      <section className="hero">
        <p className="eyebrow">BØRNELOGIN</p>
        <h1>Find dine <em>billeder.</em></h1>
        <p className="hero-copy">Skriv din e-mail og vælg 6–9 billeder i den rækkefølge, du vil huske.</p>
        <ol className="child-login-steps" aria-label="Sådan logger du ind med billeder">
          <li>En voksen slår billedlogin til for din konto.</li>
          <li>Skriv din e-mail.</li>
          <li>Vælg billederne i den rækkefølge, du vil huske.</li>
        </ol>
        <form className="child-login-form" onSubmit={(event) => void submit(event)}>
          <label htmlFor="child-picture-email">E-mail</label>
          <input id="child-picture-email" type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="elev@eksempel.dk" />
          <PictureSequencePicker value={sequence} onChange={setSequence} disabled={busy} />
          <button className="primary-small child-login-submit" type="submit" disabled={busy || sequence.length < 6}>
            {busy ? "Logger ind…" : "Log ind med billeder"}
          </button>
        </form>
        {error && <p className="task-desc" role="alert">{error}</p>}
        <p className="task-desc">Billedlogin virker kun, når en voksen har slået det til for din konto.</p>
        <p><Link className="text-link" href="/login">Tilbage til almindeligt login ←</Link></p>
      </section>
    </main>
  );
}
