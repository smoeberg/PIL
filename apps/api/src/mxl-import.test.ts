import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { importMxl, type OriginalSourceStorage } from "./mxl-import.js";

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions></attributes>
    <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice></note>
  </measure></part>
</score-partwise>`;
const container = `<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="scores/piece.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>`;

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries: { name: string; content: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const compressed = deflateRawSync(entry.content);
    const crc = crc32(entry.content);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(entry.content.length, 22);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    locals.push(local, compressed);

    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(entry.content.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(0o100600 * 0x10000, 38);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    centrals.push(central);
    offset += local.length + compressed.length;
  }
  const centralBytes = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBytes, end]);
}

function memoryStorage(): OriginalSourceStorage & { saved?: Buffer } {
  return {
    async put(bytes) {
      this.saved = Buffer.from(bytes);
      return { key: "opaque-test-key", checksum: createHash("sha256").update(bytes).digest("hex"), byteSize: bytes.length };
    },
    async remove() { this.saved = undefined; },
  };
}

test("imports a valid MXL, parses MusicXML and stores the original archive bytes", async () => {
  const archive = makeZip([
    { name: "META-INF/container.xml", content: Buffer.from(container) },
    { name: "scores/piece.musicxml", content: Buffer.from(xml) },
  ]);
  const storage = memoryStorage();
  const result = await importMxl(archive, "../../my-score.mxl", storage);
  assert.equal(result.structure.parts[0]?.name, "Piano");
  assert.equal(result.structure.measures.length, 1);
  assert.equal(result.rootfilePath, "scores/piece.musicxml");
  assert.equal(result.originalFilename, ".._.._my-score.mxl");
  assert.equal(result.checksum, createHash("sha256").update(archive).digest("hex"));
  assert.deepEqual(storage.saved, archive);
});

test("rejects path traversal entries before reading the archive", async () => {
  const archive = makeZip([
    { name: "META-INF/container.xml", content: Buffer.from(container) },
    { name: "../piece.musicxml", content: Buffer.from(xml) },
  ]);
  await assert.rejects(() => importMxl(archive, "score.mxl", memoryStorage()), /unsafe archive entry path/);
});

test("rejects duplicate entries and missing rootfiles", async () => {
  const duplicate = makeZip([
    { name: "META-INF/container.xml", content: Buffer.from(container) },
    { name: "META-INF/container.xml", content: Buffer.from(container) },
  ]);
  await assert.rejects(() => importMxl(duplicate, "score.mxl", memoryStorage()), /duplicate archive entry/);
  const missing = makeZip([{ name: "scores/piece.musicxml", content: Buffer.from(xml) }]);
  await assert.rejects(() => importMxl(missing, "score.mxl", memoryStorage()), /container.xml is missing/);
});

test("rejects malformed container declarations and non-MusicXML rootfiles", async () => {
  const badContainer = makeZip([
    { name: "META-INF/container.xml", content: Buffer.from('<!DOCTYPE x [<!ENTITY e "x">]><container/>') },
    { name: "scores/piece.musicxml", content: Buffer.from(xml) },
  ]);
  await assert.rejects(() => importMxl(badContainer, "score.mxl", memoryStorage()), /XML declarations are not allowed/);
  const wrongRoot = makeZip([
    { name: "META-INF/container.xml", content: Buffer.from('<container><rootfile full-path="../bad.xml"/></container>') },
    { name: "bad.xml", content: Buffer.from(xml) },
  ]);
  await assert.rejects(() => importMxl(wrongRoot, "score.mxl", memoryStorage()), /unsafe archive entry path/);
});

test("rejects corrupt entry checksums", async () => {
  const archive = makeZip([
    { name: "META-INF/container.xml", content: Buffer.from(container) },
    { name: "scores/piece.musicxml", content: Buffer.from(xml) },
  ]);
  // Alter a central-directory CRC without changing the payload.
  const copy = Buffer.from(archive);
  const central = copy.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  copy.writeUInt32LE(0, central + 16);
  await assert.rejects(() => importMxl(copy, "score.mxl", memoryStorage()), /checksum does not match/);
});
