import { resolveSourceStorageConfiguration } from "./storage-factory.js";
import { createS3SourceStorage } from "./s3-storage.js";

async function main(): Promise<void> {
  const [operation, directory] = process.argv.slice(2);
  if (
    !["export", "import", "assert-local"].includes(operation ?? "") ||
    ((operation === "export" || operation === "import") && !directory) ||
    (operation === "assert-local" && directory)
  ) {
    throw new Error("Usage: node s3-object-storage-cli.js <export|import> <directory> | assert-local");
  }

  const configuration = resolveSourceStorageConfiguration(
    "SOURCE_STORAGE_DIR",
    "/data/sources",
  );
  if (configuration.kind === "local") {
    if (operation === "export") {
      console.log("S3 backup sprunget over: PIL bruger lokal fillagring.");
      return;
    }
    if (operation === "assert-local") {
      console.log("Restore storage mode verificeret: lokal fillagring.");
      return;
    }
    throw new Error("S3-restore kræver, at destinationen er konfigureret med S3-lagring.");
  }

  if (operation === "assert-local") {
    throw new Error("Backup uden S3-objektarkiv kan ikke gendannes til en S3-destination; storage migration er særskilt.");
  }

  const storage = createS3SourceStorage(configuration.options);
  const manifest = operation === "export"
    ? await storage.exportToDirectory(directory!)
    : await storage.importFromDirectory(directory!);
  console.log(
    `S3 ${operation} gennemført: ${manifest.objectCount} objekter, ${manifest.totalBytes} bytes; SHA-256 verificeret.`,
  );
}

main().catch((error: unknown) => {
  console.error("S3 backup/restore fejlede:", error instanceof Error ? error.message : "Ukendt fejl");
  process.exitCode = 1;
});
