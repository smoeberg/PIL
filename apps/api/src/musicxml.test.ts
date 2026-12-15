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


test("normalizes stable note events with pitch, onset, duration, voice and chord position", () => {
  const xml = score('<part id="P1"><measure number="1"><attributes><divisions>4</divisions></attributes>' +
    '<note><pitch><step>C</step><alter>1</alter><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff><tie type="start"/></note>' +
    '<note><chord/><pitch><step>E</step><octave>4</octave></pitch><duration>2</duration><voice>1</voice><staff>1</staff></note>' +
    '<note><rest/><duration>4</duration><voice>1</voice><staff>1</staff></note></measure></part>');
  const first = parseMusicXml(xml);
  const second = parseMusicXml(xml);
  assert.equal(first.events.length, 3);
  assert.deepEqual(first.events, second.events);
  assert.deepEqual(first.events[0], {
    id: "event-1-1-1", partId: "P1", measureId: "measure-1-1",
    staffId: "staff-1-1", voiceId: "voice-1-1-1",
    onset: { numerator: 0, denominator: 1 }, duration: { numerator: 1, denominator: 2 },
    pitch: { step: "C", alter: 1, octave: 4 }, effectivePitch: { step: "C", alter: 1, octave: 4 }, isRest: false, isGrace: false,
    isChordTone: false, tieStart: true, tieStop: false,
  });
  assert.deepEqual(first.events[1]!.onset, { numerator: 0, denominator: 1 });
  assert.equal(first.events[1]!.isChordTone, true);
  assert.equal(first.events[2]!.isRest, true);
  assert.equal(first.events[2]!.pitch, null);
  assert.deepEqual(first.events[2]!.onset, { numerator: 1, denominator: 2 });
});

test("normalizes grace notes without advancing the rhythmic cursor and records tie stop", () => {
  const xml = score('<part id="P1"><measure number="1"><attributes><divisions>2</divisions></attributes>' +
    '<note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice></note>' +
    '<note><grace/><pitch><step>E</step><octave>5</octave></pitch><voice>1</voice></note>' +
    '<note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><voice>1</voice><tie type="stop"/></note>' +
    '</measure></part>');
  const events = parseMusicXml(xml).events;
  assert.equal(events.length, 3);
  assert.equal(events[1]!.isGrace, true);
  assert.deepEqual(events[1]!.duration, { numerator: 0, denominator: 1 });
  assert.deepEqual(events[1]!.onset, { numerator: 1, denominator: 1 });
  assert.equal(events[2]!.tieStop, true);
  assert.deepEqual(events[2]!.onset, { numerator: 1, denominator: 1 });
});

test("rejects malformed written pitch values in note events", () => {
  const xml = score('<part id="P1"><measure number="1"><note><pitch><step>H</step><octave>4</octave></pitch><duration>1</duration></note></measure></part>');
  assert.throws(() => parseMusicXml(xml), /pitch step must be A-G/);
});


test("resolves key signatures and carries local accidentals across voices within a measure", () => {
  const xml = score('<part id="P1">' +
    '<measure number="1"><attributes><key><fifths>1</fifths><mode>major</mode></key></attributes>' +
    '<note><pitch><step>F</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><staff>1</staff></note>' +
    '<note><pitch><step>F</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><staff>1</staff><accidental>natural</accidental></note>' +
    '<note><pitch><step>F</step><octave>4</octave></pitch><duration>1</duration><voice>2</voice><staff>1</staff></note>' +
    '</measure>' +
    '<measure number="2"><note><pitch><step>F</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><staff>1</staff></note></measure>' +
    '</part>');
  const events = parseMusicXml(xml).events;
  assert.deepEqual(events.map((event) => event.effectivePitch?.alter), [1, 0, 0, 1]);
  // The source pitch remains intact; effectivePitch is a separate, resolved representation.
  assert.deepEqual(events[0]!.pitch, { step: "F", alter: 0, octave: 4 });
  assert.deepEqual(events[0]!.effectivePitch, { step: "F", alter: 1, octave: 4 });
});

test("supports flat key signatures, explicit local sharps, and resets accidentals at barlines", () => {
  const xml = score('<part id="P1">' +
    '<measure number="1"><attributes><key><fifths>-2</fifths></key></attributes>' +
    '<note><pitch><step>B</step><octave>4</octave></pitch><duration>1</duration></note>' +
    '<note><pitch><step>C</step><alter>1</alter><octave>4</octave></pitch><duration>1</duration></note>' +
    '<note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note>' +
    '</measure>' +
    '<measure number="2"><note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note></measure>' +
    '</part>');
  const events = parseMusicXml(xml).events;
  assert.deepEqual(events.map((event) => event.effectivePitch?.alter), [-1, 1, 1, 0]);
});

test("rejects unsupported custom key signatures and contradictory accidental metadata", () => {
  const customKey = score('<part id="P1"><measure><attributes><key><key-step>C</key-step><key-alter>0.5</key-alter></key></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note></measure></part>');
  assert.throws(() => parseMusicXml(customKey), /nontraditional key signatures are not supported/);
  const conflict = score('<part id="P1"><measure><note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><accidental>natural</accidental><duration>1</duration></note></measure></part>');
  assert.throws(() => parseMusicXml(conflict), /conflicts with the displayed accidental/);
});
