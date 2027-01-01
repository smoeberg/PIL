import { alignCurrentStudentScore } from "@pil/music-analysis";
import type { MuseEngine } from "./worker.js";
import type { BridgeScoreSnapshot } from "./bridge-client.js";
import { HttpRequestError } from "./errors.js";

type TranskunEvent = {
  eventId: string;
  instrumentIndex: number;
  pitch: number;
  velocity: number;
  startSeconds: number;
  endSeconds: number;
};

type TranskunResult = {
  schema: "pil.transkun-performance-midi";
  version: 1;
  timeUnit: "seconds";
  events: TranskunEvent[];
  [key: string]: unknown;
};

type BeatGrid = {
  status: "AVAILABLE" | "ABSTAINED";
  beatTimesSeconds: number[];
};

export type MusePipelineOptions = {
  transkunUrl: string;
  pm2sUrl: string;
  runtimeApiKey: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseTranskun(value: unknown): TranskunResult {
  if (!isRecord(value) || value.schema !== "pil.transkun-performance-midi" ||
      value.version !== 1 || value.timeUnit !== "seconds" || !Array.isArray(value.events)) {
    throw new Error("Transkun returnerede et ukendt performance-MIDI schema.");
  }
  const ids = new Set<string>();
  const events = value.events.map((item, index) => {
    if (!isRecord(item) || typeof item.eventId !== "string" || !item.eventId ||
        ids.has(item.eventId) || !Number.isInteger(item.instrumentIndex) ||
        !Number.isInteger(item.pitch) || (item.pitch as number) < 0 || (item.pitch as number) > 127 ||
        !Number.isInteger(item.velocity) || (item.velocity as number) < 0 || (item.velocity as number) > 127 ||
        typeof item.startSeconds !== "number" || !Number.isFinite(item.startSeconds) || item.startSeconds < 0 ||
        typeof item.endSeconds !== "number" || !Number.isFinite(item.endSeconds) ||
        item.endSeconds <= item.startSeconds) {
      throw new Error(`Transkun-event ${index} er ugyldig eller har et duplikeret eventId.`);
    }
    ids.add(item.eventId);
    return item as unknown as TranskunEvent;
  });
  return { ...value, events } as TranskunResult;
}

function parsePm2s(value: unknown, expectedIds: string[]): BeatGrid {
  if (!isRecord(value) || value.schema !== "pil.pm2s-performance-context" ||
      value.version !== 1 || !Array.isArray(value.events) || !isRecord(value.beatGrid)) {
    throw new Error("PM2S returnerede et ukendt performance-context schema.");
  }
  const returnedIds = value.events.map((event) =>
    isRecord(event) && typeof event.eventId === "string" ? event.eventId : null);
  if (returnedIds.some((id) => id === null) ||
      returnedIds.length !== expectedIds.length ||
      new Set(returnedIds).size !== expectedIds.length ||
      expectedIds.some((id) => !returnedIds.includes(id))) {
    throw new Error("PM2S bevarede ikke Transkun-eventernes entydige eventId-mapping.");
  }
  const grid = value.beatGrid;
  if (grid.status === "ABSTAINED") return { status: "ABSTAINED", beatTimesSeconds: [] };
  if (grid.status !== "AVAILABLE" || !Array.isArray(grid.beatTimesSeconds) ||
      grid.beatTimesSeconds.length < 2 ||
      grid.beatTimesSeconds.some((time) => typeof time !== "number" || !Number.isFinite(time) || time < 0) ||
      grid.beatTimesSeconds.some((time, index, values) => index > 0 && time <= values[index - 1]!)) {
    throw new Error("PM2S beat-grid er ugyldig.");
  }
  return { status: "AVAILABLE", beatTimesSeconds: grid.beatTimesSeconds as number[] };
}

function secondsToBeat(seconds: number, grid: number[]): number {
  let index = 0;
  while (index < grid.length - 2 && seconds > grid[index + 1]!) index += 1;
  const interval = grid[index + 1]! - grid[index]!;
  return index + (seconds - grid[index]!) / interval;
}

function audioExtension(audio: Buffer): string {
  if (audio.length >= 12 && audio.toString("ascii", 0, 4) === "RIFF" &&
      audio.toString("ascii", 8, 12) === "WAVE") return ".wav";
  if (audio.length >= 4 && audio.toString("ascii", 0, 4) === "fLaC") return ".flac";
  if (audio.length >= 4 && audio.toString("ascii", 0, 4) === "OggS") return ".ogg";
  if (audio.length >= 4 && audio.toString("hex", 0, 4) === "1a45dfa3") return ".webm";
  if (audio.length >= 3 && audio.toString("ascii", 0, 3) === "ID3") return ".mp3";
  if (audio.length >= 2 && audio[0] === 0xff && (audio[1]! & 0xe0) === 0xe0) return ".mp3";
  if (audio.length >= 8 && audio.toString("ascii", 4, 8) === "ftyp") return ".m4a";
  throw new Error("Lydformatet kan ikke genkendes sikkert af Muse pipeline.");
}

function rational(value: number): { numerator: number; denominator: number } {
  const numerator = Math.round(value * 10000);
  return { numerator, denominator: 10000 };
}

/**
 * Runs the two isolated inference services and the shared score comparator.
 * PM2S supplies timing context only; Transkun seconds remain the source events.
 * Transkun V2 supplies no calibrated note confidence, so the shared comparator
 * must abstain and this engine intentionally emits no musical observations.
 */
export function createMusePipelineEngine(options: MusePipelineOptions): MuseEngine {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15 * 60 * 1000;
  const transkunUrl = options.transkunUrl.replace(/\/$/, "");
  const pm2sUrl = options.pm2sUrl.replace(/\/$/, "");

  return {
    async analyze(input: { audio: Buffer; scoreSnapshot: BridgeScoreSnapshot; signal?: AbortSignal }) {
      if (input.audio.byteLength === 0 || input.audio.byteLength > 25 * 1024 * 1024) {
        throw new Error("Muse pipeline input audio skal være mellem 1 byte og 25 MB.");
      }
      const form = new FormData();
      form.set("audio", new Blob([new Uint8Array(input.audio)]), `performance-audio${audioExtension(input.audio)}`);
      const transcriptionSignal = input.signal
        ? AbortSignal.any([input.signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs);
      const transcriptionResponse = await fetchImpl(`${transkunUrl}/v1/transcribe`, {
        method: "POST",
        headers: { "x-api-key": options.runtimeApiKey },
        body: form,
        signal: transcriptionSignal,
      });
      if (!transcriptionResponse.ok) {
        throw new HttpRequestError(`Transkun runtime svarede HTTP ${transcriptionResponse.status}.`, transcriptionResponse.status);
      }
      const transcription = parseTranskun(await transcriptionResponse.json());
      if (transcription.events.length < 2) return [];

      if (input.signal?.aborted) {
        throw input.signal.reason instanceof Error ? input.signal.reason : new DOMException("Worker shutdown", "AbortError");
      }
      const contextSignal = input.signal
        ? AbortSignal.any([input.signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs);
      const contextResponse = await fetchImpl(`${pm2sUrl}/v1/context`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": options.runtimeApiKey },
        body: JSON.stringify(transcription),
        signal: contextSignal,
      });
      if (!contextResponse.ok) {
        throw new HttpRequestError(`PM2S runtime svarede HTTP ${contextResponse.status}.`, contextResponse.status);
      }
      const context = parsePm2s(await contextResponse.json(), transcription.events.map((event) => event.eventId));
      if (context.status !== "AVAILABLE") return [];

      const scoreEvents = input.scoreSnapshot.baseScoreEvents as {
        id: string; partId: string; staffId: string; voiceId: string;
        isRest: boolean; isGrace: boolean; effectivePitch: unknown;
      }[];
      const voices = new Map<string, { partId: string; staffId: string; voiceId: string }>();
      for (const event of scoreEvents) {
        if (event.isRest || event.isGrace || !event.effectivePitch) continue;
        const key = `${event.partId}\u0000${event.staffId}\u0000${event.voiceId}`;
        voices.set(key, { partId: event.partId, staffId: event.staffId, voiceId: event.voiceId });
      }
      // The first comparator is intentionally limited to one unambiguous score voice.
      if (voices.size !== 1) return [];
      const voice = [...voices.values()][0]!;
      const firstPerformanceBeat = secondsToBeat(
        Math.min(...transcription.events.map((event) => event.startSeconds)),
        context.beatTimesSeconds,
      );
      const performanceEvents = transcription.events.map((event) => ({
        id: event.eventId,
        onset: rational(secondsToBeat(event.startSeconds, context.beatTimesSeconds) - firstPerformanceBeat),
        duration: rational(
          secondsToBeat(event.endSeconds, context.beatTimesSeconds) -
          secondsToBeat(event.startSeconds, context.beatTimesSeconds),
        ),
        midiPitch: event.pitch,
        confidence: null,
      }));
      const alignment = alignCurrentStudentScore({
        basePieceVersionId: input.scoreSnapshot.basePieceVersionId,
        studentLayerRevision: input.scoreSnapshot.studentLayerRevision,
        studentLayerContent: input.scoreSnapshot.studentLayerContent as never,
        measures: input.scoreSnapshot.measures as never,
        baseScoreEvents: input.scoreSnapshot.baseScoreEvents as never,
        performanceEvents,
        ...voice,
      });
      if (alignment.alignment.status !== "ABSTAINED") {
        throw new Error("Alignment producerede et resultat trods manglende Transkun-confidence.");
      }
      return [];
    },
  };
}
