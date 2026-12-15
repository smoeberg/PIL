import type { ScoreLayer, ScoreLayerRevision } from "../lib/auth";
import { scoreEntryLabel } from "./score-layer-labels";
import type { ScoreMeasure } from "./score-events";

export type ScoreLayerHistoryItem = {
  revision: number;
  createdAt: string;
  authorLabel: string;
  layerLabel: string;
  parentRevision: number | null;
  parentRevisionId: string | null;
  reason: string | null;
  changes: string[];
};

function entriesOf(revision: ScoreLayerRevision) {
  return revision.content.entries;
}

function revisionById(layer: ScoreLayer, id: string | null) {
  return id ? layer.revisions.find((revision) => revision.id === id) : undefined;
}

function diffEntries(parent: ScoreLayerRevision | undefined, revision: ScoreLayerRevision, measures: ScoreMeasure[]): string[] {
  const parentEntries = new Map(parent ? entriesOf(parent).map((entry) => [entry.id, entry]) : []);
  const changes: string[] = [];
  for (const entry of entriesOf(revision)) {
    const before = parentEntries.get(entry.id);
    if (!before) {
      changes.push(`Tilføjet: ${scoreEntryLabel(entry, measures)}`);
    } else if (JSON.stringify(before) !== JSON.stringify(entry)) {
      changes.push(`Ændret: ${scoreEntryLabel(entry, measures)}`);
    }
  }
  const currentIds = new Set(entriesOf(revision).map((entry) => entry.id));
  for (const entry of parent ? entriesOf(parent) : []) {
    if (!currentIds.has(entry.id)) changes.push(`Fjernet: ${scoreEntryLabel(entry, measures)}`);
  }
  if (!parent && entriesOf(revision).length === 0) changes.push("Tom startrevision");
  if (parent && changes.length === 0) changes.push("Ingen ændringer i indholdet");
  return changes;
}

function authorLabel(layer: ScoreLayer, revision: ScoreLayerRevision, userId: string): string {
  const name = revision.createdBy.displayName?.trim();
  const roleLabel = layer.kind === "TEACHER" ? "Læreren" : "Eleven";
  if (revision.createdById === userId) return layer.kind === "TEACHER" ? "dig (læreren)" : "dig";
  return name ? `${roleLabel}: ${name}` : roleLabel.toLowerCase();
}

/**
 * Samler versionshistorikken for ét lag: hvem, hvornår, hvilket lag, hvad der
 * blev ændret i forhold til den forrige revision, hvilken revision ændringen
 * bygger på, samt begrundelsen når revisionen stammer fra et godkendt forslag.
 */
export function buildScoreLayerHistory(
  layer: ScoreLayer,
  measures: ScoreMeasure[],
  options: { userId: string },
): ScoreLayerHistoryItem[] {
  const layerLabel = layer.kind === "TEACHER" ? "lærerlaget" : "elevlaget";
  return [...layer.revisions]
    .sort((a, b) => a.revision - b.revision)
    .map((revision) => {
      const parent = revisionById(layer, revision.parentRevisionId);
      return {
        revision: revision.revision,
        createdAt: revision.createdAt,
        authorLabel: authorLabel(layer, revision, options.userId),
        layerLabel,
        parentRevision: parent?.revision ?? null,
        parentRevisionId: revision.parentRevisionId,
        reason: layer.proposals.find((proposal) => proposal.acceptedRevisionId === revision.id)?.reason ?? null,
        changes: diffEntries(parent, revision, measures),
      };
    });
}
