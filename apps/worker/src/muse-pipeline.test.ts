import assert from "node:assert/strict";
import test from "node:test";
import { isTemporaryFailure } from "./errors.js";
import { createMusePipelineEngine } from "./muse-pipeline.js";
import type { BridgeScoreSnapshot } from "./bridge-client.js";

const snapshot: BridgeScoreSnapshot = {
  schema: "pil.analysis-score-snapshot",
  version: 1,
  jobId: "job-1",
  basePieceVersionId: "piece-version-1",
  studentScoreLayerRevisionId: "student-revision-1",
  studentLayerRevision: 2,
  studentLayerContent: { schema: "pil.score-layer-content", version: 1, entries: [] },
  measures: [{
    id: "measure-1-1", partId: "P1", index: 1, sourceNumber: "1",
    duration: { numerator: 4, denominator: 1 }, staffIds: ["staff-1-1"],
    voiceIds: ["voice-1-1-1"], noteCount: 2,
  }],
  baseScoreEvents: [
    {
      id: "event-1-1-1", partId: "P1", measureId: "measure-1-1",
      staffId: "staff-1-1", voiceId: "voice-1-1-1",
      onset: { numerator: 0, denominator: 1 }, duration: { numerator: 1, denominator: 1 },
      pitch: { step: "C", alter: 0, octave: 4 }, effectivePitch: { step: "C", alter: 0, octave: 4 },
      isRest: false, isGrace: false, isChordTone: false, tieStart: false, tieStop: false,
    },
    {
      id: "event-1-1-2", partId: "P1", measureId: "measure-1-1",
      staffId: "staff-1-1", voiceId: "voice-1-1-1",
      onset: { numerator: 1, denominator: 1 }, duration: { numerator: 1, denominator: 1 },
      pitch: { step: "D", alter: 0, octave: 4 }, effectivePitch: { step: "D", alter: 0, octave: 4 },
      isRest: false, isGrace: false, isChordTone: false, tieStart: false, tieStop: false,
    },
  ],
};

const transcription = {
  schema: "pil.transkun-performance-midi",
  version: 1,
  timeUnit: "seconds",
  pitchConvention: "midi-note-number",
  confidence: null,
  confidenceStatus: "not-provided-by-transkun-checkpoint",
  events: [
    { eventId: "transkun:0:0", instrumentIndex: 0, pitch: 60, velocity: 80, startSeconds: 0, endSeconds: 0.4 },
    { eventId: "transkun:0:1", instrumentIndex: 0, pitch: 62, velocity: 80, startSeconds: 0.5, endSeconds: 0.9 },
  ],
  controlChanges: [],
};

function pm2s(ids: string[]) {
  return {
    schema: "pil.pm2s-performance-context",
    version: 1,
    source: "PM2S-ONNX",
    events: ids.map((eventId, sequenceIndex) => ({ eventId, sequenceIndex, beatProbability: 0.8 })),
    beatGrid: {
      status: "AVAILABLE",
      reason: null,
      beatTimesSeconds: [0, 0.5, 1],
      beatAnchors: [],
      downbeatTimesSeconds: [],
      downbeatAnchors: [],
    },
  };
}

function webmAudio(): Buffer {
  return Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0x00, 0x00, 0x00]);
}

test("pipeline preserves raw Transkun timing across PM2S reordering and abstains without note confidence", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fetchImpl = (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith("/v1/transcribe")) {
      const form = init?.body as FormData;
      const audio = form.get("audio") as File;
      assert.equal(audio.name, "performance-audio.webm");
      return new Response(JSON.stringify(transcription), {
        status: 200, headers: { "content-type": "application/json" },
      });
    }
    const body = JSON.parse(String(init?.body)) as typeof transcription;
    // PM2S receives the original seconds and event records, not quantized replacements.
    assert.deepEqual(body.events, transcription.events);
    // PM2S may order its context by its own sequence; IDs must still map bijectively.
    return new Response(JSON.stringify(pm2s(body.events.map((event) => event.eventId).reverse())), {
      status: 200, headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  const engine = createMusePipelineEngine({
    transkunUrl: "http://transkun",
    pm2sUrl: "http://pm2s",
    runtimeApiKey: "test-runtime-key",
    fetchImpl,
  });
  const observations = await engine.analyze({ audio: webmAudio(), scoreSnapshot: snapshot });
  assert.deepEqual(observations, []);
  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.url, "http://transkun/v1/transcribe");
  assert.equal(calls[1]?.url, "http://pm2s/v1/context");
  assert.equal((calls[0]?.init?.headers as Record<string, string>)["x-api-key"], "test-runtime-key");
  assert.equal((calls[1]?.init?.headers as Record<string, string>)["x-api-key"], "test-runtime-key");
});

test("pipeline abstains when PM2S cannot construct a beat grid", async () => {
  let calls = 0;
  const fetchImpl = (async (url: RequestInfo | URL) => {
    calls += 1;
    if (String(url).endsWith("/v1/transcribe")) {
      return new Response(JSON.stringify(transcription), { status: 200 });
    }
    return new Response(JSON.stringify({
      ...pm2s(["transkun:0:0", "transkun:0:1"]),
      beatGrid: { status: "ABSTAINED", reason: "INSUFFICIENT_BEAT_ANCHORS", beatTimesSeconds: [] },
    }), { status: 200 });
  }) as typeof fetch;
  const engine = createMusePipelineEngine({
    transkunUrl: "http://transkun", pm2sUrl: "http://pm2s", runtimeApiKey: "test-runtime-key", fetchImpl,
  });
  assert.deepEqual(await engine.analyze({ audio: webmAudio(), scoreSnapshot: snapshot }), []);
  assert.equal(calls, 2);
});

test("pipeline rejects a PM2S event mapping that loses or duplicates Transkun IDs", async () => {
  const fetchImpl = (async (url: RequestInfo | URL) => {
    if (String(url).endsWith("/v1/transcribe")) {
      return new Response(JSON.stringify(transcription), { status: 200 });
    }
    return new Response(JSON.stringify(pm2s(["transkun:0:0", "transkun:0:0"])), { status: 200 });
  }) as typeof fetch;
  const engine = createMusePipelineEngine({
    transkunUrl: "http://transkun", pm2sUrl: "http://pm2s", runtimeApiKey: "test-runtime-key", fetchImpl,
  });
  await assert.rejects(
    engine.analyze({ audio: webmAudio(), scoreSnapshot: snapshot }),
    /eventId-mapping/,
  );
});


test("pipeline afbryder Transkun-kald ved timeout", async () => {
  const fetchImpl = (async (_url: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) {
        reject(new Error("Transkun request mangler AbortSignal."));
        return;
      }
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      // AbortSignal.timeout uses an unref'ed timer in Node; keep this fake request
      // alive until the timeout fires so node:test does not cancel the pending test.
      const keepAlive = setTimeout(() => reject(new Error("Timeout signal blev ikke udløst.")), 1_000);
      signal.addEventListener("abort", () => {
        clearTimeout(keepAlive);
        reject(signal.reason);
      }, { once: true });
    })) as typeof fetch;
  const engine = createMusePipelineEngine({
    transkunUrl: "http://transkun",
    pm2sUrl: "http://pm2s",
    runtimeApiKey: "test-runtime-key",
    timeoutMs: 20,
    fetchImpl,
  });
  await assert.rejects(
    engine.analyze({ audio: webmAudio(), scoreSnapshot: snapshot }),
    (error: unknown) => {
      assert.ok(isTemporaryFailure(error), "timeout skal klassificeres som midlertidig fejl");
      return error instanceof Error && error.name === "TimeoutError";
    },
  );
});

test("pipeline afbryder PM2S-kald ved timeout", async () => {
  const fetchImpl = (async (url: RequestInfo | URL, init?: RequestInit) => {
    if (String(url).endsWith("/v1/transcribe")) {
      return new Response(JSON.stringify(transcription), { status: 200 });
    }
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal;
      if (!signal) {
        reject(new Error("PM2S request mangler AbortSignal."));
        return;
      }
      if (signal.aborted) {
        reject(signal.reason);
        return;
      }
      // AbortSignal.timeout uses an unref'ed timer in Node; keep this fake request
      // alive until the timeout fires so node:test does not cancel the pending test.
      const keepAlive = setTimeout(() => reject(new Error("Timeout signal blev ikke udløst.")), 1_000);
      signal.addEventListener("abort", () => {
        clearTimeout(keepAlive);
        reject(signal.reason);
      }, { once: true });
    });
  }) as typeof fetch;
  const engine = createMusePipelineEngine({
    transkunUrl: "http://transkun",
    pm2sUrl: "http://pm2s",
    runtimeApiKey: "test-runtime-key",
    timeoutMs: 20,
    fetchImpl,
  });
  await assert.rejects(
    engine.analyze({ audio: webmAudio(), scoreSnapshot: snapshot }),
    (error: unknown) => error instanceof Error && error.name === "TimeoutError",
  );
});


test("pipeline videresender workerens shutdown-signal og starter ikke PM2S efter afbrudt Transkun", async () => {
  const controller = new AbortController();
  let seenSignal: AbortSignal | null | undefined;
  let calls = 0;
  const engine = createMusePipelineEngine({
    transkunUrl: "http://transkun",
    pm2sUrl: "http://pm2s",
    runtimeApiKey: "test-runtime-key",
    fetchImpl: (async (_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        calls += 1;
        seenSignal = init?.signal;
        if (!seenSignal) return reject(new Error("Transkun request mangler AbortSignal."));
        seenSignal.addEventListener("abort", () => reject(seenSignal?.reason), { once: true });
      })) as typeof fetch,
  });
  const pending = engine.analyze({ audio: webmAudio(), scoreSnapshot: snapshot, signal: controller.signal });
  controller.abort(new DOMException("Worker shutdown", "AbortError"));
  await assert.rejects(pending, (error: unknown) => error instanceof Error && error.name === "AbortError");
  assert.equal(calls, 1);
  assert.equal(seenSignal?.aborted, true);
});
