import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchStudentAnalysisJobStatuses } from "../lib/auth";

afterEach(() => vi.unstubAllGlobals());

describe("student analysis job statuses", () => {
  it("loads reload statuses from the safe projection without raw analysis fields", async () => {
    const projection = [{
      id: "job-1",
      status: "RUNNING",
      createdAt: "2026-12-20T10:00:00.000Z",
      audioAsset: {
        id: "audio-1",
        assignmentId: null,
        format: "audio/webm",
        durationSec: 12,
        createdAt: "2026-12-20T09:00:00.000Z",
        assignment: null,
      },
      interpretations: [],
      observations: [{ confidence: 0.2, payload: { private: true } }],
    }];
    let url = "";
    let request: RequestInit | undefined;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      url = String(input);
      request = init;
      return new Response(JSON.stringify(projection), { status: 200, headers: { "content-type": "application/json" } });
    }));

    await expect(fetchStudentAnalysisJobStatuses()).resolves.toEqual([
      { id: "job-1", audioAssetId: "audio-1", status: "RUNNING" },
    ]);
    expect(url).toContain("/student/analysis-jobs");
    expect(request?.credentials).toBe("include");
  });
});
