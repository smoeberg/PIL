"use client";

import { useCallback, useEffect, useState } from "react";
import {
  activateChildPictureLogin,
  fetchChildPictureLoginStatus,
  removeChildPictureLogin,
  type ChildPictureLoginStatus,
} from "../lib/child-picture-login";

type Props = {
  studentId: string;
  studentName: string;
};

export default function ChildPictureLoginControl({ studentId, studentName }: Props) {
  const [status, setStatus] = useState<ChildPictureLoginStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setStatus(await fetchChildPictureLoginStatus(studentId));
    } catch {
      setError("Billedlogin-status kunne ikke hentes.");
    } finally {
      setLoading(false);
    }
  }, [studentId]);

  useEffect(() => { void load(); }, [load]);

  async function activate() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setStatus(await activateChildPictureLogin(studentId));
      setNotice(`Billedlogin er slået til for ${studentName}. Eleven vælger selv billederne.`);
    } catch {
      setError("Billedlogin kunne ikke slås til. Kontrollér elevrelationen, og prøv igen.");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Vil du fjerne billedlogin for ${studentName}?`)) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setStatus(await removeChildPictureLogin(studentId));
      setNotice(`Billedlogin er fjernet for ${studentName}.`);
    } catch {
      setError("Billedlogin kunne ikke fjernes. Prøv igen.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel child-picture-control" aria-labelledby={`child-picture-title-${studentId}`}>
      <div className="panel-head">
        <div>
          <h3 className="panel-title" id={`child-picture-title-${studentId}`}>Billedlogin til børn</h3>
          <p className="panel-hint">Du slår kun funktionen til. Eleven vælger selv billedrækkefølgen, så du ikke kender adgangskoden.</p>
        </div>
        <span className="mini-tag">{status?.enabled ? status.configured ? "Aktivt" : "Venter på elev" : "Ikke aktivt"}</span>
      </div>
      {loading ? <p className="task-desc" role="status">Henter billedlogin-status…</p> : (
        <div className="head-actions">
          {status && !status.enabled && <button className="primary-small" type="button" disabled={busy} onClick={() => void activate()}>{busy ? "Aktivér…" : "Slå billedlogin til"}</button>}
          {status?.enabled && <button className="text-link" type="button" disabled={busy} onClick={() => void remove()}>Fjern billedlogin</button>}
        </div>
      )}
      {error && <p className="task-desc" role="alert">{error} <button className="text-link" type="button" onClick={() => void load()}>Prøv igen</button></p>}
      {notice && <p className="task-desc" role="status">{notice}</p>}
    </section>
  );
}
