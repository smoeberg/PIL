import assert from "node:assert/strict";
import test from "node:test";
import { assertDemoSeedAllowed } from "./demo-seed-safety.js";

test("demo seed requires explicit opt-in", () => {
  assert.throws(
    () => assertDemoSeedAllowed({ NODE_ENV: "development" }),
    /PIL_DEMO_SEED_ENABLED/,
  );
});

test("demo seed is blocked in production even when explicitly enabled", () => {
  assert.throws(
    () => assertDemoSeedAllowed({
      NODE_ENV: "production",
      PIL_DEMO_SEED_ENABLED: "true",
    }),
    /NODE_ENV=production/,
  );
});

test("demo seed is allowed only after explicit opt-in outside production", () => {
  assert.doesNotThrow(() => assertDemoSeedAllowed({
    NODE_ENV: "development",
    PIL_DEMO_SEED_ENABLED: "true",
  }));
  assert.doesNotThrow(() => assertDemoSeedAllowed({
    PIL_DEMO_SEED_ENABLED: "true",
  }));
});
