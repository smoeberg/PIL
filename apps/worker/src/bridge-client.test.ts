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
