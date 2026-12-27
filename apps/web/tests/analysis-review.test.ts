import { afterEach, describe, expect, it, vi } from "vitest";
import { decideTeacherInterpretation, fetchTeacherAnalysisJobs } from "../lib/auth";

afterEach(() => vi.unstubAllGlobals());

describe("teacher AI analysis API", () => {
  it("loads the teacher-scoped analysis queue with cookie credentials", async () => {
    const jobs = [{ id: "job-1", status: "COMPLETED", interpretations: [] }];
    let request: RequestInit | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      request = init;
      return new Response(JSON.stringify(jobs), { status: 200, headers: { "content-type": "application/json" } });
    }));

    await expect(fetchTeacherAnalysisJobs()).resolves.toEqual(jobs);
    expect(request?.credentials).toBe("include");
  });

  it("posts a teacher decision with the interpretation id and decision text", async () => {
    let url = "";
    let request: RequestInit | undefined;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      url = String(input);
      request = init;
      return new Response(null, { status: 204 });
    }));

    await decideTeacherInterpretation("job-1", "interpretation-1", { status: "ADJUSTED", adjustedText: "Spil passagen langsommere." });

    expect(url).toContain("/analysis-jobs/job-1/interpretations/interpretation-1/decision");
    expect(JSON.parse(String(request?.body))).toEqual({ status: "ADJUSTED", adjustedText: "Spil passagen langsommere." });
    expect(request?.credentials).toBe("include");
  });

  it("posts a request for more evidence without adjusted text", async () => {
    let url = "";
    let request: RequestInit | undefined;
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      url = String(input);
      request = init;
      return new Response(null, { status: 204 });
    }));

    await decideTeacherInterpretation("job-1", "interpretation-1", { status: "REQUEST_MORE_EVIDENCE" });

    expect(url).toContain("/analysis-jobs/job-1/interpretations/interpretation-1/decision");
    expect(JSON.parse(String(request?.body))).toEqual({ status: "REQUEST_MORE_EVIDENCE" });
    expect(request?.credentials).toBe("include");
  });
});
