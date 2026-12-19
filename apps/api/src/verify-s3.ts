import { createHash, randomBytes } from "node:crypto";

import { createS3SourceStorage } from "./s3-storage.js";

/**
 * Verificerer S3-adapteren mod et rigtigt S3-kompatibelt lager (fx MinIO):
 * upload, download med checksum, sletning og sletning af ikke-eksisterende
 * nøgle. Køres med de samme S3_*-variabler som serveren.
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

  const storage = createS3SourceStorage({ endpoint, region, bucket, accessKeyId, secretAccessKey });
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
  console.log("S3-adapteren er verificeret: put/get/remove-roundtrip og checksum stemmer.");
}

main().catch((error: unknown) => {
  console.error("S3-verifikation fejlede:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
