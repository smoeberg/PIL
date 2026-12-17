"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch, verifyMagicLink, type Me } from "../../../lib/auth";

export default function MagicLoginPage() {
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) {
      setError("Login-linket mangler et token. Bed om et nyt link.");
      return;
    }
    verifyMagicLink(token)
      .then(() => apiFetch<Me>("/me"))
      .then((me) => {
        window.location.assign(me.teacherOf.length > 0 ? "/teacher" : "/student");
      })
      .catch(() => {
        setError("Login-linket er ugyldigt eller udløbet. Bed om et nyt link.");
      });
  }, []);

  return (
    <main className="landing">
      <nav className="topbar"><Link className="brand" href="/">pil<span>.</span></Link><span className="topnote">PIANO LEARNING</span></nav>
      <section className="hero" style={{ minHeight: "60vh" }}>
        <p className="eyebrow">LOG IND VIA LINK</p>
        <h1>{error ? <em>Linket virkede ikke</em> : <><em>Færdiggør dit log ind</em><br />Et øjeblik…</>}</h1>
        {error ? (
          <>
            <p className="task-desc" style={{ marginTop: 12 }}>{error}</p>
            <p style={{ marginTop: 16 }}><Link className="text-link" href="/login">Tilbage til log ind ←</Link></p>
          </>
        ) : null}
      </section>
    </main>
  );
}
