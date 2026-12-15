"use client";

import { useMemo } from "react";

export type AnchoredNote = { midi: number; hand?: "L" | "R" };

const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);
const WHITE_PITCH_CLASSES = new Set([0, 2, 4, 5, 7, 9, 11]);
const LOWEST_KEY = 24; // C1
const HIGHEST_KEY = 108; // C8
const MIN_SPAN = 24; // mindst to oktaver, så begyndere altid ser sammenhængen

/**
 * ADR 0003: tasterne udledes af musikalske koordinater (pitch/oktav fra
 * nodebilledet), aldrig af skærmpositioner. Frekvensen fra OSMD oversættes
 * til MIDI, så tastaturet kan bruges uafhængigt af rendereren.
 */
export function midiFromFrequency(frequency: number): number {
  if (!Number.isFinite(frequency) || frequency <= 0) return Number.NaN;
  return Math.round(69 + 12 * Math.log2(frequency / 440));
}

export function isBlackKey(midi: number): boolean {
  return BLACK_PITCH_CLASSES.has(((midi % 12) + 12) % 12);
}

/** Udvider det forekommende tonemateriale til hele oktaver med mindst MIN_SPAN taster. */
export function keyRange(midis: number[]): { from: number; to: number } {
  const valid = midis.filter((midi) => Number.isInteger(midi) && midi >= LOWEST_KEY && midi <= HIGHEST_KEY);
  if (valid.length === 0) return { from: 48, to: 48 + MIN_SPAN }; // C3–C5 som standard
  const lowest = Math.min(...valid);
  const highest = Math.max(...valid);
  let from = lowest - (lowest % 12);
  let to = highest + (11 - (highest % 12));
  while (to - from < MIN_SPAN && (from - 12 >= LOWEST_KEY || to + 12 <= HIGHEST_KEY)) {
    if (from - 12 >= LOWEST_KEY) {
      from -= 12;
    } else {
      to += 12;
    }
  }
  return { from, to };
}

export type KeyboardKey = { midi: number; black: boolean; left: number; width: number };

/** Hvide taster i rækkefølge med procentposition; sorte taster placeres på kanten af forrige hvide. */
export function keyboardKeys(from: number, to: number): { whites: KeyboardKey[]; blacks: KeyboardKey[] } {
  const whites: KeyboardKey[] = [];
  const blacks: KeyboardKey[] = [];
  const whiteCount = Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((midi) => !isBlackKey(midi)).length;
  const whiteWidth = 100 / whiteCount;
  let whiteIndex = -1;
  for (let midi = from; midi <= to; midi += 1) {
    if (WHITE_PITCH_CLASSES.has(((midi % 12) + 12) % 12)) {
      whiteIndex += 1;
      whites.push({ midi, black: false, left: whiteIndex * whiteWidth, width: whiteWidth });
    } else {
      blacks.push({ midi, black: true, left: (whiteIndex + 1) * whiteWidth - whiteWidth * 0.3, width: whiteWidth * 0.6 });
    }
  }
  return { whites, blacks };
}

function handColor(hand: "L" | "R" | undefined): string {
  if (hand === "L") return "#f59e0b";
  return "#2563eb";
}

export default function PianoKeyboard({ notes, title }: { notes: AnchoredNote[]; title?: string }) {
  const { from, to } = useMemo(() => keyRange(notes.map((note) => note.midi)), [notes]);
  const { whites, blacks } = useMemo(() => keyboardKeys(from, to), [from, to]);
  const active = useMemo(() => {
    const map = new Map<number, "L" | "R" | undefined>();
    for (const note of notes) {
      const existing = map.get(note.midi);
      map.set(note.midi, existing === "L" || note.hand === "L" ? "L" : (existing ?? note.hand));
    }
    return map;
  }, [notes]);

  return (
    <div data-testid="piano-keyboard" style={{ marginTop: 8 }}>
      {title && <p className="task-desc">{title}</p>}
      <div style={{ position: "relative", height: 96, borderRadius: 6, overflow: "hidden", border: "1px solid #d5ddd6", background: "#fafcf9" }}>
        {whites.map((key) => {
          const hand = active.get(key.midi);
          return (
            <div
              key={key.midi}
              style={{
                position: "absolute",
                left: `${key.left}%`,
                width: `${key.width}%`,
                top: 0,
                bottom: 0,
                background: hand ? handColor(hand) : "#ffffff",
                borderRight: "1px solid #e3e8e2",
                boxShadow: hand ? "inset 0 -6px 0 rgba(0,0,0,0.18)" : "none",
              }}
            />
          );
        })}
        {blacks.map((key) => {
          const hand = active.get(key.midi);
          return (
            <div
              key={key.midi}
              style={{
                position: "absolute",
                left: `${key.left}%`,
                width: `${key.width}%`,
                top: 0,
                height: "62%",
                background: hand ? handColor(hand) : "#26302b",
                borderRadius: "0 0 3px 3px",
              }}
            />
          );
        })}
      </div>
      {notes.length > 0 && (
        <p className="task-desc" style={{ marginTop: 6 }}>
          Blå = højre hånd, orange = venstre hånd. {active.size} taster i passagen.
        </p>
      )}
    </div>
  );
}
