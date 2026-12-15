import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { startWorkerHealthServer } from "./worker-health.js";

test("worker health endpoint reports the current readiness state", async () => {
  let healthy = true;
  const server = startWorkerHealthServer({
    service: "test-worker",
    port: 0,
    isHealthy: () => healthy,
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}/healthz`;

  try {
    const ok = await fetch(url);
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { status: "ok", service: "test-worker" });

    healthy = false;
    const unavailable = await fetch(url);
    assert.equal(unavailable.status, 503);
    assert.deepEqual(await unavailable.json(), { status: "unavailable", service: "test-worker" });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("worker health endpoint rejects unrelated paths", async () => {
  const server = startWorkerHealthServer({
    service: "test-worker",
    port: 0,
    isHealthy: () => true,
  });
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/`);
    assert.equal(response.status, 404);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
