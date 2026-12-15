import type { ScoreLayerContent, ScoreCorrection } from "@pil/database";
import type { NormalizedMeasure, NormalizedNoteEvent, Rational } from "./musicxml.js";

function rationalWithin(value: Rational, maximum: Rational): boolean {
  return BigInt(value.numerator) * BigInt(maximum.denominator) <=
    BigInt(maximum.numerator) * BigInt(value.denominator);
}

function assertPositiveRational(value: Rational, label: string): void {
  if (!Number.isSafeInteger(value.numerator) || value.numerator <= 0 ||
      !Number.isSafeInteger(value.denominator) || value.denominator <= 0) {
    throw new Error(`${label} must be a positive rational value.`);
  }
}

function eventForCorrection(
  events: Map<string, NormalizedNoteEvent>,
  correction: Exclude<ScoreCorrection, { operation: "insert_note" }>,
  baseEventIds: Set<string>,
): NormalizedNoteEvent {
  const target = correction.target;
  const event = baseEventIds.has(target.eventId) ? events.get(target.eventId) : undefined;
  if (!event || event.partId !== target.partId || event.measureId !== target.measureId ||
      event.staffId !== target.staffId || event.voiceId !== target.voiceId) {
    throw new Error(`Student score correction ${correction.id} does not match an event in the immutable base score.`);
  }
  return event;
}

/**
 * Projects only the current STUDENT layer's accepted revision over immutable base events.
 * Teacher annotations, teacher-layer corrections, and pending proposals must never be passed here.
 * Synthetic inserted-event IDs are stable for the student-layer entry, not for the base PieceVersion.
 */
export function applyStudentScoreLayer(
  baseEvents: NormalizedNoteEvent[],
  measures: NormalizedMeasure[],
  studentLayerContent: ScoreLayerContent,
  basePieceVersionId: string,
): NormalizedNoteEvent[] {
  const events = new Map<string, NormalizedNoteEvent>(baseEvents.map((event) => [event.id, { ...event }] as const));
  const baseEventIds = new Set(baseEvents.map((event) => event.id));
  if (events.size !== baseEvents.length) throw new Error("Base score contains duplicate event IDs.");
  const measuresById = new Map<string, NormalizedMeasure>(measures.map((measure) => [measure.id, measure] as const));
  const removed = new Set<string>();
  const touched = new Map<string, Set<string>>();
  const insertedIds = new Set<string>();

  const markOperation = (eventId: string, operation: string) => {
    const operations = touched.get(eventId) ?? new Set<string>();
    if (operations.has(operation) || operations.has("remove_event") || operation === "remove_event" && operations.size > 0) {
      throw new Error(`Conflicting student score corrections target event ${eventId}.`);
    }
    operations.add(operation);
    touched.set(eventId, operations);
  };

  for (const entry of studentLayerContent.entries) {
    if (entry.type !== "correction") continue;
    const correction = entry;
    if (correction.target.pieceVersionId !== basePieceVersionId) {
      throw new Error(`Student score correction ${correction.id} targets a different base PieceVersion.`);
    }

    if (correction.operation === "insert_note") {
      const target = correction.target;
      const measure = measuresById.get(target.measureId);
      if (!measure || measure.partId !== target.partId ||
          !measure.staffIds.includes(target.staffId) || !measure.voiceIds.includes(target.voiceId)) {
        throw new Error(`Student score insertion ${correction.id} does not match a staff, voice, and measure in the base score.`);
      }
      if (!Number.isSafeInteger(target.onset.numerator) || target.onset.numerator < 0 ||
          !Number.isSafeInteger(target.onset.denominator) || target.onset.denominator <= 0 ||
          !rationalWithin(target.onset, measure.duration)) {
        throw new Error(`Student score insertion ${correction.id} has an onset outside its measure.`);
      }
      assertPositiveRational(correction.note.duration, `Student score insertion ${correction.id} duration`);
      const id = `student-layer-entry:${correction.id}`;
      if (events.has(id) || insertedIds.has(id)) throw new Error(`Student score insertion ID ${id} is not unique.`);
      insertedIds.add(id);
      events.set(id, {
        id,
        partId: target.partId,
        measureId: target.measureId,
        staffId: target.staffId,
        voiceId: target.voiceId,
        onset: { ...target.onset },
        duration: { ...correction.note.duration },
        pitch: { ...correction.note.pitch },
        effectivePitch: { ...correction.note.pitch },
        isRest: false,
        isGrace: false,
        isChordTone: false,
        tieStart: false,
        tieStop: false,
      });
      continue;
    }

    const event = eventForCorrection(events, correction, baseEventIds);
    markOperation(event.id, correction.operation);
    if (correction.operation === "set_pitch") {
      if (event.isRest || event.isGrace) {
        throw new Error(`Student score pitch correction ${correction.id} targets a rest or grace event.`);
      }
      event.pitch = { ...correction.pitch };
      event.effectivePitch = { ...correction.pitch };
    } else if (correction.operation === "set_duration") {
      if (event.isGrace) throw new Error(`Student score duration correction ${correction.id} targets a grace event.`);
      assertPositiveRational(correction.duration, `Student score correction ${correction.id} duration`);
      event.duration = { ...correction.duration };
    } else {
      removed.add(event.id);
    }
  }

  return [...events.values()].filter((event) => !removed.has(event.id));
}
