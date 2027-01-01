import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { createMuseHttpEngine } from "./muse-http-client.js";
import type { BridgeScoreSnapshot } from "./bridge-client.js";

const snapshot: BridgeScoreSnapshot = {
  schema: "pil.analysis-score-snapshot",
  version: 1,
  jobId: "job-1",
  basePieceVersionId: "piece-1",
  studentScoreLayerRevisionId: "revision-1",
  studentLayerRevision: 1,
  studentLayerContent: { schema: "pil.score-layer-content", version: 1, entries: [] },
  measures: [],
  baseScoreEvents: [],
};

test("Muse HTTP client sender lyd og fastlåst score snapshot og validerer observationer", async () => {
  const server = createServer(async (request, response) => {
    assert.equal(request.method, "POST");
    assert.equal(request.url, "/v1/analyze");
    assert.match(request.headers["content-type"] ?? "", /^multipart\/form-data; boundary=/);
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks).toString("utf8");
    assert.match(body, /name="score_snapshot"/);
    assert.match(body, /"studentScoreLayerRevisionId":"revision-1"/);
    assert.match(body, /name="audio"/);
    response.writeHead(200, { "content-type": "application/json" });
    response.end(JSON.stringify({
      schema: "pil.muse-observations",
      version: 1,
      observations: [{ kind: "tempo", confidence: 0.8, payload: { bpm: 84 } }],
    }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const engine = createMuseHttpEngine({ baseUrl: `http://127.0.0.1:${address.port}` });
    const result = await engine.analyze({ audio: Buffer.from("audio"), scoreSnapshot: snapshot });
    assert.deepEqual(result, [{ kind: "tempo", confidence: 0.8, payload: { bpm: 84 } }]);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("Muse HTTP client afviser ukendt response schema og ugyldig confidence", async () => {
  const engine = createMuseHttpEngine({
    baseUrl: "http://runtime.invalid",
    fetchImpl: (async () => new Response(JSON.stringify({
      schema: "pil.muse-observations",
      version: 1,
      observations: [{ kind: "pitch", confidence: 1.5 }],
    }), { status: 200 })) as typeof fetch,
  });
  await assert.rejects(engine.analyze({ audio: Buffer.from("audio"), scoreSnapshot: snapshot }), /ugyldig confidence/);
});


test("Muse HTTP client afbryder et hængende runtime-kald ved timeout", async () => {
  const engine = createMuseHttpEngine({
    baseUrl: "http://runtime.invalid",
    timeoutMs: 20,
    fetchImpl: (async (_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        const signal = init?.signal;
        if (!signal) {
          reject(new Error("Muse request mangler AbortSignal."));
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
      })) as typeof fetch,
  });
  await assert.rejects(
    engine.analyze({ audio: Buffer.from("audio"), scoreSnapshot: snapshot }),
    (error: unknown) => error instanceof Error && error.name === "TimeoutError",
  );
});


test("Muse HTTP client videresender workerens shutdown-signal til runtime-kaldet", async () => {
  const controller = new AbortController();
  let seenSignal: AbortSignal | null | undefined;
  const engine = createMuseHttpEngine({
    baseUrl: "http://runtime.invalid",
    fetchImpl: (async (_url: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        seenSignal = init?.signal;
        if (!seenSignal) return reject(new Error("Muse request mangler AbortSignal."));
        seenSignal.addEventListener("abort", () => reject(seenSignal?.reason), { once: true });
      })) as typeof fetch,
  });
  const pending = engine.analyze({ audio: Buffer.from("audio"), scoreSnapshot: snapshot, signal: controller.signal });
  controller.abort(new DOMException("Worker shutdown", "AbortError"));
  await assert.rejects(pending, (error: unknown) => error instanceof Error && error.name === "AbortError");
  assert.equal(seenSignal?.aborted, true);
});
