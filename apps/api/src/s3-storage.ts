import { createHash, createHmac, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import type { SourceStorage, StoredSource } from "./source-storage.js";

export type S3BackupManifest = {
  formatVersion: 1;
  objects: Array<{ key: string; file: string; sha256: string; byteSize: number }>;
  objectCount: number;
  totalBytes: number;
};

export type S3StorageOptions = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const SOURCE_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

function amzStamp(date: Date): { full: string; short: string } {
  const full = date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  return { full, short: full.slice(0, 8) };
}

function awsEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function canonicalQueryString(query: string): string {
  if (!query) return "";
  return [...new URLSearchParams(query).entries()]
    .map(([key, value]) => [awsEncode(key), awsEncode(value)] as const)
    .sort(([leftKey, leftValue], [rightKey, rightValue]) =>
      leftKey.localeCompare(rightKey) || leftValue.localeCompare(rightValue),
    )
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
}

/**
 * Signerer en S3-request med AWS Signature Version 4 (service "s3").
 * Path-style og virtual-host-style understøttes via path.
 */
export function signS3Request(
  options: S3StorageOptions,
  request: {
    method: string;
    host: string;
    path: string;
    query?: string;
    payloadHash?: string;
    extraSignedHeaders?: Record<string, string>;
    now?: Date;
  },
): { authorization: string; amzDate: string; contentSha256: string } {
  const stamp = amzStamp(request.now ?? new Date());
  const contentSha256 = request.payloadHash ?? EMPTY_SHA256;
  const scope = `${stamp.short}/${options.region}/s3/aws4_request`;

  const headerMap: Record<string, string> = {
    host: request.host.toLowerCase(),
    "x-amz-content-sha256": contentSha256,
    "x-amz-date": stamp.full,
  };
  for (const [name, value] of Object.entries(request.extraSignedHeaders ?? {})) {
    headerMap[name.toLowerCase()] = value.trim();
  }
  const sortedNames = Object.keys(headerMap).sort();
  const canonicalHeaders = sortedNames.map((name) => `${name}:${headerMap[name]}\n`).join("");
  const signedHeaders = sortedNames.join(";");

  const canonicalRequest = [
    request.method,
    request.path,
    canonicalQueryString(request.query ?? ""),
    canonicalHeaders,
    signedHeaders,
    contentSha256,
  ].join("\n");

  const stringToSign = [
    "AWS4-HMAC-SHA256",
    stamp.full,
    scope,
    sha256Hex(canonicalRequest),
  ].join("\n");

  const signingKey = hmacSha256(
    hmacSha256(hmacSha256(hmacSha256(`AWS4${options.secretAccessKey}`, stamp.short), options.region), "s3"),
    "aws4_request",
  );
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${options.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return { authorization, amzDate: stamp.full, contentSha256 };
}

export function s3ObjectUrl(options: S3StorageOptions, key: string): URL {
  const base = options.endpoint.replace(/\/+$/, "");
  return new URL(`${base}/${options.bucket}/${key}`);
}

function decodeXmlText(value: string): string {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

function xmlTag(xml: string, tag: string): string | undefined {
  const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`).exec(xml);
  return match ? decodeXmlText(match[1]) : undefined;
}

function parseListBucketResult(xml: string): { keys: string[]; truncated: boolean; nextToken?: string } {
  if (!/<ListBucketResult(?:\s[^>]*)?>[\s\S]*<\/ListBucketResult>/.test(xml)) {
    throw new Error("S3-listning returnerede et ugyldigt XML-svar.");
  }
  const keys: string[] = [];
  for (const entry of xml.matchAll(/<Contents(?:\s[^>]*)?>([\s\S]*?)<\/Contents>/g)) {
    const key = xmlTag(entry[1], "Key");
    if (!key || !SOURCE_KEY_PATTERN.test(key)) {
      throw new Error("S3-listning indeholder en ugyldig objekt-nøgle; backup afbrydes.");
    }
    keys.push(key);
  }
  const truncatedValue = xmlTag(xml, "IsTruncated");
  if (truncatedValue !== "true" && truncatedValue !== "false") {
    throw new Error("S3-listning mangler et gyldigt IsTruncated-felt.");
  }
  const nextToken = xmlTag(xml, "NextContinuationToken");
  if (truncatedValue === "true" && !nextToken) {
    throw new Error("S3-listning er trunkeret uden continuation token.");
  }
  return { keys, truncated: truncatedValue === "true", ...(nextToken ? { nextToken } : {}) };
}

/**
 * S3-compatible private source storage. listKeys() is intended for backup and
 * recovery tooling; it returns every UUID object key and fails closed on malformed
 * XML, unexpected keys, duplicate keys, or broken pagination.
 */
export function createS3SourceStorage(
  options: S3StorageOptions,
): SourceStorage & { listKeys(): Promise<string[]>; exportToDirectory(directory: string): Promise<S3BackupManifest>; importFromDirectory(directory: string): Promise<S3BackupManifest> } {
  const fileFor = (key: string) => {
    if (!SOURCE_KEY_PATTERN.test(key)) throw new Error("Invalid source storage key.");
    return key;
  };

  const signedFetch = async (
    method: string,
    key?: string,
    body?: Buffer,
    query?: Record<string, string>,
  ): Promise<Response> => {
    const url = key === undefined
      ? new URL(`${options.endpoint.replace(/\/+$/, "")}/${options.bucket}/`)
      : s3ObjectUrl(options, fileFor(key));
    if (query) {
      for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    }
    const payloadHash = body ? sha256Hex(body) : undefined;
    const { authorization, amzDate, contentSha256 } = signS3Request(options, {
      method,
      host: url.host,
      path: url.pathname,
      query: url.search.slice(1),
      payloadHash,
    });
    return fetch(url, {
      method,
      headers: {
        authorization,
        "x-amz-content-sha256": contentSha256,
        "x-amz-date": amzDate,
        ...(body ? { "content-length": String(body.byteLength) } : {}),
      },
      ...(body ? { body: new Uint8Array(body) } : {}),
    });
  };

  return {
    async put(bytes: Buffer, requestedKey?: string): Promise<StoredSource> {
      const key = requestedKey ?? randomUUID();
      fileFor(key);
      const response = await signedFetch("PUT", key, bytes);
      if (!response.ok) throw new Error(`S3-upload fejlede (${response.status}).`);
      return { key, checksum: sha256Hex(bytes), byteSize: bytes.byteLength };
    },
    async get(key: string): Promise<Buffer> {
      const response = await signedFetch("GET", key);
      if (!response.ok) throw new Error(`S3-download fejlede (${response.status}).`);
      return Buffer.from(await response.arrayBuffer());
    },
    async remove(key: string): Promise<void> {
      const response = await signedFetch("DELETE", key);
      if (!response.ok && response.status !== 404) {
        throw new Error(`S3-sletning fejlede (${response.status}).`);
      }
    },
    async exportToDirectory(directory: string): Promise<S3BackupManifest> {
      const root = resolve(directory);
      await mkdir(root, { recursive: true, mode: 0o700 });
      if ((await readdir(root)).length !== 0) {
        throw new Error("S3-backup destination skal være en ny eller tom mappe.");
      }

      const manifest: S3BackupManifest = {
        formatVersion: 1,
        objects: [],
        objectCount: 0,
        totalBytes: 0,
      };
      try {
        const keys = await this.listKeys();
        for (const key of keys) {
          const response = await signedFetch("GET", fileFor(key));
          if (!response.ok || !response.body) {
            throw new Error(`S3-backup kunne ikke hente objekt ${key} (${response.status}).`);
          }

          const file = `${key}.bin`;
          const hash = createHash("sha256");
          let byteSize = 0;
          const meter = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
              byteSize += chunk.byteLength;
              hash.update(chunk);
              callback(null, chunk);
            },
          });
          await pipeline(
            Readable.fromWeb(response.body as import("node:stream/web").ReadableStream),
            meter,
            createWriteStream(join(root, file), { flags: "wx", mode: 0o600 }),
          );
          manifest.objects.push({ key, file, sha256: hash.digest("hex"), byteSize });
          manifest.totalBytes += byteSize;
        }
        manifest.objectCount = manifest.objects.length;
        await writeFile(
          join(root, "manifest.json"),
          `${JSON.stringify(manifest, null, 2)}\n`,
          { flag: "wx", mode: 0o600 },
        );
        return manifest;
      } catch (error) {
        await rm(root, { recursive: true, force: true });
        throw error;
      }
    },
    async importFromDirectory(directory: string): Promise<S3BackupManifest> {
      const root = resolve(directory);
      const entries = await readdir(root, { withFileTypes: true });
      if (entries.some((entry) => !entry.isFile())) {
        throw new Error("S3-restore mappen må kun indeholde almindelige filer.");
      }
      const rawManifest = await readFile(join(root, "manifest.json"), "utf8");
      let manifest: S3BackupManifest;
      try {
        manifest = JSON.parse(rawManifest) as S3BackupManifest;
      } catch {
        throw new Error("S3-restore manifestet er ugyldigt JSON.");
      }
      if (
        manifest.formatVersion !== 1 ||
        !Array.isArray(manifest.objects) ||
        manifest.objectCount !== manifest.objects.length ||
        !Number.isSafeInteger(manifest.totalBytes) ||
        manifest.totalBytes < 0
      ) {
        throw new Error("S3-restore manifestet har ugyldigt format eller summer.");
      }

      const seen = new Set<string>();
      let totalBytes = 0;
      for (const object of manifest.objects) {
        if (
          !object ||
          typeof object.key !== "string" ||
          !SOURCE_KEY_PATTERN.test(object.key) ||
          object.file !== `${object.key}.bin` ||
          seen.has(object.key) ||
          !/^[0-9a-f]{64}$/.test(object.sha256) ||
          !Number.isSafeInteger(object.byteSize) ||
          object.byteSize < 0
        ) {
          throw new Error("S3-restore manifestet indeholder en ugyldig eller dubleret objektpost.");
        }
        seen.add(object.key);
        totalBytes += object.byteSize;
      }
      if (totalBytes !== manifest.totalBytes) {
        throw new Error("S3-restore manifestets samlede byte-størrelse stemmer ikke.");
      }
      const expectedFiles = new Set(["manifest.json", ...manifest.objects.map((object) => object.file)]);
      if (entries.length !== expectedFiles.size || entries.some((entry) => !expectedFiles.has(entry.name))) {
        throw new Error("S3-restore mappens filer matcher ikke manifestet.");
      }

      const existingKeys = await this.listKeys();
      if (existingKeys.length !== 0) {
        throw new Error("S3-restore kræver en tom destination-bucket; ingen objekter er ændret.");
      }

      for (const object of manifest.objects) {
        const bytes = await readFile(join(root, object.file));
        const checksum = sha256Hex(bytes);
        if (bytes.byteLength !== object.byteSize || checksum !== object.sha256) {
          throw new Error(`S3-restore checksum eller størrelse stemmer ikke for ${object.key}.`);
        }
        const response = await signedFetch("PUT", fileFor(object.key), bytes);
        if (!response.ok) {
          throw new Error(`S3-restore upload fejlede for ${object.key} (${response.status}).`);
        }
      }

      for (const object of manifest.objects) {
        const bytes = await this.get(object.key);
        if (bytes.byteLength !== object.byteSize || sha256Hex(bytes) !== object.sha256) {
          throw new Error(`S3-restore efterkontrol fejlede for ${object.key}.`);
        }
      }
      return manifest;
    },
    async listKeys(): Promise<string[]> {
      const keys: string[] = [];
      const seenTokens = new Set<string>();
      const seenKeys = new Set<string>();
      let continuationToken: string | undefined;
      let hasMore = true;
      while (hasMore) {
        const response = await signedFetch("GET", undefined, undefined, {
          "list-type": "2",
          ...(continuationToken ? { "continuation-token": continuationToken } : {}),
        });
        if (!response.ok) throw new Error(`S3-listning fejlede (${response.status}).`);
        const page = parseListBucketResult(await response.text());
        for (const key of page.keys) {
          if (seenKeys.has(key)) throw new Error("S3-listning returnerede en dubletnøgle.");
          seenKeys.add(key);
          keys.push(key);
        }
        if (!page.truncated) {
          hasMore = false;
        } else {
          if (!page.nextToken || seenTokens.has(page.nextToken)) {
            throw new Error("S3-listning har ugyldig eller gentaget pagination.");
          }
          seenTokens.add(page.nextToken);
          continuationToken = page.nextToken;
        }
      }
      return keys.sort();
    },
  };
}
