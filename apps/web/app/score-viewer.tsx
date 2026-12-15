"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, fetchScore, fetchScoreStructure } from "../lib/auth";
import { midiFromFrequency, type AnchoredNote } from "./piano-keyboard";
import { notesFromEvents, type ScoreStructure } from "./score-events";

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
  /** Kaldes efter rendering med de taster, passagerne indeholder (til tastaturvisning). */
  onAnchoredNotes?: (notes: AnchoredNote[]) => void;
};

type GraphicalNoteLike = {
  Pitch?: { frequency?: number };
};

type GraphicalStaffEntryLike = {
  graphicalVoiceEntries?: { notes?: GraphicalNoteLike[] }[];
};

type GraphicalMeasureLike = {
  parentSourceMeasure?: { measureListIndex?: number };
  PositionAndShape?: {
    AbsolutePosition?: { x: number; y: number };
    Size?: { width: number; height: number };
  };
  staffEntries?: GraphicalStaffEntryLike[];
};

/**
 * Udtrækker tonerne i de fremhævede takter fra OSMD's grafiske model.
 * Staff 0 anses som højre hånd, staff 1 som venstre (sædvanlig klaver-
 * konvention i 2-systemer). Defensivt: manglende pitch springes over.
 */
export function collectAnchoredNotes(
  instance: { GraphicSheet?: { MeasureList?: GraphicalMeasureLike[][] } },
  measureIndexes: number[],
): AnchoredNote[] {
  const measureList = instance.GraphicSheet?.MeasureList;
  if (!Array.isArray(measureList)) return [];
  const seen = new Set<string>();
  const notes: AnchoredNote[] = [];
  for (const index of measureIndexes) {
    const staffMeasures = measureList[index];
    if (!Array.isArray(staffMeasures)) continue;
    staffMeasures.forEach((measure, staffIndex) => {
      if (!measure?.staffEntries) return;
      const hand = staffIndex === 0 ? "R" : staffIndex === 1 ? "L" : undefined;
      for (const staffEntry of measure.staffEntries) {
        for (const voiceEntry of staffEntry.graphicalVoiceEntries ?? []) {
          for (const note of voiceEntry.notes ?? []) {
            const frequency = note.Pitch?.frequency;
            if (typeof frequency !== "number") continue;
            const midi = midiFromFrequency(frequency);
            if (!Number.isInteger(midi)) continue;
            const key = `${midi}:${hand ?? ""}`;
            if (seen.has(key)) continue;
            seen.add(key);
            notes.push({ midi, hand });
          }
        }
      }
    });
  }
  return notes;
}

/**
 * ADR 0003: Ankre er musikalske koordinater (measureId + rationel offset),
 * aldrig pixels. Fremhævningen her oversætter ankerets takter til nodebilledet
 * efter rendering; selve ankret i databasen ændres ikke.
 */
/** Samme udtræk som anchoredMeasureIndexes, men med de fulde measureId-ankre fra ADR 0003. */
function anchoredMeasureIds(anchors: AnchorLike[], pieceVersionId: string): string[] {
  const ids = new Set<string>();
  for (const anchor of anchors) {
    if (!anchor?.selection) continue;
    if (anchor.pieceVersionId && anchor.pieceVersionId !== pieceVersionId) continue;
    for (const position of [anchor.selection.start, anchor.selection.end]) {
      if (typeof position?.measureId === "string" && /^measure-\d+-\d+$/.test(position.measureId)) {
        ids.add(position.measureId);
      }
    }
  }
  return [...ids];
}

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

export default function ScoreViewer({ pieceVersionId, title, anchors = [], onAnchoredNotes }: ScoreViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onAnchoredNotesRef = useRef(onAnchoredNotes);
  onAnchoredNotesRef.current = onAnchoredNotes;
  const lastNotesSignatureRef = useRef("");
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let osmdInstance: { load: (data: Blob) => Promise<unknown>; render: () => unknown; clear: () => unknown } | null = null;

    (async () => {
      setStatus("loading");
      setError(null);
      try {
        // Score-events (#72) er den primære kilde til tastaturets noter; den
        // grafiske model bruges som fallback for aldre nodeversioner uden
        // persistet struktur. Strukturfejl er kosmetiske og må aldrig skjule noden.
        const [score, structure] = await Promise.all([
          fetchScore(pieceVersionId),
          fetchScoreStructure(pieceVersionId).catch(() => null as ScoreStructure | null),
        ]);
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
        if (onAnchoredNotesRef.current) {
          try {
            const measureIds = anchoredMeasureIds(anchors, pieceVersionId);
            let collected: AnchoredNote[] =
              structure?.events?.length && measureIds.length > 0
                ? notesFromEvents(structure.events, measureIds)
                : [];
            if (collected.length === 0) {
              collected = collectAnchoredNotes(instance as unknown as Parameters<typeof collectAnchoredNotes>[0], measureIndexes);
            }
            const signature = collected.map((note) => `${note.midi}:${note.hand ?? ""}`).join(",");
            if (signature !== lastNotesSignatureRef.current) {
              lastNotesSignatureRef.current = signature;
              onAnchoredNotesRef.current(collected);
            }
          } catch {
            // Tastaturdata er kosmetiske – visningsfejl må aldrig skjule noden.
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
