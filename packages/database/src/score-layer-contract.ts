export const SCORE_LAYER_CONTENT_SCHEMA = "pil.score-layer-content" as const;
export const SCORE_LAYER_PROPOSAL_SCHEMA = "pil.score-layer-proposal" as const;
export const SCORE_LAYER_CONTENT_VERSION = 1 as const;

export type RationalValue = { numerator: number; denominator: number };
export type ScorePitch = { step: "A" | "B" | "C" | "D" | "E" | "F" | "G"; alter: -2 | -1 | 0 | 1 | 2; octave: number };

type AnchorBase = {
  pieceVersionId: string;
  partId: string;
  measureId: string;
};
export type MeasureAnchor = AnchorBase & { type: "measure" };
export type PositionAnchor = AnchorBase & {
  type: "position";
  staffId: string;
  voiceId: string;
  onset: RationalValue;
};
export type EventAnchor = AnchorBase & {
  type: "event";
  staffId: string;
  voiceId: string;
  eventId: string;
};
export type ScoreAnchor = MeasureAnchor | PositionAnchor | EventAnchor;

export type ScoreAnnotation = {
  id: string;
  type: "annotation";
  anchor: ScoreAnchor;
  kind: "comment" | "fingering" | "highlight" | "instruction";
  text: string;
};
export type ScoreCorrection =
  | { id: string; type: "correction"; operation: "set_pitch"; target: EventAnchor; pitch: ScorePitch }
  | { id: string; type: "correction"; operation: "set_duration"; target: EventAnchor; duration: RationalValue }
  | { id: string; type: "correction"; operation: "remove_event"; target: EventAnchor }
  | {
      id: string;
      type: "correction";
      operation: "insert_note";
      target: PositionAnchor;
      note: { pitch: ScorePitch; duration: RationalValue };
    };

export type ScoreLayerEntry = ScoreAnnotation | ScoreCorrection;
export type ScoreLayerContent = {
  schema: typeof SCORE_LAYER_CONTENT_SCHEMA;
  version: typeof SCORE_LAYER_CONTENT_VERSION;
  entries: ScoreLayerEntry[];
};
export type ScoreLayerProposalChanges = {
  schema: typeof SCORE_LAYER_PROPOSAL_SCHEMA;
  version: typeof SCORE_LAYER_CONTENT_VERSION;
  targetEntryId: string;
  changes: ScoreCorrection[];
};

const MAX_ENTRIES = 1_000;
const MAX_TEXT_LENGTH = 2_000;

function invalid(path: string, message: string): never {
  throw new Error(`Invalid score-layer content at ${path}: ${message}`);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) invalid(path, "expected an object");
  return value as Record<string, unknown>;
}

function string(value: unknown, path: string, maxLength = 256): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maxLength) {
    invalid(path, `expected a non-empty string of at most ${maxLength} characters`);
  }
  return value;
}

function integer(value: unknown, path: string, minimum: number, maximum: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < minimum || value > maximum) {
    invalid(path, `expected an integer between ${minimum} and ${maximum}`);
  }
  return value;
}

function rational(value: unknown, path: string, allowZero: boolean): RationalValue {
  const item = record(value, path);
  const numerator = integer(item.numerator, `${path}.numerator`, allowZero ? 0 : 1, Number.MAX_SAFE_INTEGER);
  const denominator = integer(item.denominator, `${path}.denominator`, 1, 1_000_000);
  let a = numerator;
  let b = denominator;
  while (b !== 0) [a, b] = [b, a % b];
  if (a !== 1) invalid(path, "rational values must be reduced to their canonical form");
  return { numerator, denominator };
}

function pitch(value: unknown, path: string): ScorePitch {
  const item = record(value, path);
  const step = string(item.step, `${path}.step`, 1);
  if (!["A", "B", "C", "D", "E", "F", "G"].includes(step)) invalid(`${path}.step`, "expected a diatonic pitch step A-G");
  const alter = integer(item.alter, `${path}.alter`, -2, 2);
  const octave = integer(item.octave, `${path}.octave`, 0, 9);
  return { step: step as ScorePitch["step"], alter: alter as ScorePitch["alter"], octave };
}

export function parseScoreAnchor(value: unknown, path = "anchor"): ScoreAnchor {
  const item = record(value, path);
  const type = string(item.type, `${path}.type`, 16);
  const base: AnchorBase = {
    pieceVersionId: string(item.pieceVersionId, `${path}.pieceVersionId`),
    partId: string(item.partId, `${path}.partId`),
    measureId: string(item.measureId, `${path}.measureId`),
  };
  if (type === "measure") return { type, ...base };
  const staffId = string(item.staffId, `${path}.staffId`);
  const voiceId = string(item.voiceId, `${path}.voiceId`);
  if (type === "position") return { type, ...base, staffId, voiceId, onset: rational(item.onset, `${path}.onset`, true) };
  if (type === "event") return { type, ...base, staffId, voiceId, eventId: string(item.eventId, `${path}.eventId`) };
  return invalid(`${path}.type`, "expected measure, position, or event");
}

function parseCorrection(value: unknown, path: string): ScoreCorrection {
  const item = record(value, path);
  const id = string(item.id, `${path}.id`);
  const operation = string(item.operation, `${path}.operation`, 32);
  if (operation === "set_pitch") {
    const target = parseScoreAnchor(item.target, `${path}.target`);
    if (target.type !== "event") invalid(`${path}.target`, "set_pitch requires an event anchor");
    return { id, type: "correction", operation, target, pitch: pitch(item.pitch, `${path}.pitch`) };
  }
  if (operation === "set_duration") {
    const target = parseScoreAnchor(item.target, `${path}.target`);
    if (target.type !== "event") invalid(`${path}.target`, "set_duration requires an event anchor");
    return { id, type: "correction", operation, target, duration: rational(item.duration, `${path}.duration`, false) };
  }
  if (operation === "remove_event") {
    const target = parseScoreAnchor(item.target, `${path}.target`);
    if (target.type !== "event") invalid(`${path}.target`, "remove_event requires an event anchor");
    return { id, type: "correction", operation, target };
  }
  if (operation === "insert_note") {
    const target = parseScoreAnchor(item.target, `${path}.target`);
    if (target.type !== "position") invalid(`${path}.target`, "insert_note requires a position anchor");
    const note = record(item.note, `${path}.note`);
    return {
      id,
      type: "correction",
      operation,
      target,
      note: {
        pitch: pitch(note.pitch, `${path}.note.pitch`),
        duration: rational(note.duration, `${path}.note.duration`, false),
      },
    };
  }
  return invalid(`${path}.operation`, "unsupported correction operation");
}

function uniqueIds(entries: { id: string }[], path: string): void {
  const ids = new Set<string>();
  for (const [index, entry] of entries.entries()) {
    if (ids.has(entry.id)) invalid(`${path}[${index}].id`, "entry ids must be unique within a revision");
    ids.add(entry.id);
  }
}

/** Validates and returns the versioned content format stored in ScoreLayerRevision.content. */
export function parseScoreLayerContent(value: unknown): ScoreLayerContent {
  const item = record(value, "content");
  if (item.schema !== SCORE_LAYER_CONTENT_SCHEMA) invalid("content.schema", "unsupported schema");
  if (item.version !== SCORE_LAYER_CONTENT_VERSION) invalid("content.version", "unsupported version");
  if (!Array.isArray(item.entries) || item.entries.length > MAX_ENTRIES) invalid("content.entries", `expected an array with at most ${MAX_ENTRIES} entries`);
  const entries = item.entries.map((entry, index): ScoreLayerEntry => {
    const path = `content.entries[${index}]`;
    const candidate = record(entry, path);
    const type = string(candidate.type, `${path}.type`, 32);
    if (type === "correction") return parseCorrection(candidate, path);
    if (type === "annotation") {
      const kind = string(candidate.kind, `${path}.kind`, 32);
      if (!["comment", "fingering", "highlight", "instruction"].includes(kind)) invalid(`${path}.kind`, "unsupported annotation kind");
      return {
        id: string(candidate.id, `${path}.id`),
        type: "annotation",
        anchor: parseScoreAnchor(candidate.anchor, `${path}.anchor`),
        kind: kind as ScoreAnnotation["kind"],
        text: string(candidate.text, `${path}.text`, MAX_TEXT_LENGTH),
      };
    }
    return invalid(`${path}.type`, "expected annotation or correction");
  });
  uniqueIds(entries, "content.entries");
  return { schema: SCORE_LAYER_CONTENT_SCHEMA, version: SCORE_LAYER_CONTENT_VERSION, entries };
}

/** A teacher proposal is pinned to one student revision and one correction entry in that revision. */
export function parseScoreLayerProposalChanges(value: unknown): ScoreLayerProposalChanges {
  const item = record(value, "proposal");
  if (item.schema !== SCORE_LAYER_PROPOSAL_SCHEMA) invalid("proposal.schema", "unsupported schema");
  if (item.version !== SCORE_LAYER_CONTENT_VERSION) invalid("proposal.version", "unsupported version");
  if (!Array.isArray(item.changes) || item.changes.length === 0 || item.changes.length > MAX_ENTRIES) {
    invalid("proposal.changes", `expected between 1 and ${MAX_ENTRIES} changes`);
  }
  const changes = item.changes.map((change, index) => parseCorrection(change, `proposal.changes[${index}]`));
  uniqueIds(changes, "proposal.changes");
  return {
    schema: SCORE_LAYER_PROPOSAL_SCHEMA,
    version: SCORE_LAYER_CONTENT_VERSION,
    targetEntryId: string(item.targetEntryId, "proposal.targetEntryId"),
    changes,
  };
}


/** Enforces that every anchor belongs to the immutable score version bound to its layer. */
export function assertScoreLayerContentBase(content: ScoreLayerContent, basePieceVersionId: string): void {
  for (const [index, entry] of content.entries.entries()) {
    const anchor = entry.type === "annotation" ? entry.anchor : entry.target;
    if (anchor.pieceVersionId !== basePieceVersionId) {
      invalid(`content.entries[${index}].anchor.pieceVersionId`, "anchor belongs to a different base piece version");
    }
  }
}

/** Enforces the same base-version boundary for every proposed change. */
export function assertScoreLayerProposalBase(proposal: ScoreLayerProposalChanges, basePieceVersionId: string): void {
  for (const [index, change] of proposal.changes.entries()) {
    if (change.target.pieceVersionId !== basePieceVersionId) {
      invalid(`proposal.changes[${index}].target.pieceVersionId`, "anchor belongs to a different base piece version");
    }
  }
}
