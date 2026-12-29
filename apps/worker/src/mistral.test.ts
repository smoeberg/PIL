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
      /efter to forsøg/,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
