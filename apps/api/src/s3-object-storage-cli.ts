import { createS3SourceStorage } from "./s3-storage.js";

async function main(): Promise<void> {
  const [operation, directory] = process.argv.slice(2);
  if ((operation !== "export" && operation !== "import") || !directory) {
    throw new Error("Usage: node s3-object-storage-cli.js <export|import> <directory>");
  }

  const { S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = process.env;
  const configured = [S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY]
    .filter((value) => Boolean(value)).length;
  if (operation === "export" && configured === 0) {
    console.log("S3 backup sprunget over: PIL bruger ikke et konfigureret S3-objektlager.");
    return;
  }
  if (configured !== 5) {
    throw new Error("S3 backup/restore kræver S3_ENDPOINT, S3_REGION, S3_BUCKET og S3 credentials.");
  }

  const storage = createS3SourceStorage({
    endpoint: S3_ENDPOINT,
    region: S3_REGION,
    bucket: S3_BUCKET,
    accessKeyId: S3_ACCESS_KEY_ID,
    secretAccessKey: S3_SECRET_ACCESS_KEY,
  });
  const manifest = operation === "export"
    ? await storage.exportToDirectory(directory)
    : await storage.importFromDirectory(directory);
  console.log(
    `S3 ${operation} gennemført: ${manifest.objectCount} objekter, ${manifest.totalBytes} bytes; SHA-256 verificeret.`,
  );
}

main().catch((error: unknown) => {
  console.error("S3 backup/restore fejlede:", error instanceof Error ? error.message : "Ukendt fejl");
  process.exitCode = 1;
});
