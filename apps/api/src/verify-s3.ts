import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createS3SourceStorage, signS3Request } from "./s3-storage.js";

/**
 * Verificerer S3-adapteren mod et rigtigt S3-kompatibelt lager:
 * opretter bucket, uploader, downloader med checksum, sletter og bekræfter
 * at den slettede nøgle returnerer 404. Køres med S3_*-variablerne.
 */
async function main(): Promise<void> {
  const endpoint = process.env.S3_ENDPOINT;
  const region = process.env.S3_REGION ?? "eu-north-1";
  const bucket = process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    console.error(
      "Sæt S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID og S3_SECRET_ACCESS_KEY (se .env.example).",
    );
    process.exitCode = 1;
    return;
  }

  const options = { endpoint, region, bucket, accessKeyId, secretAccessKey };
  const bucketUrl = new URL(`/${bucket}`, endpoint);
  const bucketSignature = signS3Request(options, {
    method: "PUT",
    host: bucketUrl.host,
    path: bucketUrl.pathname,
  });
  const bucketResponse = await fetch(bucketUrl, {
    method: "PUT",
    headers: {
      authorization: bucketSignature.authorization,
      "x-amz-content-sha256": bucketSignature.contentSha256,
      "x-amz-date": bucketSignature.amzDate,
    },
  });
  if (!bucketResponse.ok && bucketResponse.status !== 409) {
    throw new Error(`S3-oprettelse af bucket fejlede (${bucketResponse.status}).`);
  }
  console.log(`Bucket klar (${bucket}).`);

  const storage = createS3SourceStorage(options);
  const bytes = randomBytes(1024 * 64 + 7);
  const expected = createHash("sha256").update(bytes).digest("hex");

  const stored = await storage.put(bytes);
  if (stored.checksum !== expected || stored.byteSize !== bytes.byteLength) {
    throw new Error("checksum/størrelse fra put matcher ikke input.");
  }
  console.log(`PUT ok (key=${stored.key}, ${stored.byteSize} bytes).`);

  const fetched = await storage.get(stored.key);
  if (Buffer.compare(fetched, bytes) !== 0) {
    throw new Error("downloadede bytes matcher ikke uploadede.");
  }
  console.log("GET ok (indhold identisk).");

  await storage.remove(stored.key);
  console.log("DELETE ok.");

  try {
    await storage.get(stored.key);
    throw new Error("nøglen kunne stadig hentes efter sletning.");
  } catch (error) {
    if (error instanceof Error && error.message === "nøglen kunne stadig hentes efter sletning.") {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes("S3-download fejlede (404).")) {
      throw new Error(`GET efter DELETE fejlede af anden årsag end 404: ${message}`);
    }
  }
  console.log("Sletning bekræftet (GET efter DELETE returnerer 404).");

  await storage.remove(stored.key);

  const exportDirectory = await mkdtemp(join(tmpdir(), "pil-s3-backup-export-"));
  try {
    const exportPayloads = [randomBytes(1024 * 32 + 3), randomBytes(1024 * 16 + 5)];
    const expectedObjects = await Promise.all(exportPayloads.map((payload) => storage.put(payload)));
    const manifest = await storage.exportToDirectory(join(exportDirectory, "objects"));
    if (manifest.objectCount !== expectedObjects.length ||
        manifest.totalBytes !== exportPayloads.reduce((total, payload) => total + payload.byteLength, 0)) {
      throw new Error("S3-eksportens objektantal eller samlede byte-størrelse stemmer ikke.");
    }
    for (const object of manifest.objects) {
      const bytes = await readFile(join(exportDirectory, "objects", object.file));
      const checksum = createHash("sha256").update(bytes).digest("hex");
      if (checksum !== object.sha256 || bytes.byteLength !== object.byteSize) {
        throw new Error(`S3-eksportens checksum/størrelse stemmer ikke for ${object.key}.`);
      }
    }
    const savedManifest = JSON.parse(
      await readFile(join(exportDirectory, "objects", "manifest.json"), "utf8"),
    ) as typeof manifest;
    if (JSON.stringify(savedManifest) !== JSON.stringify(manifest)) {
      throw new Error("S3-eksportens gemte manifest matcher ikke resultatet.");
    }
    console.log(`S3-backup eksport ok (${manifest.objectCount} objekter, ${manifest.totalBytes} bytes, SHA-256 verificeret).`);

    for (const object of expectedObjects) await storage.remove(object.key);
    const restored = await storage.importFromDirectory(join(exportDirectory, "objects"));
    if (restored.objectCount !== expectedObjects.length) {
      throw new Error("S3-restore returnerede et forkert objektantal.");
    }
    for (let index = 0; index < expectedObjects.length; index += 1) {
      const expectedObject = expectedObjects[index];
      const actualBytes = await storage.get(expectedObject.key);
      if (!actualBytes.equals(exportPayloads[index])) {
        throw new Error(`S3-restore ændrede bytes eller storage key ${expectedObject.key}.`);
      }
    }
    console.log("S3-backup restore ok (originale keys og bytes verificeret).");
    for (const object of expectedObjects) await storage.remove(object.key);
  } finally {
    await rm(exportDirectory, { recursive: true, force: true });
  }
  console.log("S3-adapteren er verificeret: put/get/remove og streaming backup-eksport stemmer.");
}

main().catch((error: unknown) => {
  console.error("S3-verifikation fejlede:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
