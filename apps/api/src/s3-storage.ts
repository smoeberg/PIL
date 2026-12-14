import { createHash, createHmac, randomUUID } from "node:crypto";
import type { SourceStorage, StoredSource } from "./source-storage.js";

export type S3StorageOptions = {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
};

const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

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

/**
 * Signerer en S3-request med AWS Signature Version 4 (service "s3").
 * Kanonisk request følger AWS' spec: kun host, x-amz-content-sha256 og
 * x-amz-date signeres, og payload-hash er SHA-256 af body (tom body = hash
 * af tom streng). Path-style og virtual-host-style understøttes via path.
 */
export function signS3Request(
  options: S3StorageOptions,
  request: {
    method: string;
    host: string;
    path: string;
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
    "",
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

/**
 * S3-kompatibelt objektlager (MinIO, AWS S3 m.fl.) til private filer.
 * Nøglerne genereres af serveren og aldrig ud fra uploadede filnavne.
 * Filernes adgangsstyring sker via API'et – lageret er kun tilgængeligt
 * for serveren med adgangsnøgle, aldrig som offentlig web-mappe.
 */
export function createS3SourceStorage(options: S3StorageOptions): SourceStorage {
  const fileFor = (key: string) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key)) {
      throw new Error("Invalid source storage key.");
    }
    return key;
  };

  const signedFetch = async (method: string, key: string, body?: Buffer): Promise<Response> => {
    const cleanKey = fileFor(key);
    const url = s3ObjectUrl(options, cleanKey);
    const payloadHash = body ? sha256Hex(body) : undefined;
    const { authorization, amzDate, contentSha256 } = signS3Request(options, {
      method,
      host: url.host,
      path: url.pathname,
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
    async put(bytes: Buffer): Promise<StoredSource> {
      const key = randomUUID();
      const response = await signedFetch("PUT", key, bytes);
      if (!response.ok) {
        throw new Error(`S3-upload fejlede (${response.status}).`);
      }
      return { key, checksum: sha256Hex(bytes), byteSize: bytes.byteLength };
    },
    async get(key: string): Promise<Buffer> {
      const response = await signedFetch("GET", key);
      if (!response.ok) {
        throw new Error(`S3-download fejlede (${response.status}).`);
      }
      return Buffer.from(await response.arrayBuffer());
    },
    async remove(key: string): Promise<void> {
      const response = await signedFetch("DELETE", key);
      if (!response.ok && response.status !== 404) {
        throw new Error(`S3-sletning fejlede (${response.status}).`);
      }
    },
  };
}
