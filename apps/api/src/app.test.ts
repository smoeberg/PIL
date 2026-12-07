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

test("levels endpoint returns eight internal levels", async () => {
  const app = buildServer();
  const response = await app.inject({ method: "GET", url: "/levels" });
  assert.equal(response.statusCode, 200);
  const payload = response.json();
  assert.equal(payload.framework, "pil-eight-levels");
  assert.equal(payload.levels.length, 8);
  assert.equal(payload.levels[0].number, 1);
  assert.equal(payload.levels[7].number, 8);
  await app.close();
});

test("a single level can be retrieved", async () => {
  const app = buildServer();
  const response = await app.inject({ method: "GET", url: "/levels/4" });
  assert.equal(response.statusCode, 200);
  assert.equal(response.json().title, "Udvidelse");
  await app.close();
});

test("invalid level numbers are rejected", async () => {
  const app = buildServer();
  const response = await app.inject({ method: "GET", url: "/levels/9" });
  assert.equal(response.statusCode, 400);
  await app.close();
});
