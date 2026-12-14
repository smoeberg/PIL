"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, fetchScore } from "../lib/auth";

type AnchorLike = {
  pieceVersionId?: string;
  selection?: {
    type?: string;
    start?: { measureId?: string };
    end?: { measureId?: string };
  };
};

type ScoreViewerProps = {
  pieceVersionId: string;
  title: string;
  anchors?: AnchorLike[];
};

type GraphicalMeasureLike = {
  parentSourceMeasure?: { measureListIndex?: number };
  PositionAndShape?: {
    AbsolutePosition?: { x: number; y: number };
    Size?: { width: number; height: number };
  };
};

/**
 * ADR 0003: Ankre er musikalske koordinater (measureId + rationel offset),
 * aldrig pixels. Fremhævningen her oversætter ankerets takter til nodebilledet
 * efter rendering; selve ankret i databasen ændres ikke.
 */
function anchoredMeasureIndexes(anchors: AnchorLike[], pieceVersionId: string): number[] {
  const indexes = new Set<number>();
  for (const anchor of anchors) {
    if (!anchor?.selection) continue;
    if (anchor.pieceVersionId && anchor.pieceVersionId !== pieceVersionId) continue;
    const positions = [anchor.selection.start, anchor.selection.end];
    for (const position of positions) {
      const measureId = position?.measureId;
      if (typeof measureId !== "string") continue;
      const match = /^measure-\d+-(\d+)$/.exec(measureId);
      if (match) indexes.add(Number(match[1]));
    }
  }
  return [...indexes].sort((a, b) => a - b);
}

function drawMeasureHighlights(
  instance: { GraphicSheet?: { MeasureList?: GraphicalMeasureLike[][] }; Zoom?: number },
  container: HTMLElement,
  measureIndexes: number[],
): void {
  const measureList = instance.GraphicSheet?.MeasureList;
  if (!Array.isArray(measureList)) return;
  const zoom = instance.Zoom ?? 1;
  const layer = document.createElement("div");
  layer.style.position = "absolute";
  layer.style.inset = "0";
  let drawn = 0;
  for (const index of measureIndexes) {
    const staffMeasures = measureList[index];
    if (!Array.isArray(staffMeasures)) continue;
    for (const measure of staffMeasures) {
      if (!measure || measure.parentSourceMeasure?.measureListIndex !== index) continue;
      const box = measure.PositionAndShape;
      if (!box?.AbsolutePosition || !box?.Size) continue;
      const rect = document.createElement("div");
      rect.style.position = "absolute";
      rect.style.left = `${box.AbsolutePosition.x * 10 * zoom}px`;
      rect.style.top = `${box.AbsolutePosition.y * 10 * zoom}px`;
      rect.style.width = `${box.Size.width * 10 * zoom}px`;
      rect.style.height = `${box.Size.height * 10 * zoom}px`;
      rect.style.background = "rgba(37, 99, 235, 0.14)";
      rect.style.borderRadius = "4px";
      rect.style.pointerEvents = "none";
      layer.appendChild(rect);
      drawn += 1;
    }
  }
  if (drawn > 0) {
    container.appendChild(layer);
  }
}

export default function ScoreViewer({ pieceVersionId, title, anchors = [] }: ScoreViewerProps) {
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
        const osmd = await import("opensheetmusicdisplay");
        if (cancelled || !containerRef.current) return;
        const instance = new osmd.OpenSheetMusicDisplay(containerRef.current);
        osmdInstance = instance as unknown as typeof osmdInstance;
        await instance.load(score);
        if (cancelled) return;
        instance.render();
        const measureIndexes = anchoredMeasureIndexes(anchors, pieceVersionId);
        if (measureIndexes.length > 0 && containerRef.current) {
          try {
            drawMeasureHighlights(
              instance as unknown as Parameters<typeof drawMeasureHighlights>[0],
              containerRef.current,
              measureIndexes,
            );
          } catch {
            // Fremhævning er kosmetisk – visningsfejl må aldrig skjule noden.
          }
        }
        if (cancelled) return;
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
  }, [pieceVersionId, anchors]);

  return (
    <div className="score-viewer">
      <p>{title}</p>
      {status === "loading" && <p>Indlæser noder…</p>}
      {status === "error" && <p role="alert">{error}</p>}
      <div ref={containerRef} style={{ width: "100%", overflowX: "auto", position: "relative" }} />
    </div>
  );
}
