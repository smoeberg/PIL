"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, fetchScore } from "../lib/auth";

type ScoreViewerProps = {
  pieceVersionId: string;
  title: string;
};

/**
 * Nodevisning med OpenSheetMusicDisplay (ADR 0003): viser den uploadede
 * MusicXML/MXL-fil for en nodeversion. Passageankre må aldrig afhænge af
 * visningens pixels eller zoom – her vises blot noden; valg af passage
 * kobles på den normaliserede struktur (measureId), ikke skærmen.
 */
export default function ScoreViewer({ pieceVersionId, title }: ScoreViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let osmdInstance: { load: (data: Blob) => Promise<unknown>; render: () => unknown; clear: () => unknown } | null = null;

    (async () => {
      setStatus("loading");
      setError(null);
      try {
        const score = await fetchScore(pieceVersionId);
        if (cancelled) return;
        const { OpenSheetMusicDisplay } = await import("opensheetmusicdisplay");
        if (cancelled || !containerRef.current) return;
        const instance = new OpenSheetMusicDisplay(containerRef.current);
        osmdInstance = instance as unknown as typeof osmdInstance;
        await instance.load(score);
        if (cancelled) return;
        instance.render();
        setStatus("ready");
      } catch (err) {
        if (cancelled) return;
        setStatus("error");
        setError(err instanceof ApiError ? err.message : "Noderne kunne ikke vises.");
      }
    })();

    return () => {
      cancelled = true;
      void osmdInstance;
      if (containerRef.current) containerRef.current.innerHTML = "";
    };
  }, [pieceVersionId]);

  return (
    <div className="score-viewer">
      <p>{title}</p>
      {status === "loading" && <p>Indlæser noder…</p>}
      {status === "error" && <p role="alert">{error}</p>}
      <div ref={containerRef} style={{ width: "100%", overflowX: "auto" }} />
    </div>
  );
}
