import type { AudioAsset } from "../lib/auth";

/**
 * Referencelyd, som eleven må høre på en lektie: lærerens optagelse delt
 * på lektien (sharingScope ASSIGNMENT) med en fil i lagringen. Privat og
 * lærer-scopet lyd er aldrig elevens.
 */
export function referenceAssetsForAssignment(assets: AudioAsset[], assignmentId: string): AudioAsset[] {
  return assets.filter(
    (asset) =>
      asset.kind === "REFERENCE" &&
      asset.assignmentId === assignmentId &&
      asset.sharingScope === "ASSIGNMENT" &&
      !!asset.checksum,
  );
}
