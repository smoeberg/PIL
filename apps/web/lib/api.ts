export const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export type PianoLevelSummary = {
  number: number;
  title: string;
  summary: string;
  focusAreas: string[];
};

export async function fetchLevels(): Promise<PianoLevelSummary[]> {
  const response = await fetch(`${apiBaseUrl}/levels`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Levels request failed with status ${response.status}`);
  }
  const payload = (await response.json()) as { levels: PianoLevelSummary[] };
  return payload.levels;
}
