import test from "node:test";
import assert from "node:assert/strict";
import { parseMusicXml } from "./musicxml.js";

const score = (body: string) =>
  '<?xml version="1.0" encoding="UTF-8"?>' +
  '<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">' +
  '<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>Klaver</part-name></score-part></part-list>' +
  body + '</score-partwise>';

test("normalizes pickup duration, voices and rational quarter-note positions", () => {
  const xml = score(
    '<part id="P1"><measure number="pickup"><attributes><divisions>2</divisions></attributes>' +
    '<note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><staff>1</staff></note></measure>' +
    '<measure number="1"><note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>' +
    '<backup><duration>2</duration></backup><note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><voice>2</voice><staff>2</staff></note>' +
    '<forward><duration>3</duration></forward></measure></part>'
  );
  const result = parseMusicXml(xml);
  assert.equal(result.schema, "pil.music-structure");
  assert.deepEqual(result.parts, [{ id: "P1", name: "Klaver" }]);
  assert.equal(result.measures.length, 2);
  assert.equal(result.measures[0]!.sourceNumber, "pickup");
  assert.deepEqual(result.measures[0]!.duration, { numerator: 1, denominator: 2 });
  assert.equal(result.measures[1]!.id, "measure-1-2");
  assert.deepEqual(result.measures[1]!.duration, { numerator: 2, denominator: 1 });
  assert.deepEqual(result.measures[1]!.staffIds, ["staff-1-1", "staff-1-2"]);
  assert.deepEqual(result.measures[1]!.voiceIds, ["voice-1-1-1", "voice-1-2-2"]);
  assert.equal(result.measures[1]!.noteCount, 2);
});

test("chord notes do not advance the measure cursor", () => {
  const xml = score('<part id="P1"><measure number="1"><attributes><divisions>4</divisions></attributes>' +
    '<note><pitch><step>C</step><octave>4</octave></pitch><duration>4</duration></note>' +
    '<note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>4</duration></note></measure></part>');
  const result = parseMusicXml(xml);
  assert.deepEqual(result.measures[0]!.duration, { numerator: 1, denominator: 1 });
  assert.equal(result.measures[0]!.noteCount, 2);
});

test("repeated and non-numeric printed measure labels are not used as IDs", () => {
  const xml = score('<part id="P1"><measure number="A"><note><rest/><duration>1</duration></note></measure>' +
    '<measure number="A"><note><rest/><duration>1</duration></note></measure></part>');
  const result = parseMusicXml(xml);
  assert.equal(result.measures[0]!.sourceNumber, "A");
  assert.equal(result.measures[1]!.sourceNumber, "A");
  assert.notEqual(result.measures[0]!.id, result.measures[1]!.id);
});

test("rejects malformed XML, wrong score type and unsupported entity declarations", () => {
  assert.throws(() => parseMusicXml("<score-partwise><part id='P1'></score-partwise>"), /mismatched closing tag/);
  assert.throws(() => parseMusicXml("<score-timewise/>"), /score-partwise/);
  assert.throws(() => parseMusicXml("<!DOCTYPE score-partwise [<!ENTITY x SYSTEM 'file:///etc/passwd'>]><score-partwise/>"), /internal subsets/);
  assert.throws(() => parseMusicXml("<score-partwise>&external;</score-partwise>"), /unsupported entity/);
});

test("rejects invalid durations and backup before the beginning of a measure", () => {
  assert.throws(() => parseMusicXml(score("<part id='P1'><measure><note><duration>0</duration></note></measure></part>")), /note duration/);
  assert.throws(() => parseMusicXml(score("<part id='P1'><measure><backup><duration>1</duration></backup></measure></part>")), /backup moves before/);
});

test("rejects empty documents and excessive input size", () => {
  assert.throws(() => parseMusicXml("  "), /empty/);
  assert.throws(() => parseMusicXml(" ".repeat(5 * 1024 * 1024 + 1)), /5 MiB/);
});
