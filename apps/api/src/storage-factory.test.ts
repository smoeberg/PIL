import assert from "node:assert/strict";
import test from "node:test";
import {
  createConfiguredSourceStorage,
  resolveSourceStorageConfiguration,
} from "./storage-factory.js";

const completeS3Env = {
  S3_BUCKET: "pil-private",
  S3_ACCESS_KEY_ID: "test-access",
  S3_SECRET_ACCESS_KEY: "test-secret",
};

test("uses local storage when no S3 settings are configured", () => {
  assert.deepEqual(
    resolveSourceStorageConfiguration("AUDIO_STORAGE_DIR", "/data/audio", {
      AUDIO_STORAGE_DIR: "/custom/audio",
    }),
    { kind: "local", directory: "/custom/audio" },
  );
});

test("uses the default AWS endpoint when complete S3 credentials are configured", () => {
  const configuration = resolveSourceStorageConfiguration(
    "AUDIO_STORAGE_DIR",
    "/data/audio",
    completeS3Env,
  );
  assert.deepEqual(configuration, {
    kind: "s3",
    options: {
      endpoint: "https://s3.eu-central-1.amazonaws.com",
      region: "eu-central-1",
      bucket: "pil-private",
      accessKeyId: "test-access",
      secretAccessKey: "test-secret",
    },
  });
});

test("accepts a custom S3-compatible endpoint and region", () => {
  const configuration = resolveSourceStorageConfiguration(
    "AUDIO_STORAGE_DIR",
    "/data/audio",
    {
      ...completeS3Env,
      S3_ENDPOINT: "http://minio:9000/",
      S3_REGION: "eu-north-1",
    },
  );
  assert.equal(configuration.kind, "s3");
  if (configuration.kind === "s3") {
    assert.equal(configuration.options.endpoint, "http://minio:9000");
    assert.equal(configuration.options.region, "eu-north-1");
  }
});

test("fails closed when any S3 setting is present without all credentials", () => {
  for (const env of [
    { S3_BUCKET: "pil-private" },
    { S3_ACCESS_KEY_ID: "test-access" },
    { S3_SECRET_ACCESS_KEY: "test-secret" },
    { S3_ENDPOINT: "http://minio:9000" },
    { S3_REGION: "eu-north-1" },
    { ...completeS3Env, S3_SECRET_ACCESS_KEY: "" },
  ]) {
    assert.throws(
      () => resolveSourceStorageConfiguration("AUDIO_STORAGE_DIR", "/data/audio", env),
      /S3-konfigurationen er ufuldstændig/,
    );
  }
});

test("rejects unsafe or malformed S3 endpoints", () => {
  for (const endpoint of [
    "file:///tmp/storage",
    "ftp://minio:9000",
    "http://user:password@minio:9000",
    "http://minio:9000?public=true",
    "not-a-url",
  ]) {
    assert.throws(
      () => resolveSourceStorageConfiguration(
        "AUDIO_STORAGE_DIR",
        "/data/audio",
        { ...completeS3Env, S3_ENDPOINT: endpoint },
      ),
      /S3_ENDPOINT/,
    );
  }
});

test("configured local storage remains writable and removable", async () => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const directory = await mkdtemp(join(tmpdir(), "pil-storage-factory-"));
  try {
    const storage = createConfiguredSourceStorage(
      "AUDIO_STORAGE_DIR",
      directory,
      {},
    );
    const bytes = Buffer.from("private audio fixture");
    const stored = await storage.put(bytes);
    assert.deepEqual(await storage.get(stored.key), bytes);
    await storage.remove(stored.key);
    await assert.rejects(storage.get(stored.key));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
