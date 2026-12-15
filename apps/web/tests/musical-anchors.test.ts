import { describe, expect, it } from "vitest";

import { anchorLabel, anchorMeasureIds, type AnchorLike } from "../app/musical-anchors";

function pointAnchor(measureId: string, pieceVersionId = "pv-1"): AnchorLike {
  return {
    pieceVersionId,
    selection: { type: "point", start: { measureId } },
  };
}

describe("anchorMeasureIds", () => {
  it("udtrækker measureId fra punktanker", () => {
    expect(anchorMeasureIds(pointAnchor("measure-1-5"))).toEqual(["measure-1-5"]);
  });

  it("samler start og slut fra områdeankre uden dubletter", () => {
    const anchor: AnchorLike = {
      selection: { type: "range", start: { measureId: "measure-1-3" }, end: { measureId: "measure-1-5" } },
    };
    expect(anchorMeasureIds(anchor)).toEqual(["measure-1-3", "measure-1-5"]);
  });

  it("springer ugyldige measureId'er over og tåler manglende selection", () => {
    expect(anchorMeasureIds({ selection: { type: "point", start: { measureId: "takt-3" } } })).toEqual([]);
    expect(anchorMeasureIds({})).toEqual([]);
  });
});

describe("anchorLabel", () => {
  it("viser taktnummer for et punktanker", () => {
    expect(anchorLabel(pointAnchor("measure-1-5"))).toBe("Takt 5");
  });

  it("viser taktinterval for et områdeanker", () => {
    const anchor: AnchorLike = {
      selection: { type: "range", start: { measureId: "measure-2-8" }, end: { measureId: "measure-2-3" } },
    };
    expect(anchorLabel(anchor)).toBe("Takt 3–8");
  });

  it("returnerer tom streng uden gyldigt anker", () => {
    expect(anchorLabel({})).toBe("");
    expect(anchorLabel(pointAnchor("pickup"))).toBe("");
  });
});
