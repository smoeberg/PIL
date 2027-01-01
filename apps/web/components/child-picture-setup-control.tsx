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
    return error ? <p className="task-desc" role="alert">{error} <button className="text-link" type="button" onClick={() => void load()}>Prøv igen</button></p> : null;
  }

  return (
    <section className="panel child-picture-control" aria-labelledby="child-picture-setup-title">
      <div className="panel-head">
        <div>
          <h2 className="panel-title" id="child-picture-setup-title">Mit billedlogin</h2>
          <p className="panel-hint">Vælg selv mindst 6 billeder i den rækkefølge, du vil huske. Din lærer eller administrator kender dem ikke.</p>
        </div>
        <span className="mini-tag">{status.configured ? "Aktivt" : "Vælg billeder"}</span>
      </div>
      {editing || !status.configured ? (
        <div className="child-picture-edit">
          <PictureSequencePicker value={sequence} onChange={setSequence} disabled={busy} />
          <div className="head-actions">
            <button className="primary-small" type="button" disabled={busy || sequence.length < 6} onClick={() => void save()}>{busy ? "Gemmer…" : "Gem mine billeder"}</button>
            {status.configured && <button className="text-link" type="button" disabled={busy} onClick={() => { setEditing(false); setSequence([]); }}>Annullér</button>}
          </div>
        </div>
      ) : (
        <div className="head-actions">
          <p className="task-desc">Dit billedlogin er aktivt.</p>
          <button className="primary-small" type="button" onClick={() => { setEditing(true); setSequence([]); }}>Skift billeder</button>
        </div>
      )}
      {error && <p className="task-desc" role="alert">{error} <button className="text-link" type="button" onClick={() => void load()}>Prøv igen</button></p>}
      {notice && <p className="task-desc" role="status">{notice}</p>}
    </section>
  );
}
