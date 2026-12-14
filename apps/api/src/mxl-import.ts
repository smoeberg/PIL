import { inflateRawSync } from "node:zlib";
import { parseMusicXml, type NormalizedMusicStructure } from "./musicxml.js";

const MAX_ARCHIVE_BYTES = 5 * 1024 * 1024;
const MAX_ENTRIES = 64;
const MAX_ENTRY_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED = 12 * 1024 * 1024;
const MAX_COMPRESSION_RATIO = 100;
const MAX_CONTAINER_BYTES = 64 * 1024;

type ZipEntry = {
  name: string;
  method: number;
  flags: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
  externalAttributes: number;
};

export type ImportedMxl = {
  structure: NormalizedMusicStructure;
  rootfilePath: string;
  originalFilename: string;
  originalBytes: number;
  checksum: string;
  storageKey: string;
};

export interface OriginalSourceStorage {
  put(bytes: Buffer): Promise<{ key: string; checksum: string; byteSize: number }>;
  remove(key: string): Promise<void>;
}

function invalid(message: string): never {
  throw new Error("Invalid MXL archive: " + message);
}

function bounds(buffer: Buffer, offset: number, length: number, label: string): void {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 ||
      offset + length > buffer.length) invalid("truncated " + label);
}

function safeArchivePath(name: string): string {
  if (!name || name.includes("\\") || name.includes("\0") || name.startsWith("/") ||
      /^[a-z][a-z0-9+.-]*:/i.test(name)) return invalid("unsafe archive entry path");
  const directory = name.endsWith("/");
  const parts = (directory ? name.slice(0, -1) : name).split("/");
  if (!parts.length || parts.some((part) => !part || part === "." || part === "..")) {
    return invalid("unsafe archive entry path");
  }
  return parts.join("/") + (directory ? "/" : "");
}

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function readZipEntries(archive: Buffer): Map<string, Buffer> {
  if (archive.length < 22 || archive.length > MAX_ARCHIVE_BYTES) invalid("archive size is outside the allowed range");

  const minimumEocd = Math.max(0, archive.length - 22 - 0xffff);
  let eocd = -1;
  for (let offset = archive.length - 22; offset >= minimumEocd; offset -= 1) {
    if (archive.readUInt32LE(offset) === 0x06054b50) {
      const commentLength = archive.readUInt16LE(offset + 20);
      if (offset + 22 + commentLength === archive.length) { eocd = offset; break; }
    }
  }
  if (eocd < 0) invalid("end-of-central-directory record not found");

  const disk = archive.readUInt16LE(eocd + 4);
  const centralDisk = archive.readUInt16LE(eocd + 6);
  const entriesOnDisk = archive.readUInt16LE(eocd + 8);
  const entryCount = archive.readUInt16LE(eocd + 10);
  const centralSize = archive.readUInt32LE(eocd + 12);
  const centralOffset = archive.readUInt32LE(eocd + 16);
  if (disk !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount) invalid("multi-disk ZIP archives are not supported");
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) invalid("ZIP64 archives are not supported");
  if (entryCount < 1 || entryCount > MAX_ENTRIES) invalid("archive contains too many entries");
  bounds(archive, centralOffset, centralSize, "central directory");
  if (centralOffset + centralSize > eocd) invalid("central directory overlaps end record");

  const entries: ZipEntry[] = [];
  const names = new Set<string>();
  let cursor = centralOffset;
  let totalUncompressed = 0;

  for (let index = 0; index < entryCount; index += 1) {
    bounds(archive, cursor, 46, "central directory entry");
    if (archive.readUInt32LE(cursor) !== 0x02014b50) invalid("invalid central directory signature");
    const flags = archive.readUInt16LE(cursor + 8);
    const method = archive.readUInt16LE(cursor + 10);
    const crc = archive.readUInt32LE(cursor + 16);
    const compressedSize = archive.readUInt32LE(cursor + 20);
    const uncompressedSize = archive.readUInt32LE(cursor + 24);
    const nameLength = archive.readUInt16LE(cursor + 28);
    const extraLength = archive.readUInt16LE(cursor + 30);
    const commentLength = archive.readUInt16LE(cursor + 32);
    const startDisk = archive.readUInt16LE(cursor + 34);
    const externalAttributes = archive.readUInt32LE(cursor + 38);
    const localOffset = archive.readUInt32LE(cursor + 42);
    bounds(archive, cursor + 46, nameLength + extraLength + commentLength, "central directory fields");
    if (startDisk !== 0) invalid("multi-disk entries are not supported");
    if (flags & 0x0001 || flags & 0x0040) invalid("encrypted ZIP entries are not supported");
    if (method !== 0 && method !== 8) invalid("only stored and deflate ZIP entries are supported");
    if (uncompressedSize > MAX_ENTRY_BYTES) invalid("archive entry exceeds the uncompressed size limit");
    if (compressedSize === 0 ? uncompressedSize > 0 : uncompressedSize / compressedSize > MAX_COMPRESSION_RATIO) {
      invalid("archive entry compression ratio is too high");
    }
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_TOTAL_UNCOMPRESSED) invalid("archive exceeds the total uncompressed size limit");

    const rawName = archive.subarray(cursor + 46, cursor + 46 + nameLength);
    let decodedName: string;
    try {
      decodedName = new TextDecoder(flags & 0x0800 ? "utf-8" : "ascii", { fatal: true }).decode(rawName);
    } catch {
      return invalid("archive entry name has invalid encoding");
    }
    const name = safeArchivePath(decodedName);
    if (names.has(name)) invalid("duplicate archive entry name");
    names.add(name);

    // Unix file type bits are stored in the upper 16 bits of external attributes.
    const unixMode = externalAttributes >>> 16;
    if ((unixMode & 0xf000) === 0xa000) invalid("symbolic links are not allowed in MXL archives");
    if (localOffset >= centralOffset) invalid("local entry points into the central directory");
    entries.push({ name, method, flags, crc32: crc, compressedSize, uncompressedSize, localOffset, externalAttributes });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  if (cursor !== centralOffset + centralSize) invalid("central directory size does not match its entries");

  const files = new Map<string, Buffer>();
  for (const entry of entries) {
    if (entry.name.endsWith("/")) continue;
    const offset = entry.localOffset;
    bounds(archive, offset, 30, "local file header");
    if (archive.readUInt32LE(offset) !== 0x04034b50) invalid("invalid local file header signature");
    const localFlags = archive.readUInt16LE(offset + 6);
    const localMethod = archive.readUInt16LE(offset + 8);
    const localNameLength = archive.readUInt16LE(offset + 26);
    const localExtraLength = archive.readUInt16LE(offset + 28);
    if (localFlags !== entry.flags || localMethod !== entry.method) invalid("local and central headers disagree");
    bounds(archive, offset + 30, localNameLength + localExtraLength, "local file header fields");
    const localNameBytes = archive.subarray(offset + 30, offset + 30 + localNameLength);
    const localName = new TextDecoder(entry.flags & 0x0800 ? "utf-8" : "ascii", { fatal: true }).decode(localNameBytes);
    if (safeArchivePath(localName) !== entry.name) invalid("local and central entry names disagree");
    const dataStart = offset + 30 + localNameLength + localExtraLength;
    bounds(archive, dataStart, entry.compressedSize, "compressed entry data");
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > centralOffset) invalid("entry data overlaps the central directory");
    const compressed = archive.subarray(dataStart, dataEnd);
    let content: Buffer;
    try {
      content = entry.method === 0 ? Buffer.from(compressed) : inflateRawSync(compressed, { maxOutputLength: MAX_ENTRY_BYTES });
    } catch {
      return invalid("entry decompression failed or exceeded its limit");
    }
    if (content.length !== entry.uncompressedSize) invalid("entry uncompressed size does not match");
    if (crc32(content) !== entry.crc32) invalid("entry checksum does not match");
    files.set(entry.name, content);
  }
  return files;
}

function readRootfilePath(containerBytes: Buffer): string {
  if (containerBytes.length > MAX_CONTAINER_BYTES) invalid("META-INF/container.xml is too large");
  const xml = new TextDecoder("utf-8", { fatal: true }).decode(containerBytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) invalid("container XML declarations are not allowed");
  const rootfiles = [...xml.matchAll(/<(?:[\w.-]+:)?rootfile\b([^>]*)\/?\s*>/gi)];
  if (rootfiles.length !== 1) invalid("container.xml must declare exactly one rootfile");
  const attributes = rootfiles[0]![1]!;
  const match = attributes.match(/(?:^|\s)full-path\s*=\s*(["'])(.*?)\1/i);
  if (!match) invalid("container rootfile has no full-path");
  return safeArchivePath(match[2]!);
}

export async function importMxl(
  archive: Buffer,
  originalFilename: string,
  storage: OriginalSourceStorage,
): Promise<ImportedMxl> {
  const files = readZipEntries(archive);
  const container = files.get("META-INF/container.xml");
  if (!container) invalid("META-INF/container.xml is missing");
  const rootfilePath = readRootfilePath(container);
  const musicXmlBytes = files.get(rootfilePath);
  if (!musicXmlBytes) invalid("declared MusicXML rootfile is missing");
  let xml: string;
  try {
    xml = new TextDecoder("utf-8", { fatal: true }).decode(musicXmlBytes);
  } catch {
    return invalid("MusicXML rootfile must be valid UTF-8");
  }
  const structure = parseMusicXml(xml);
  const stored = await storage.put(archive);
  const safeFilename = originalFilename
    // Kontroltegn og skråstreger fjernes bevidst fra filnavnet fÃ¸r lagring.
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/\u0000-\u001f\u007f]/g, "_")
    .trim()
    .slice(0, 180) || "score.mxl";
  return {
    structure,
    rootfilePath,
    originalFilename: safeFilename,
    originalBytes: stored.byteSize,
    checksum: stored.checksum,
    storageKey: stored.key,
  };
}
