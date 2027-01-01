"use client";

import { useCallback, useEffect, useState } from "react";
import {
  configureOwnChildPictureLogin,
  fetchOwnChildPictureLoginStatus,
  type ChildPictureId,
  type ChildPictureLoginStatus,
} from "../lib/child-picture-login";
import PictureSequencePicker from "./picture-sequence-picker";

export default function ChildPictureSetupControl() {
  const [status, setStatus] = useState<ChildPictureLoginStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [sequence, setSequence] = useState<ChildPictureId[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStatus(await fetchOwnChildPictureLoginStatus());
    } catch {
      setError("Billedlogin-status kunne ikke hentes.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function save() {
    if (sequence.length < 6 || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setStatus(await configureOwnChildPictureLogin(sequence));
      setSequence([]);
      setEditing(false);
      setNotice("Dine billeder er gemt. Du kan nu logge ind med billedlogin.");
    } catch {
      setError("Dine billeder kunne ikke gemmes. Prøv igen.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <p className="task-desc" role="status">Henter billedlogin-status…</p>;
  if (!status?.enabled) {
    return (
      <section className="panel child-picture-control" aria-labelledby="child-picture-setup-title">
        <div className="panel-head">
          <div>
            <h2 className="panel-title" id="child-picture-setup-title">Billedlogin til børn</h2>
            <p className="panel-hint">Din lærer eller en voksen skal slå billedlogin til først.</p>
          </div>
        </div>
        {error ? (
          <p className="task-desc" role="alert">{error} <button className="text-link" type="button" onClick={() => void load()}>Prøv igen</button></p>
        ) : (
          <p className="task-desc">Når det er slået til, kan du vælge selv 6–9 billeder her. Din lærer kender dem ikke.</p>
        )}
      </section>
    );
  }

  return (
    <section className="panel child-picture-control" aria-labelledby="child-picture-setup-title">
      <div className="panel-head">
        <div>
          <h2 className="panel-title" id="child-picture-setup-title">Mit billedlogin</h2>
          <p className="panel-hint">{status.configured ? "Vælg selv 6–9 billeder i den rækkefølge, du vil huske. Din lærer kender dem ikke." : "Du er logget ind. Vælg nu selv 6–9 billeder, så billedlogin bliver klart til brug."}</p>
        </div>
        <span className="mini-tag">{status.configured ? "Aktivt" : "Venter på elev"}</span>
      </div>
      {editing || !status.configured ? (
        <div className="child-picture-edit">
          <ol className="child-login-steps" aria-label="Sådan vælger du dine billeder">
            <li>Vælg mindst 6 billeder.</li>
            <li>Tryk på dem i den rækkefølge, du vil huske.</li>
            <li>Gem dem. Kun du kender rækkefølgen.</li>
          </ol>
          <PictureSequencePicker value={sequence} onChange={setSequence} disabled={busy} />
          <div className="head-actions">
            <button className="primary-small" type="button" disabled={busy || sequence.length < 6} onClick={() => void save()}>{busy ? "Gemmer…" : "Gem mine billeder"}</button>
            {status.configured && <button className="text-link" type="button" disabled={busy} onClick={() => { setEditing(false); setSequence([]); }}>Annullér</button>}
          </div>
        </div>
      ) : (
        <div className="head-actions">
          <p className="task-desc">Dit billedlogin er aktivt. Du kan skifte billeder, når du vil.</p>
          <button className="primary-small" type="button" onClick={() => { setEditing(true); setSequence([]); }}>Skift billeder</button>
        </div>
      )}
      {error && <p className="task-desc" role="alert">{error} <button className="text-link" type="button" onClick={() => void load()}>Prøv igen</button></p>}
      {notice && <p className="task-desc" role="status">{notice}</p>}
    </section>
  );
}
