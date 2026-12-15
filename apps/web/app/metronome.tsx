"use client";

import { useEffect, useRef, useState } from "react";

export const MIN_BPM = 40;
export const MAX_BPM = 208;

/** Ren logik, så den kan testes uden Web Audio. */
export function secondsPerBeat(bpm: number): number {
  return 60 / bpm;
}

/** Første slag i en takt er accent (beatsPerBar 4 som standard). */
export function isAccent(beatIndex: number, beatsPerBar = 4): boolean {
  return beatIndex % beatsPerBar === 0;
}

type AudioContextCtor = new () => AudioContext;

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export default function Metronome({ defaultBpm = 72, label = "Metronom" }: { defaultBpm?: number; label?: string }) {
  const [bpm, setBpm] = useState(defaultBpm);
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState<number | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const nextBeatTimeRef = useRef(0);
  const beatIndexRef = useRef(0);
  const bpmRef = useRef(bpm);
  const beatFlashRef = useRef<number | null>(null);

  bpmRef.current = bpm;

  const stop = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (beatFlashRef.current !== null) {
      window.clearTimeout(beatFlashRef.current);
      beatFlashRef.current = null;
    }
    void contextRef.current?.close().catch(() => undefined);
    contextRef.current = null;
    setRunning(false);
    setBeat(null);
  };

  useEffect(() => stop, []);

  const start = () => {
    const Ctor = audioContextCtor();
    if (!Ctor) {
      setBeat(null);
      setRunning(false);
      return;
    }
    const context = new Ctor();
    contextRef.current = context;
    beatIndexRef.current = 0;
    nextBeatTimeRef.current = context.currentTime + 0.1;
    setRunning(true);

    const scheduleAheadSeconds = 0.15;
    timerRef.current = window.setInterval(() => {
      const ctx = contextRef.current;
      if (!ctx) return;
      const spb = secondsPerBeat(bpmRef.current);
      while (nextBeatTimeRef.current < ctx.currentTime + scheduleAheadSeconds) {
        const time = nextBeatTimeRef.current;
        const index = beatIndexRef.current;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.value = isAccent(index) ? 1200 : 800;
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(isAccent(index) ? 0.5 : 0.3, time + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.08);
        osc.connect(gain).connect(ctx.destination);
        osc.start(time);
        osc.stop(time + 0.1);
        const delay = Math.max(0, (time - ctx.currentTime) * 1000);
        beatFlashRef.current = window.setTimeout(() => setBeat(index), delay);
        nextBeatTimeRef.current = time + spb;
        beatIndexRef.current = index + 1;
      }
    }, 25);
  };

  return (
    <div data-testid="metronome" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <span className="task-desc" style={{ margin: 0 }}>{label}</span>
      <button
        className="primary-small"
        onClick={() => (running ? stop() : start())}
        aria-pressed={running}
      >
        {running ? "Stop" : "Start"}
      </button>
      <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <input
          type="number"
          min={MIN_BPM}
          max={MAX_BPM}
          value={bpm}
          onChange={(event) => {
            const parsed = Number(event.target.value);
            if (Number.isFinite(parsed)) setBpm(Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(parsed))));
          }}
          style={{ width: 64 }}
        />
        <span className="task-desc" style={{ margin: 0 }}>BPM</span>
      </label>
      {[60, 72, 90, 120].map((preset) => (
        <button key={preset} className="text-link" onClick={() => setBpm(preset)}>
          {preset}
        </button>
      ))}
      <span
        aria-hidden
        style={{
          width: 14,
          height: 14,
          borderRadius: "50%",
          background: beat !== null && isAccent(beat) ? "#2563eb" : beat !== null ? "#93b6e8" : "#e3e8e2",
          transition: "background 60ms",
        }}
      />
    </div>
  );
}
