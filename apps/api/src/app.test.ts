import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";

test("health endpoint responds", async () => {
  const app = buildServer();
  const response = await app.inject({ method: "GET", url: "/health" });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "ok", service: "pil-api" });
  await app.close();
});
