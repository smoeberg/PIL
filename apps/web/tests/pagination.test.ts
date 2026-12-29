import { afterEach, describe, expect, it, vi } from "vitest";
import { apiBaseUrl } from "../lib/api";
import { apiFetchAllPages } from "../lib/auth";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiFetchAllPages", () => {
  it("returnerer én side uden cursor-header", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify([{ id: "1" }]), { status: 200, headers: { "content-type": "application/json" } })),
    );

    const items = await apiFetchAllPages<{ id: string }>("/audio-assets");

    expect(items).toEqual([{ id: "1" }]);
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toBe(`${apiBaseUrl}/audio-assets`);
  });

  it("følger x-next-cursor, indtil alle sider er hentet", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("cursor=")) {
        return new Response(JSON.stringify([{ id: "3" }]), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify([{ id: "1" }, { id: "2" }]), {
        status: 200,
        headers: { "content-type": "application/json", "x-next-cursor": "next-page" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const items = await apiFetchAllPages<{ id: string }>("/audio-assets");

    expect(items).toEqual([{ id: "1" }, { id: "2" }, { id: "3" }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(`${apiBaseUrl}/audio-assets`);
    expect(String(fetchMock.mock.calls[1]?.[0])).toBe(`${apiBaseUrl}/audio-assets?cursor=next-page`);
  });
});
