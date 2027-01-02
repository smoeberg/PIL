import assert from "node:assert/strict";
import test from "node:test";
import { assertDemoSeedAllowed } from "../src/demo-seed-safety.js";

const localDatabase = "postgresql://pil:local-test@127.0.0.1:5432/pil?schema=public";

test("demo seed requires explicit opt-in", () => {
  assert.throws(
    () => assertDemoSeedAllowed({ NODE_ENV: "development", DATABASE_URL: localDatabase }),
    /PIL_DEMO_SEED_ENABLED/,
  );
});

test("demo seed is blocked in production even when explicitly enabled", () => {
  assert.throws(
    () => assertDemoSeedAllowed({
      NODE_ENV: "production",
      PIL_DEMO_SEED_ENABLED: "true",
      DATABASE_URL: localDatabase,
    }),
    /NODE_ENV=production/,
  );
});

test("demo seed rejects remote database URLs", () => {
  assert.throws(
    () => assertDemoSeedAllowed({
      PIL_DEMO_SEED_ENABLED: "true",
      DATABASE_URL: "postgresql://pil:secret@db.example.com:5432/pil",
    }),
    /loopback-databaser/,
  );
});

test("demo seed requires a local database URL", () => {
  assert.throws(
    () => assertDemoSeedAllowed({ PIL_DEMO_SEED_ENABLED: "true" }),
    /DATABASE_URL/,
  );
});

test("demo seed is allowed only after explicit opt-in against loopback", () => {
  assert.doesNotThrow(() => assertDemoSeedAllowed({
    NODE_ENV: "development",
    PIL_DEMO_SEED_ENABLED: "true",
    DATABASE_URL: localDatabase,
  }));
  assert.doesNotThrow(() => assertDemoSeedAllowed({
    PIL_DEMO_SEED_ENABLED: "true",
    DATABASE_URL: "postgresql://pil:local-test@localhost:5432/pil",
  }));
});

test("demo seed rejects the Compose service hostname without the Docker opt-in", () => {
  assert.throws(
    () => assertDemoSeedAllowed({
      NODE_ENV: "test",
      PIL_DEMO_SEED_ENABLED: "true",
      DATABASE_URL: "postgresql://pil:local-test@postgres:5432/pil",
    }),
    /loopback-databaser/,
  );
});

test("demo seed permits the Compose service hostname only with explicit isolated-network opt-in", () => {
  assert.doesNotThrow(() => assertDemoSeedAllowed({
    NODE_ENV: "test",
    PIL_DEMO_SEED_ENABLED: "true",
    PIL_DEMO_SEED_DOCKER_NETWORK: "true",
    DATABASE_URL: "postgresql://pil:local-test@postgres:5432/pil",
  }));
});

test("production blocks the Compose seed even with both demo opt-ins", () => {
  assert.throws(
    () => assertDemoSeedAllowed({
      NODE_ENV: "production",
      PIL_DEMO_SEED_ENABLED: "true",
      PIL_DEMO_SEED_DOCKER_NETWORK: "true",
      DATABASE_URL: "postgresql://pil:local-test@postgres:5432/pil",
    }),
    /NODE_ENV=production/,
  );
});
