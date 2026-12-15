import { describe, expect, it } from "vitest";
import { referenceAssetsForAssignment } from "../app/reference-audio";
import type { AudioAsset } from "../lib/auth";

function asset(overrides: Partial<AudioAsset>): AudioAsset {
  return {
    id: "a1",
    kind: "REFERENCE",
    uploaderId: "t1",
    assignmentId: "lektie-1",
    pieceVersionId: null,
    anchor: null,
    format: "audio/mp4",
    durationSec: 42,
    checksum: "uploadet",
    provenance: null,
    rightsStatus: "OWN_WORK",
    sharingScope: "ASSIGNMENT",
    retentionUntil: null,
    createdAt: "2026-12-15T00:00:00.000Z",
    ...overrides,
  } as AudioAsset;
}

describe("referenceAssetsForAssignment", () => {
  it("finder referencelyd, der er delt på lektien", () => {
    const assets = [
      asset({ id: "ref-1" }),
      asset({ id: "ref-2", assignmentId: "lektie-2" }),
    ];
    const result = referenceAssetsForAssignment(assets, "lektie-1");
    expect(result.map((item) => item.id)).toEqual(["ref-1"]);
  });

  it("skjuler privat og lærer-scopet lyd for eleven", () => {
    const assets = [
      asset({ id: "privat", sharingScope: "PRIVATE" }),
      asset({ id: "laerer", sharingScope: "TEACHER" }),
      asset({ id: "delt" }),
    ];
    const result = referenceAssetsForAssignment(assets, "lektie-1");
    expect(result.map((item) => item.id)).toEqual(["delt"]);
  });

  it("viser kun optagelser med en fil i lagringen", () => {
    const assets = [
      asset({ id: "uden-fil", checksum: null }),
      asset({ id: "med-fil", checksum: "abc" }),
    ];
    const result = referenceAssetsForAssignment(assets, "lektie-1");
    expect(result.map((item) => item.id)).toEqual(["med-fil"]);
  });

  it("blander ikke elevens egne optagelser ind i referencelyden", () => {
    const assets = [
      asset({ id: "elev", kind: "STUDENT_RECORDING" }),
      asset({ id: "ref" }),
    ];
    const result = referenceAssetsForAssignment(assets, "lektie-1");
    expect(result.map((item) => item.id)).toEqual(["ref"]);
  });
});
