import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createS3SourceStorage, signS3Request, type S3StorageOptions } from "./s3-storage.js";

const options: S3StorageOptions = {
  endpoint: "https://s3.us-east-1.amazonaws.com",
  region: "us-east-1",
  bucket: "examplebucket",
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
};

test("signs a GET request according to the AWS Signature Version 4 test vector", () => {
  const signed = signS3Request(options, {
    method: "GET",
    host: "examplebucket.s3.amazonaws.com",
    path: "/test.txt",
    extraSignedHeaders: { range: "bytes=0-9" },
    now: new Date("2013-05-24T00:00:00Z"),
  });
  assert.equal(signed.amzDate, "20130524T000000Z");
  assert.equal(
    signed.contentSha256,
    "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  );
  assert.match(signed.authorization, /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/20130524\/us-east-1\/s3\/aws4_request, /);
  assert.match(signed.authorization, /SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, /);
  assert.match(
    signed.authorization,
    /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/,
  );
});

function startFakeS3(): Promise<{ server: Server; objects: Map<string, Buffer>; port: number }> {
  const objects = new Map<string, Buffer>();
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname === "/examplebucket/" && request.method === "GET") {
      const keys = [...objects.keys()].sort();
      const secondPage = url.searchParams.get("continuation-token") === "next/page";
      const pageKeys = secondPage ? keys.slice(1) : keys.slice(0, 1);
      const contents = pageKeys.map((key) => `<Contents><Key>${key}</Key></Contents>`).join("");
      response.setHeader("content-type", "application/xml");
      response.end(secondPage
        ? `<ListBucketResult>${contents}<IsTruncated>false</IsTruncated></ListBucketResult>`
        : `<ListBucketResult>${contents}<IsTruncated>true</IsTruncated><NextContinuationToken>next/page</NextContinuationToken></ListBucketResult>`);
      return;
    }
    const segments = url.pathname.split("/").filter(Boolean);
    const key = segments[1] ?? "";
    if (segments[0] !== "examplebucket" || !/^[0-9a-f-]+$/.test(key)) {
      response.statusCode = 400;
      response.end();
      return;
    }
    if (request.method === "PUT") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => chunks.push(chunk));
      request.on("end", () => {
        const body = Buffer.concat(chunks);
        objects.set(key, body);
        response.statusCode = 200;
        response.end();
      });
      return;
    }
    if (request.method === "GET") {
      const body = objects.get(key);
      if (!body) {
        response.statusCode = 404;
        response.end();
        return;
      }
      response.end(body);
      return;
    }
    if (request.method === "DELETE") {
      const existed = objects.delete(key);
      response.statusCode = existed ? 204 : 404;
      response.end();
      return;
    }
    response.statusCode = 405;
    response.end();
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address() as AddressInfo;
      resolve({ server, objects, port: address.port });
    });
  });
}

test("put, get and remove round-trip bytes through a signed S3-compatible server", async () => {
  const fake = await startFakeS3();
  try {
    const storage = createS3SourceStorage({
      ...options,
      endpoint: `http://127.0.0.1:${fake.port}`,
    });
    const bytes = Buffer.from("Almas optagelse af Menuet i G", "utf8");
    const stored = await storage.put(bytes);
    assert.equal(stored.byteSize, bytes.byteLength);
    assert.equal(stored.checksum, createHash("sha256").update(bytes).digest("hex"));
    assert.ok(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(stored.key));
    assert.ok(fake.objects.has(stored.key));
    assert.deepEqual(await storage.get(stored.key), bytes);
    await storage.remove(stored.key);
    assert.equal(fake.objects.size, 0);
    await storage.remove(stored.key);
    await assert.rejects(storage.get(stored.key), /S3-download fejlede \(404\)/);
  } finally {
    fake.server.close();
  }
});

test("lists every UUID object key across ListObjectsV2 pages", async () => {
  const fake = await startFakeS3();
  try {
    const storage = createS3SourceStorage({
      ...options,
      endpoint: `http://127.0.0.1:${fake.port}`,
    });
    const first = await storage.put(Buffer.from("first"));
    const second = await storage.put(Buffer.from("second"));
    assert.deepEqual(await storage.listKeys(), [first.key, second.key].sort());
  } finally {
    fake.server.close();
  }
});


test("exports every S3 object with preserved keys and a byte-verified SHA-256 manifest", async () => {
  const fake = await startFakeS3();
  const directory = await mkdtemp(join(tmpdir(), "pil-s3-export-"));
  try {
    const storage = createS3SourceStorage({
      ...options,
      endpoint: `http://127.0.0.1:${fake.port}`,
    });
    const firstBytes = Buffer.from("first object payload");
    const secondBytes = Buffer.from("second object payload");
    const first = await storage.put(firstBytes);
    const second = await storage.put(secondBytes);

    const output = join(directory, "export");
    const manifest = await storage.exportToDirectory(output);
    assert.equal(manifest.formatVersion, 1);
    assert.equal(manifest.objectCount, 2);
    assert.equal(manifest.totalBytes, firstBytes.byteLength + secondBytes.byteLength);
    assert.deepEqual(manifest.objects.map((object) => object.key), [first.key, second.key].sort());

    for (const object of manifest.objects) {
      const bytes = await readFile(join(output, object.file));
      assert.equal(object.file, `${object.key}.bin`);
      assert.equal(object.sha256, createHash("sha256").update(bytes).digest("hex"));
      assert.equal(object.byteSize, bytes.byteLength);
      assert.deepEqual(bytes, fake.objects.get(object.key));
    }

    const savedManifest = JSON.parse(await readFile(join(output, "manifest.json"), "utf8"));
    assert.deepEqual(savedManifest, manifest);
  } finally {
    await rm(directory, { recursive: true, force: true });
    fake.server.close();
  }
});

test("refuses to export into a non-empty directory", async () => {
  const fake = await startFakeS3();
  const directory = await mkdtemp(join(tmpdir(), "pil-s3-export-nonempty-"));
  try {
    const storage = createS3SourceStorage({
      ...options,
      endpoint: `http://127.0.0.1:${fake.port}`,
    });
    await import("node:fs/promises").then(({ writeFile }) =>
      writeFile(join(directory, "keep.txt"), "do not overwrite"),
    );
    await assert.rejects(storage.exportToDirectory(directory), /ny eller tom mappe/);
    assert.equal(await readFile(join(directory, "keep.txt"), "utf8"), "do not overwrite");
  } finally {
    await rm(directory, { recursive: true, force: true });
    fake.server.close();
  }
});


test("restores verified S3 objects with their original keys into an empty bucket", async () => {
  const fake = await startFakeS3();
  const directory = await mkdtemp(join(tmpdir(), "pil-s3-restore-"));
  try {
    const storage = createS3SourceStorage({
      ...options,
      endpoint: `http://127.0.0.1:${fake.port}`,
    });
    const firstBytes = Buffer.from("restored audio bytes");
    const secondBytes = Buffer.from("restored score source bytes");
    const first = await storage.put(firstBytes);
    const second = await storage.put(secondBytes);
    const backupDirectory = join(directory, "backup");
    const manifest = await storage.exportToDirectory(backupDirectory);

    fake.objects.clear();
    const restored = await storage.importFromDirectory(backupDirectory);
    assert.deepEqual(restored, manifest);
    assert.deepEqual([...fake.objects.keys()].sort(), [first.key, second.key].sort());
    assert.deepEqual(fake.objects.get(first.key), firstBytes);
    assert.deepEqual(fake.objects.get(second.key), secondBytes);
  } finally {
    await rm(directory, { recursive: true, force: true });
    fake.server.close();
  }
});

test("refuses S3 restore into a non-empty bucket without changing existing objects", async () => {
  const fake = await startFakeS3();
  const directory = await mkdtemp(join(tmpdir(), "pil-s3-restore-nonempty-"));
  try {
    const storage = createS3SourceStorage({
      ...options,
      endpoint: `http://127.0.0.1:${fake.port}`,
    });
    const original = await storage.put(Buffer.from("keep this object"));
    const backupDirectory = join(directory, "backup");
    await storage.exportToDirectory(backupDirectory);
    const before = new Map(fake.objects);
    await assert.rejects(storage.importFromDirectory(backupDirectory), /tom destination-bucket/);
    assert.deepEqual(fake.objects, before);
    assert.ok(fake.objects.has(original.key));
  } finally {
    await rm(directory, { recursive: true, force: true });
    fake.server.close();
  }
});

test("rejects S3 restore when a backup object's bytes fail SHA-256 verification", async () => {
  const fake = await startFakeS3();
  const directory = await mkdtemp(join(tmpdir(), "pil-s3-restore-corrupt-"));
  try {
    const storage = createS3SourceStorage({
      ...options,
      endpoint: `http://127.0.0.1:${fake.port}`,
    });
    await storage.put(Buffer.from("original bytes"));
    const backupDirectory = join(directory, "backup");
    const manifest = await storage.exportToDirectory(backupDirectory);
    await import("node:fs/promises").then(({ writeFile }) =>
      writeFile(join(backupDirectory, manifest.objects[0].file), "tampered bytes"),
    );
    fake.objects.clear();
    await assert.rejects(storage.importFromDirectory(backupDirectory), /checksum eller størrelse/);
    assert.equal(fake.objects.size, 0);
  } finally {
    await rm(directory, { recursive: true, force: true });
    fake.server.close();
  }
});
