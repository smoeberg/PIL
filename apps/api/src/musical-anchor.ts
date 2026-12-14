import type { NormalizedMeasure } from "./musicxml.js";

/**
 * ADR 0003: Format for musikalske passageankre.
 * Ankre er versionsstyrede og nodeversionsbundne: de peger på takter og
 * rationelle tidspositioner i Pil's normaliserede musikmodel, aldrig på
 * skærmkoordinater eller trykte taktnumre.
 */

export const MUSICAL_ANCHOR_SCHEMA = "pil.musical-anchor";
export const MUSICAL_ANCHOR_VERSION = 1;

export type Rational = { numerator: number; denominator: number };

export type MusicalAnchorPosition = {
  measureId: string;
  offset?: Rational;
  staffId?: string;
  voiceId?: string;
};

export type MusicalAnchor = {
  schema: typeof MUSICAL_ANCHOR_SCHEMA;
  version: typeof MUSICAL_ANCHOR_VERSION;
  pieceVersionId: string;
  selection:
    | { type: "point"; start: MusicalAnchorPosition }
    | { type: "range"; start: MusicalAnchorPosition; end: MusicalAnchorPosition };
  hand?: "left" | "right" | "both";
};

export class AnchorValidationError extends Error {}

function isRational(value: unknown): value is Rational {
  return (
    typeof value === "object" && value !== null &&
    Number.isInteger((value as Rational).numerator) &&
    Number.isInteger((value as Rational).denominator)
  );
}

function readRational(value: unknown, measureId: string, measureDuration: Rational, label: string): Rational {
  if (!isRational(value)) {
    throw new AnchorValidationError(`${label}: offset skal være en rationel brøk med heltal.`);
  }
  if (value.denominator <= 0) {
    throw new AnchorValidationError(`${label}: nævneren i offset skal være større end nul.`);
  }
  const start = value.numerator / value.denominator;
  const limit = measureDuration.numerator / measureDuration.denominator;
  if (start < 0 || start > limit) {
    throw new AnchorValidationError(`${label}: offset ${value.numerator}/${value.denominator} ligger uden for takt ${measureId}'s varighed.`);
  }
  return value;
}

function readPosition(
  value: unknown,
  label: string,
  structure: { measures: NormalizedMeasure[] },
  measureIndex: Map<string, { measure: NormalizedMeasure }>,
): MusicalAnchorPosition {
  if (typeof value !== "object" || value === null) {
    throw new AnchorValidationError(`${label} skal være et objekt.`);
  }
  const position = value as Record<string, unknown>;
  if (typeof position.measureId !== "string" || !measureIndex.has(position.measureId)) {
    throw new AnchorValidationError(`${label}: measureId findes ikke i nodeversionens normaliserede struktur.`);
  }
  const measure = measureIndex.get(position.measureId)!.measure;
  const staffIds = new Set(measure.staffIds);
  const voiceIds = new Set(measure.voiceIds);
  if (position.staffId !== undefined && (!staffIds.has(String(position.staffId)))) {
    throw new AnchorValidationError(`${label}: staffId findes ikke i takt ${position.measureId}.`);
  }
  if (position.voiceId !== undefined && (!voiceIds.has(String(position.voiceId)))) {
    throw new AnchorValidationError(`${label}: voiceId findes ikke i takt ${position.measureId}.`);
  }
  const offset = position.offset === undefined
    ? { numerator: 0, denominator: 1 }
    : readRational(position.offset, position.measureId, measure.duration, label);
  return {
    measureId: position.measureId,
    offset,
    ...(position.staffId !== undefined ? { staffId: String(position.staffId) } : {}),
    ...(position.voiceId !== undefined ? { voiceId: String(position.voiceId) } : {}),
  };
}

function positionToQuarters(position: MusicalAnchorPosition): number {
  const offset = position.offset ?? { numerator: 0, denominator: 1 };
  return offset.numerator / offset.denominator;
}

/**
 * Validerer et anker mod ADR 0003 og nodeversionens normaliserede struktur.
 * Kaster AnchorValidationError med en dansk, brugbar fejlbesked ved ugyldighed.
 */
export function parseMusicalAnchor(value: unknown, structure: { measures: NormalizedMeasure[] }, expectedPieceVersionId: string): MusicalAnchor {
  if (typeof value !== "object" || value === null) {
    throw new AnchorValidationError("Ankeret skal være et objekt.");
  }
  const anchor = value as Record<string, unknown>;
  if (anchor.schema !== MUSICAL_ANCHOR_SCHEMA) {
    throw new AnchorValidationError(`Ankeret skal bruge skemaet "${MUSICAL_ANCHOR_SCHEMA}".`);
  }
  if (anchor.version !== MUSICAL_ANCHOR_VERSION) {
    throw new AnchorValidationError(`Ankerformat version ${String(anchor.version)} understøttes ikke.`);
  }
  if (anchor.pieceVersionId !== expectedPieceVersionId) {
    throw new AnchorValidationError("Ankeret peger på en anden nodeversion end konteksten.");
  }
  if (anchor.hand !== undefined && !["left", "right", "both"].includes(String(anchor.hand))) {
    throw new AnchorValidationError("hand skal være left, right eller both.");
  }

  const selection = anchor.selection;
  if (typeof selection !== "object" || selection === null) {
    throw new AnchorValidationError("Ankeret mangler selection.");
  }
  const rawSelection = selection as Record<string, unknown>;
  const measureIndex = new Map(structure.measures.map((measure) => [measure.id, { measure }]));

  if (rawSelection.type === "point") {
    const start = readPosition(rawSelection.start, "selection.start", structure, measureIndex);
    const parsed: MusicalAnchor = {
      schema: MUSICAL_ANCHOR_SCHEMA,
      version: MUSICAL_ANCHOR_VERSION,
      pieceVersionId: expectedPieceVersionId,
      selection: { type: "point", start },
    };
    if (anchor.hand !== undefined) parsed.hand = anchor.hand as MusicalAnchor["hand"];
    return parsed;
  }

  if (rawSelection.type === "range") {
    const start = readPosition(rawSelection.start, "selection.start", structure, measureIndex);
    const end = readPosition(rawSelection.end, "selection.end", structure, measureIndex);
    const startQuarters = positionToQuarters(start);
    const endQuarters = positionToQuarters(end);
    const startIndex = structure.measures.findIndex((measure) => measure.id === start.measureId);
    const endIndex = structure.measures.findIndex((measure) => measure.id === end.measureId);
    if (startIndex > endIndex || (startIndex === endIndex && startQuarters > endQuarters)) {
      throw new AnchorValidationError("Startpositionen må ikke ligge efter slutpositionen.");
    }
    const parsed: MusicalAnchor = {
      schema: MUSICAL_ANCHOR_SCHEMA,
      version: MUSICAL_ANCHOR_VERSION,
      pieceVersionId: expectedPieceVersionId,
      selection: { type: "range", start, end },
    };
    if (anchor.hand !== undefined) parsed.hand = anchor.hand as MusicalAnchor["hand"];
    return parsed;
  }

  throw new AnchorValidationError('selection.type skal være "point" eller "range".');
}

/**
 * Validerer et valgfrit anker (fx på et øvetrin): undefined/null tillades,
 * ellers skal det følge formatet.
 */
export function parseOptionalMusicalAnchor(
  value: unknown,
  structure: { measures: NormalizedMeasure[] } | null,
  expectedPieceVersionId: string,
): MusicalAnchor | null {
  if (value === undefined || value === null) return null;
  if (!structure) {
    throw new AnchorValidationError("Ankre kan først bruges, når nodeversionen har en importeret nodestruktur.");
  }
  return parseMusicalAnchor(value, structure, expectedPieceVersionId);
}
