import { createS3SourceStorage, type S3StorageOptions } from "./s3-storage.js";
import { createLocalSourceStorage, type SourceStorage } from "./source-storage.js";

export type SourceStorageConfiguration =
  | { kind: "local"; directory: string }
  | { kind: "s3"; options: S3StorageOptions };

const S3_REQUIRED_ENV = ["S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] as const;
const S3_CONFIG_ENV = [...S3_REQUIRED_ENV, "S3_ENDPOINT", "S3_REGION"] as const;

/**
 * Resolve one storage configuration for every process that reads or writes
 * private source/audio files. Any S3 setting opts into S3 and therefore
 * requires the complete credential tuple; partial configuration must never
 * silently fall back to a different local store.
 */
export function resolveSourceStorageConfiguration(
  directoryEnv: string,
  fallbackDirectory: string,
  env: NodeJS.ProcessEnv = process.env,
): SourceStorageConfiguration {
  const configured = S3_CONFIG_ENV.some((name) => Boolean(env[name]?.trim()));
  if (!configured) {
    return {
      kind: "local",
      directory: env[directoryEnv]?.trim() || fallbackDirectory,
    };
  }

  const missing = S3_REQUIRED_ENV.filter((name) => !env[name]?.trim());
  if (missing.length > 0) {
    throw new Error(
      `S3-konfigurationen er ufuldstændig. Angiv alle: ${S3_REQUIRED_ENV.join(", ")}. Mangler: ${missing.join(", ")}.`,
    );
  }

  const region = env.S3_REGION?.trim() || "eu-central-1";
  const endpoint = env.S3_ENDPOINT?.trim()
    || `https://s3.${region}.amazonaws.com`;
  let parsedEndpoint: URL;
  try {
    parsedEndpoint = new URL(endpoint);
  } catch {
    throw new Error("S3_ENDPOINT skal være en gyldig HTTP(S)-URL.");
  }
  if (
    !["http:", "https:"].includes(parsedEndpoint.protocol)
    || parsedEndpoint.username
    || parsedEndpoint.password
    || parsedEndpoint.search
    || parsedEndpoint.hash
  ) {
    throw new Error("S3_ENDPOINT skal være en HTTP(S)-URL uden credentials, query eller fragment.");
  }

  return {
    kind: "s3",
    options: {
      endpoint: parsedEndpoint.toString().replace(/\/$/, ""),
      region,
      bucket: env.S3_BUCKET!.trim(),
      accessKeyId: env.S3_ACCESS_KEY_ID!.trim(),
      secretAccessKey: env.S3_SECRET_ACCESS_KEY!.trim(),
    },
  };
}

export function createConfiguredSourceStorage(
  directoryEnv: string,
  fallbackDirectory: string,
  env: NodeJS.ProcessEnv = process.env,
): SourceStorage {
  const configuration = resolveSourceStorageConfiguration(directoryEnv, fallbackDirectory, env);
  return configuration.kind === "s3"
    ? createS3SourceStorage(configuration.options)
    : createLocalSourceStorage(configuration.directory);
}
