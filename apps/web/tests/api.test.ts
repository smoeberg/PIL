import { afterEach, describe, expect, it, vi } from "vitest";
import { apiBaseUrl, fetchLevels } from "../lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchLevels", () => {
  it("henter niveaukataloget og returnerer listen", async () => {
    const levels = [{ number: 1, title: "Fundament", summary: "Grundlæggende", focusAreas: ["Skalaer & teknik"] }];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ levels }), { status: 200, headers: { "content-type": "application/json" } })),
    );

    const result = await fetchLevels();

    expect(result).toEqual(levels);
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe(`${apiBaseUrl}/levels`);
  });

  it("kaster en dansk fejl når API'et svarer med fejl", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("ups", { status: 500 })));

    await expect(fetchLevels()).rejects.toThrow("status 500");
  });
});
