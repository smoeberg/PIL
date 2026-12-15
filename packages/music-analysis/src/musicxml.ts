export type Rational = { numerator: number; denominator: number };

export type NormalizedMeasure = {
  id: string;
  partId: string;
  index: number;
  sourceNumber: string | null;
  duration: Rational;
  staffIds: string[];
  voiceIds: string[];
  noteCount: number;
};

export type NormalizedNoteEvent = {
  /** Deterministic within this immutable PieceVersion; never use across score versions. */
  id: string;
  partId: string;
  measureId: string;
  staffId: string;
  voiceId: string;
  onset: Rational;
  duration: Rational;
  /** Written pitch as encoded by MusicXML, before key-signature/measure accidental inheritance. */
  pitch: { step: "A" | "B" | "C" | "D" | "E" | "F" | "G"; alter: number; octave: number } | null;
  /** Effective written pitch after key signature and in-measure accidental state; not instrument-transposed. */
  effectivePitch: { step: "A" | "B" | "C" | "D" | "E" | "F" | "G"; alter: number; octave: number } | null;
  isRest: boolean;
  isGrace: boolean;
  isChordTone: boolean;
  tieStart: boolean;
  tieStop: boolean;
};

export type NormalizedMusicStructure = {
  schema: "pil.music-structure";
  version: 1;
  sourceFormat: "musicxml";
  parts: { id: string; name: string | null }[];
  measures: NormalizedMeasure[];
  events: NormalizedNoteEvent[];
};

type XmlNode = { name: string; attributes: Record<string, string>; children: XmlNode[]; text: string };

const MAX_XML_BYTES = 5 * 1024 * 1024;
const MAX_XML_NODES = 250_000;
const MAX_XML_DEPTH = 64;
const MAX_MEASURES = 5_000;
const MAX_NOTES = 100_000;
const MAX_DIVISIONS = 1_000_000;

function fail(message: string): never {
  throw new Error("Invalid MusicXML: " + message);
}

function localName(name: string): string {
  const separator = name.lastIndexOf(":");
  return separator === -1 ? name : name.slice(separator + 1);
}

function decodeEntities(value: string): string {
  if (/&(?!#x[0-9a-f]+;|#[0-9]+;|amp;|lt;|gt;|quot;|apos;)/i.test(value)) return fail("unescaped or unsupported entity reference");
  return value.replace(/&([^;]+);/g, (_match, entity: string) => {
    const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
    if (entity in named) return named[entity]!;
    let codePoint: number;
    if (/^#x[0-9a-f]+$/i.test(entity)) codePoint = Number.parseInt(entity.slice(2), 16);
    else if (/^#[0-9]+$/.test(entity)) codePoint = Number.parseInt(entity.slice(1), 10);
    else return fail("unsupported entity &" + entity + ";");
    if (!Number.isInteger(codePoint) || codePoint < 1 || codePoint > 0x10ffff ||
      (codePoint >= 0xd800 && codePoint <= 0xdfff) ||
      (codePoint < 0x20 && ![0x09, 0x0a, 0x0d].includes(codePoint))) {
      return fail("invalid XML character reference");
    }
    return String.fromCodePoint(codePoint);
  });
}

function readMarkupEnd(xml: string, start: number): number {
  let quote: string | null = null;
  let subsetDepth = 0;
  for (let index = start; index < xml.length; index += 1) {
    const character = xml[index]!;
    if (quote) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") { quote = character; continue; }
    if (character === "[") subsetDepth += 1;
    else if (character === "]") subsetDepth = Math.max(0, subsetDepth - 1);
    else if (character === ">" && subsetDepth === 0) return index;
  }
  return fail("unterminated markup");
}

function parseAttributes(source: string): { name: string; attributes: Record<string, string>; selfClosing: boolean } {
  const nameMatch = source.match(/^([A-Za-z_][\w:.-]*)/);
  if (!nameMatch) return fail("invalid element name");
  const name = nameMatch[1]!;
  let rest = source.slice(name.length);
  const attributes: Record<string, string> = {};
  let selfClosing = false;
  while (rest.trim()) {
    rest = rest.trimStart();
    if (rest.startsWith("/")) {
      if (rest.slice(1).trim()) return fail("unexpected content after self-closing marker");
      selfClosing = true;
      rest = "";
      break;
    }
    const match = rest.match(/^([A-Za-z_][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/);
    if (!match) return fail("malformed attribute");
    const attributeName = match[1]!;
    if (Object.hasOwn(attributes, attributeName)) return fail("duplicate attribute " + attributeName);
    const attributeValue = match[3] ?? match[4] ?? "";
    if (attributeValue.includes("<")) return fail("less-than signs are not allowed in attribute values");
    attributes[attributeName] = decodeEntities(attributeValue);
    rest = rest.slice(match[0].length);
  }
  return { name, attributes, selfClosing };
}

function parseXml(xml: string): XmlNode {
  if (Buffer.byteLength(xml, "utf8") > MAX_XML_BYTES) return fail("file exceeds the 5 MiB import limit");
  if (xml.includes("\u0000")) return fail("NUL characters are not allowed");
  const stack: XmlNode[] = [];
  let root: XmlNode | null = null;
  let nodeCount = 0;
  let index = xml.charCodeAt(0) === 0xfeff ? 1 : 0;

  const appendText = (raw: string) => {
    if (!stack.length) {
      if (raw.trim()) fail("text outside the document root");
      return;
    }
    stack[stack.length - 1]!.text += decodeEntities(raw);
  };

  while (index < xml.length) {
    if (xml[index] !== "<") {
      const next = xml.indexOf("<", index);
      const end = next === -1 ? xml.length : next;
      appendText(xml.slice(index, end));
      index = end;
      continue;
    }
    if (xml.startsWith("<!--", index)) {
      const end = xml.indexOf("-->", index + 4);
      if (end === -1) return fail("unterminated comment");
      if (xml.slice(index + 4, end).includes("--")) return fail("invalid comment");
      index = end + 3;
      continue;
    }
    if (xml.startsWith("<![CDATA[", index)) {
      const end = xml.indexOf("]]>", index + 9);
      if (end === -1) return fail("unterminated CDATA section");
      if (!stack.length) return fail("CDATA outside the document root");
      stack[stack.length - 1]!.text += xml.slice(index + 9, end);
      index = end + 3;
      continue;
    }
    if (xml.startsWith("<?", index)) {
      const end = xml.indexOf("?>", index + 2);
      if (end === -1) return fail("unterminated processing instruction");
      const instruction = xml.slice(index + 2, end).trim();
      if (stack.length || !/^xml(?:\s|$)/i.test(instruction)) return fail("processing instructions are not supported");
      index = end + 2;
      continue;
    }
    if (/^<!DOCTYPE\b/i.test(xml.slice(index, index + 10))) {
      const end = readMarkupEnd(xml, index + 2);
      const declaration = xml.slice(index + 2, end);
      if (declaration.includes("[")) return fail("DOCTYPE internal subsets are not supported");
      index = end + 1;
      continue;
    }
    if (xml.startsWith("<!", index)) return fail("unsupported XML declaration");
    if (xml.startsWith("</", index)) {
      const end = xml.indexOf(">", index + 2);
      if (end === -1) return fail("unterminated closing tag");
      const name = xml.slice(index + 2, end).trim();
      const current = stack.pop();
      if (!current || current.name !== name) return fail("mismatched closing tag");
      index = end + 1;
      continue;
    }
    const end = readMarkupEnd(xml, index + 1);
    const parsed = parseAttributes(xml.slice(index + 1, end));
    nodeCount += 1;
    if (nodeCount > MAX_XML_NODES) return fail("document contains too many XML elements");
    const node: XmlNode = { name: parsed.name, attributes: parsed.attributes, children: [], text: "" };
    if (stack.length) stack[stack.length - 1]!.children.push(node);
    else if (root) return fail("document contains multiple root elements");
    else root = node;
    if (!parsed.selfClosing) {
      stack.push(node);
      if (stack.length > MAX_XML_DEPTH) return fail("document nesting is too deep");
    }
    index = end + 1;
  }
  if (stack.length) return fail("unclosed XML element");
  if (!root) return fail("document is empty");
  return root;
}

function children(node: XmlNode, name: string): XmlNode[] {
  return node.children.filter((child) => localName(child.name) === name);
}
function firstChild(node: XmlNode, name: string): XmlNode | undefined { return children(node, name)[0]; }
function childText(node: XmlNode, name: string): string | undefined { return firstChild(node, name)?.text.trim(); }

function integerText(value: string | undefined, label: string, minimum = 0): number {
  if (!value || !/^-?\d+$/.test(value.trim())) return fail(label + " must be an integer");
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < minimum) return fail(label + " is outside the supported range");
  return parsed;
}

function gcd(a: number, b: number): number {
  let left = Math.abs(a);
  let right = Math.abs(b);
  while (right) [left, right] = [right, left % right];
  return left || 1;
}
function rational(numerator: number, denominator: number): Rational {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator) || denominator <= 0) {
    return fail("musical duration exceeds the supported numeric range");
  }
  const divisor = gcd(numerator, denominator);
  return { numerator: numerator / divisor, denominator: denominator / divisor };
}
function add(left: Rational, right: Rational): Rational {
  return rational(left.numerator * right.denominator + right.numerator * left.denominator,
    left.denominator * right.denominator);
}
function subtract(left: Rational, right: Rational): Rational {
  const numerator = left.numerator * right.denominator - right.numerator * left.denominator;
  if (numerator < 0) return fail("backup moves before the beginning of a measure");
  return rational(numerator, left.denominator * right.denominator);
}
function compare(left: Rational, right: Rational): number {
  const difference = left.numerator * right.denominator - right.numerator * left.denominator;
  if (!Number.isSafeInteger(difference)) return fail("musical duration exceeds the supported numeric range");
  return Math.sign(difference);
}


type PitchStep = "A" | "B" | "C" | "D" | "E" | "F" | "G";
type KeyAlterations = Partial<Record<PitchStep, number>>;

function keySignatureAlterations(fifths: number): KeyAlterations {
  if (!Number.isInteger(fifths) || fifths < -7 || fifths > 7) return fail("key signature fifths must be between -7 and 7");
  const alterations: KeyAlterations = {};
  const sharps: PitchStep[] = ["F", "C", "G", "D", "A", "E", "B"];
  const flats: PitchStep[] = ["B", "E", "A", "D", "G", "C", "F"];
  const order = fifths >= 0 ? sharps : flats;
  for (const step of order.slice(0, Math.abs(fifths))) alterations[step] = fifths >= 0 ? 1 : -1;
  return alterations;
}

function accidentalAlteration(value: string): number {
  const alterations: Record<string, number> = {
    sharp: 1, natural: 0, flat: -1, "double-sharp": 2, "sharp-sharp": 2,
    "flat-flat": -2, "natural-sharp": 1, "natural-flat": -1,
  };
  if (!(value in alterations)) return fail("unsupported accidental " + value);
  return alterations[value]!;
}

function measureDuration(
  measure: XmlNode,
  initialDivisions: number,
  partIndex: number,
  measureIndex: number,
  partId: string,
  keySignatures: Map<string, KeyAlterations>,
) {
  let divisions = initialDivisions;
  let cursor: Rational = { numerator: 0, denominator: 1 };
  let maximum: Rational = cursor;
  let noteCount = 0;
  let eventIndex = 0;
  let previousOnset: Rational = cursor;
  const staffs = new Set<string>();
  const voices = new Set<string>();
  const events: NormalizedNoteEvent[] = [];
  // Accidentals carry through the measure for the same staff, step and octave, across voices.
  const accidentalState = new Map<string, number>();
  for (const child of measure.children) {
    const name = localName(child.name);
    if (name === "attributes") {
      const value = childText(child, "divisions");
      if (value !== undefined) {
        divisions = integerText(value, "divisions", 1);
        if (divisions > MAX_DIVISIONS) return fail("divisions exceeds the supported limit");
      }
      for (const keyNode of children(child, "key")) {
        const fifthsText = childText(keyNode, "fifths");
        if (fifthsText === undefined) {
          if (firstChild(keyNode, "key-step")) return fail("nontraditional key signatures are not supported");
          continue;
        }
        const fifths = integerText(fifthsText, "key signature fifths", -7);
        if (fifths > 7) return fail("key signature fifths must be between -7 and 7");
        const alterations = keySignatureAlterations(fifths);
        const staffNumber = keyNode.attributes.number;
        if (staffNumber !== undefined) {
          integerText(staffNumber, "key signature staff", 1);
          keySignatures.set(staffNumber, alterations);
        } else {
          keySignatures.clear();
          keySignatures.set("*", alterations);
        }
        accidentalState.clear();
      }
    } else if (name === "backup" || name === "forward") {
      const duration = integerText(childText(child, "duration"), name + " duration", 1);
      const delta = rational(duration, divisions);
      cursor = name === "backup" ? subtract(cursor, delta) : add(cursor, delta);
      if (compare(cursor, maximum) > 0) maximum = cursor;
    } else if (name === "note") {
      const grace = Boolean(firstChild(child, "grace"));
      const chord = Boolean(firstChild(child, "chord"));
      const rest = Boolean(firstChild(child, "rest"));
      if (!grace) {
        noteCount += 1;
        if (noteCount > MAX_NOTES) return fail("measure contains too many notes");
      }
      const staffNumber = childText(child, "staff") ?? "1";
      const voiceNumber = childText(child, "voice") ?? "1";
      const staffId = "staff-" + (partIndex + 1) + "-" + staffNumber;
      const voiceId = "voice-" + (partIndex + 1) + "-" + staffNumber + "-" + voiceNumber;
      staffs.add(staffId);
      voices.add(voiceId);
      const onset = chord ? previousOnset : cursor;
      if (!chord) previousOnset = cursor;
      const rawDuration = grace ? 0 : integerText(childText(child, "duration"), "note duration", 1);
      const duration = rational(rawDuration, divisions);
      const pitchNode = firstChild(child, "pitch");
      let pitch: NormalizedNoteEvent["pitch"] = null;
      let effectivePitch: NormalizedNoteEvent["effectivePitch"] = null;
      if (pitchNode) {
        const step = childText(pitchNode, "step");
        if (!step || !["A", "B", "C", "D", "E", "F", "G"].includes(step)) return fail("note pitch step must be A-G");
        const octave = integerText(childText(pitchNode, "octave"), "pitch octave", 0);
        if (octave > 9) return fail("pitch octave is outside the supported range");
        const alterText = childText(pitchNode, "alter");
        const alter = alterText === undefined ? 0 : Number(alterText);
        if (!Number.isSafeInteger(alter) || alter < -2 || alter > 2) return fail("pitch alteration is outside the supported range");
        const pitchStep = step as PitchStep;
        const accidentalText = childText(child, "accidental");
        const displayedAlter = accidentalText === undefined ? undefined : accidentalAlteration(accidentalText);
        if (displayedAlter !== undefined && alterText !== undefined && displayedAlter !== alter) {
          return fail("pitch alteration conflicts with the displayed accidental");
        }
        const accidentalKey = staffNumber + ":" + pitchStep + ":" + octave;
        const keyAlter = keySignatures.get(staffNumber)?.[pitchStep] ?? keySignatures.get("*")?.[pitchStep] ?? 0;
        const effectiveAlter = alterText !== undefined ? alter : displayedAlter !== undefined
          ? displayedAlter : accidentalState.get(accidentalKey) ?? keyAlter;
        if (alterText !== undefined || displayedAlter !== undefined) accidentalState.set(accidentalKey, effectiveAlter);
        pitch = { step: pitchStep, alter, octave };
        effectivePitch = { step: pitchStep, alter: effectiveAlter, octave };
      }
      const ties = children(child, "tie").map((tie) => tie.attributes.type);
      const measureId = "measure-" + (partIndex + 1) + "-" + (measureIndex + 1);
      eventIndex += 1;
      events.push({
        id: "event-" + (partIndex + 1) + "-" + (measureIndex + 1) + "-" + eventIndex,
        partId,
        measureId,
        staffId,
        voiceId,
        onset,
        duration,
        pitch,
        effectivePitch,
        isRest: rest,
        isGrace: grace,
        isChordTone: chord,
        tieStart: ties.includes("start"),
        tieStop: ties.includes("stop"),
      });
      if (!grace) {
        const eventEnd = add(onset, duration);
        if (compare(eventEnd, maximum) > 0) maximum = eventEnd;
        if (!chord) cursor = eventEnd;
      }
    }
  }
  return { divisions, duration: maximum, noteCount, staffIds: [...staffs].sort(), voiceIds: [...voices].sort(), events };
}
/**
 * Reads the structural subset needed by Pil's stable, version-bound passage anchors.
 * External DTDs are ignored and never fetched; entity declarations and internal subsets are rejected.
 * Rendering remains the responsibility of the original MusicXML source and a dedicated notation viewer.
 */
export function parseMusicXml(xml: string): NormalizedMusicStructure {
  const root = parseXml(xml);
  if (localName(root.name) !== "score-partwise") return fail("only MusicXML score-partwise documents are supported");
  const partNames = new Map<string, string>();
  const partList = firstChild(root, "part-list");
  if (partList) {
    for (const scorePart of children(partList, "score-part")) {
      const id = scorePart.attributes.id;
      if (id) partNames.set(id, childText(scorePart, "part-name") ?? "");
    }
  }
  const sourceParts = children(root, "part");
  if (!sourceParts.length) return fail("document contains no parts");
  const seenPartIds = new Set<string>();
  const parts: NormalizedMusicStructure["parts"] = [];
  const measures: NormalizedMeasure[] = [];
  const events: NormalizedNoteEvent[] = [];
  let totalMeasures = 0;
  let totalNotes = 0;
  if (sourceParts.length > 128) return fail("document contains too many parts");
  sourceParts.forEach((part, partIndex) => {
    const partId = part.attributes.id;
    if (!partId) return fail("each part must have an id");
    if (seenPartIds.has(partId)) return fail("duplicate part id " + partId);
    seenPartIds.add(partId);
    parts.push({ id: partId, name: partNames.get(partId) || null });
    let divisions = 1;
    const keySignatures = new Map<string, KeyAlterations>([["*", {}]]);
    const sourceMeasures = children(part, "measure");
    if (!sourceMeasures.length) return fail("part " + partId + " contains no measures");
    for (const [measureIndex, measure] of sourceMeasures.entries()) {
      totalMeasures += 1;
      if (totalMeasures > MAX_MEASURES) return fail("document contains too many measures");
      const result = measureDuration(measure, divisions, partIndex, measureIndex, partId, keySignatures);
      totalNotes += result.noteCount;
      if (events.length + result.events.length > MAX_NOTES) return fail("document contains too many note events");
      events.push(...result.events);
      if (totalNotes > MAX_NOTES) return fail("document contains too many notes");
      divisions = result.divisions;
      measures.push({
        id: "measure-" + (partIndex + 1) + "-" + (measureIndex + 1),
        partId,
        index: measureIndex + 1,
        sourceNumber: measure.attributes.number ?? null,
        duration: result.duration,
        staffIds: result.staffIds,
        voiceIds: result.voiceIds,
        noteCount: result.noteCount,
      });
    }
  });
  return { schema: "pil.music-structure", version: 1, sourceFormat: "musicxml", parts, measures, events };
}
