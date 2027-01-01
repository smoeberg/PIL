import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { createMistralAdapter } from "./mistral.js";

const validApiResponse = () =>
  new Response(
    JSON.stringify({ choices: [{ message: { content: '{"suggestion":"Øv roligt med metronom."}' } }] }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

test("Mistral-adapteren kræver en eksplicit model uden standardalias", () => {
  assert.throws(() => createMistralAdapter({ apiKey: "test", model: "" }), /eksplicit model/);
  assert.throws(() => createMistralAdapter({ apiKey: "test", model: "   " }), /eksplicit model/);
});

test("Mistral-adapteren sender timeout-signal med API-kaldet", async () => {
  let seenSignal: AbortSignal | null | undefined;
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
    seenSignal = init?.signal;
    return validApiResponse();
  }) as unknown as typeof fetch;
  const adapter = createMistralAdapter({ apiKey: "test", model: "mistral-small-latest", fetchImpl });
  const result = await adapter.suggest({ observations: [{ kind: "tempo", confidence: 0.7 }] });
  assert.equal(result.suggestion, "Øv roligt med metronom.");
  assert.ok(seenSignal instanceof AbortSignal);
});

test("Mistral-adapteren afbryder hængende API-kald ved timeout", async () => {
  const server = createServer(() => {
    // Svar bevidst aldrig – kaldet skal afbrydes af clientens timeout.
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const adapter = createMistralAdapter({
      apiKey: "test",
      model: "mistral-small-latest",
      baseUrl: `http://127.0.0.1:${address.port}`,
      timeoutMs: 100,
    });
    await assert.rejects(
      adapter.suggest({ observations: [{ kind: "tempo", confidence: 0.7 }] }),
      /timeout/i,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test("Mistral-adapteren videresender shutdown cancellation og sender ikke et ekstra request", async () => {
  const controller = new AbortController();
  let calls = 0;
  let seenSignal: AbortSignal | null | undefined;
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    calls += 1;
    seenSignal = init?.signal;
    if (!seenSignal) return reject(new Error("Mistral request mangler AbortSignal."));
    seenSignal.addEventListener("abort", () => reject(seenSignal?.reason), { once: true });
  })) as unknown as typeof fetch;
  const adapter = createMistralAdapter({ apiKey: "test", model: "mistral-small-latest", fetchImpl });
  const pending = adapter.suggest({ observations: [{ kind: "tempo", confidence: 0.7 }] }, controller.signal);
  controller.abort(new DOMException("Worker shutdown", "AbortError"));
  await assert.rejects(pending, (error: unknown) => error instanceof Error && error.name === "AbortError");
  assert.equal(calls, 1, "An aborted request must not be retried.");
  assert.equal(seenSignal?.aborted, true);
});

test("Mistral-adapteren overlader HTTP-fejl til workerens retry-policy uden internt retry", async () => {
  let calls = 0;
  const adapter = createMistralAdapter({
    apiKey: "test",
    model: "mistral-small-latest",
    fetchImpl: (async () => {
      calls += 1;
      return new Response("{}", { status: 503 });
    }) as unknown as typeof fetch,
  });
  await assert.rejects(adapter.suggest({ observations: [{ kind: "tempo", confidence: 0.7 }] }), /503/);
  assert.equal(calls, 1);
});
