/**
 * ADR 0003: Ankre er musikalske koordinater (measureId + rationel offset).
 * Disse hjælpere oversætter ankrets measureId til læsbare mærkater og
 * udtrækker measureId'er til fremhævning i nodebilledet.
 */

export type AnchorLike = {
  pieceVersionId?: string;
  selection?: {
    type?: string;
    start?: { measureId?: string };
    end?: { measureId?: string };
  };
};

function measureNumberFromId(measureId: string): number | null {
  const match = /^measure-\d+-(\d+)$/.exec(measureId);
  return match ? Number(match[1]) : null;
}

export function anchorMeasureIds(anchor: AnchorLike): string[] {
  const ids = new Set<string>();
  if (!anchor?.selection) return [];
  for (const position of [anchor.selection.start, anchor.selection.end]) {
    const measureId = position?.measureId;
    if (typeof measureId === "string" && /^measure-\d+-\d+$/.test(measureId)) {
      ids.add(measureId);
    }
  }
  return [...ids];
}

/** "Takt 5" for et punktanker, "Takt 3–5" for et områdeanker, ellers tom streng. */
export function anchorLabel(anchor: AnchorLike | null | undefined): string {
  if (!anchor?.selection) return "";
  const numbers = anchorMeasureIds(anchor)
    .map((measureId) => measureNumberFromId(measureId))
    .filter((number): number is number => number !== null)
    .sort((a, b) => a - b);
  if (numbers.length === 0) return "";
  if (anchor.selection.type === "range" && numbers.length > 1) {
    return `Takt ${numbers[0]}–${numbers[numbers.length - 1]}`;
  }
  return `Takt ${numbers[0]}`;
}
