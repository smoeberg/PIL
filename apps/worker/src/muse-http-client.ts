import type { MuseEngine, MuseObservation } from "./worker.js";
import type { BridgeScoreSnapshot } from "./bridge-client.js";
import { HttpRequestError } from "./errors.js";

export type MuseHttpEngineOptions = {
  baseUrl: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseObservations(value: unknown): MuseObservation[] {
  if (!Array.isArray(value)) throw new Error("Muse runtime returnerede ikke en observationsliste.");
  return value.map((item, index) => {
    if (!isRecord(item) || typeof item.kind !== "string" || item.kind.trim().length === 0) {
      throw new Error(`Muse-observation ${index} mangler et gyldigt kind.`);
    }
    if (item.confidence !== undefined &&
        (typeof item.confidence !== "number" || !Number.isFinite(item.confidence) ||
         item.confidence < 0 || item.confidence > 1)) {
      throw new Error(`Muse-observation ${index} har ugyldig confidence.`);
    }
    if (item.anchor !== undefined && !isRecord(item.anchor)) {
      throw new Error(`Muse-observation ${index} har ugyldigt anchor.`);
    }
    if (item.payload !== undefined && !isRecord(item.payload)) {
      throw new Error(`Muse-observation ${index} har ugyldigt payload.`);
    }
    return {
      kind: item.kind,
      ...(item.anchor === undefined ? {} : { anchor: item.anchor }),
      ...(item.confidence === undefined ? {} : { confidence: item.confidence as number }),
      ...(item.payload === undefined ? {} : { payload: item.payload }),
    };
  });
}

/** HTTP boundary to the separately packaged Python Muse runtime. */
export function createMuseHttpEngine(options: MuseHttpEngineOptions): MuseEngine {
  const baseUrl = options.baseUrl.replace(/\/$/, "");
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15 * 60 * 1000;

  return {
    async analyze(input: { audio: Buffer; scoreSnapshot: BridgeScoreSnapshot; signal?: AbortSignal }) {
      if (input.audio.byteLength === 0 || input.audio.byteLength > MAX_AUDIO_BYTES) {
        throw new Error("Muse runtime input audio skal være mellem 1 byte og 25 MB.");
      }
      if (input.scoreSnapshot.schema !== "pil.analysis-score-snapshot" ||
          input.scoreSnapshot.version !== 1) {
        throw new Error("Muse runtime modtog et ukendt score snapshot schema.");
      }

      const form = new FormData();
      form.set("audio", new Blob([new Uint8Array(input.audio)]), "performance-audio");
      form.set("score_snapshot", JSON.stringify(input.scoreSnapshot));

      const signal = input.signal
        ? AbortSignal.any([input.signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs);
      const response = await fetchImpl(`${baseUrl}/v1/analyze`, {
        method: "POST",
        body: form,
        signal,
      });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 1000);
        throw new HttpRequestError(`Muse runtime svarede HTTP ${response.status}: ${detail}`, response.status);
      }
      const result: unknown = await response.json();
      if (!isRecord(result) || result.schema !== "pil.muse-observations" || result.version !== 1) {
        throw new Error("Muse runtime returnerede et ukendt response schema.");
      }
      return parseObservations(result.observations);
    },
  };
}
