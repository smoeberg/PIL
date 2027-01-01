import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { createBridgeClient } from "./bridge-client.js";

test("Bridge-clienten sender timeout-signal med API-kaldet", async () => {
  let seenSignal: AbortSignal | null | undefined;
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
    seenSignal = init?.signal;
    return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const bridge = createBridgeClient({ baseUrl: "http://bridge.invalid", apiKey: "test-key", fetchImpl });
  assert.deepEqual(await bridge.listPendingJobs(), []);
  assert.ok(seenSignal instanceof AbortSignal);
});

test("Bridge-clienten sender en deterministisk Idempotency-Key med observationer", async () => {
  const keys: (string | undefined)[] = [];
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
    keys.push((init?.headers as Record<string, string>)["idempotency-key"]);
    return new Response(JSON.stringify([{ id: "obs-1" }]), { status: 200, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const bridge = createBridgeClient({ baseUrl: "http://bridge.invalid", apiKey: "test-key", fetchImpl });
  const observations = [{ kind: "tempo", confidence: 0.8 }];
  assert.deepEqual(await bridge.postObservations("job-1", observations, "lease-1"), ["obs-1"]);
  await bridge.postObservations("job-1", observations, "lease-1");
  await bridge.postObservations("job-1", [{ kind: "pitch" }], "lease-1");
  assert.equal(keys[0]?.length, 64);
  assert.equal(keys[0], keys[1]);
  assert.notEqual(keys[0], keys[2]);
});

test("Bridge-clienten afbryder hængende API-kald ved timeout", async () => {
  const server = createServer(() => {
    // Svar bevidst aldrig – kaldet skal afbrydes af clientens timeout.
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const bridge = createBridgeClient({
      baseUrl: `http://127.0.0.1:${address.port}`,
      apiKey: "test-key",
      timeoutMs: 100,
    });
    await assert.rejects(bridge.listPendingJobs(), /timeout/i);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test("Bridge-clienten afbryder aktive requests når workerens shutdown-signal udløses", async () => {
  const controller = new AbortController();
  let seenSignal: AbortSignal | null | undefined;
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
    seenSignal = init?.signal;
    if (!seenSignal) return reject(new Error("Request mangler AbortSignal."));
    seenSignal.addEventListener("abort", () => reject(seenSignal?.reason), { once: true });
  })) as unknown as typeof fetch;
  const bridge = createBridgeClient({ baseUrl: "http://bridge.invalid", apiKey: "test-key", fetchImpl });
  const pending = bridge.listPendingJobs(controller.signal);
  controller.abort(new DOMException("Worker shutdown", "AbortError"));
  await assert.rejects(pending, (error: unknown) => error instanceof Error && error.name === "AbortError");
  assert.equal(seenSignal?.aborted, true);
});
