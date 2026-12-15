import assert from "node:assert/strict";
import test from "node:test";
import { runRetentionLoop } from "./retention-worker.js";

test("retention loop runs both existing cleanup operations immediately", async () => {
  const calls: string[] = [];
  const controller = new AbortController();
  const prisma = {
    audioAsset: {
      findMany: async () => { calls.push("audio.findMany"); return []; },
      deleteMany: async () => { calls.push("audio.deleteMany"); return { count: 2 }; },
    },
    scoreLayer: {
      deleteMany: async () => { calls.push("scoreLayer.deleteMany"); return { count: 3 }; },
    },
  };
  const storage = {
    put: async () => ({ key: "00000000-0000-4000-8000-000000000000", checksum: "", byteSize: 0 }),
    get: async () => Buffer.alloc(0),
    remove: async () => undefined,
  };

  await runRetentionLoop({
    prisma,
    storage,
    intervalMs: 60_000,
    signal: controller.signal,
    onCycleStart: () => calls.push("cycle.start"),
    onCycle: (result) => {
      assert.deepEqual(result, { purgedAudioAssets: 2, purgedStudentScoreLayers: 3 });
      controller.abort();
    },
  });

  assert.deepEqual(calls, ["cycle.start", "audio.findMany", "audio.deleteMany", "scoreLayer.deleteMany"]);
});

test("audio cleanup failure does not prevent student score-layer retention", async () => {
  const errors: string[] = [];
  const controller = new AbortController();
  const prisma = {
    audioAsset: {
      findMany: async () => { throw new Error("storage/database failure"); },
      deleteMany: async () => ({ count: 0 }),
    },
    scoreLayer: {
      deleteMany: async () => ({ count: 4 }),
    },
  };

  await runRetentionLoop({
    prisma,
    storage: {
      put: async () => ({ key: "00000000-0000-4000-8000-000000000000", checksum: "", byteSize: 0 }),
      get: async () => Buffer.alloc(0),
      remove: async () => undefined,
    },
    intervalMs: 60_000,
    signal: controller.signal,
    onError: (scope) => errors.push(scope),
    onCycle: (result) => {
      assert.deepEqual(result, { purgedAudioAssets: null, purgedStudentScoreLayers: 4 });
      controller.abort();
    },
  });

  assert.deepEqual(errors, ["audio"]);
});

test("retention loop rejects invalid polling intervals", async () => {
  const controller = new AbortController();
  await assert.rejects(
    runRetentionLoop({
      prisma: {
        audioAsset: { findMany: async () => [], deleteMany: async () => ({ count: 0 }) },
        scoreLayer: { deleteMany: async () => ({ count: 0 }) },
      },
      storage: {
        put: async () => ({ key: "00000000-0000-4000-8000-000000000000", checksum: "", byteSize: 0 }),
        get: async () => Buffer.alloc(0),
        remove: async () => undefined,
      },
      intervalMs: 0,
      signal: controller.signal,
    }),
    /RETENTION_INTERVAL_MS/,
  );
});
