import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchStudentAnalysisJobStatuses } from "../lib/auth";
import { ANALYSIS_JOB_POLL_INTERVAL_MS, useStudentAnalysisJobs } from "../app/student/use-student-analysis-jobs";

vi.mock("../lib/auth", () => ({ fetchStudentAnalysisJobStatuses: vi.fn() }));

const fetchStatuses = vi.mocked(fetchStudentAnalysisJobStatuses);
const runningJob = { id: "job-1", audioAssetId: "asset-1", status: "RUNNING" as const, phase: "ANALYZING" as const };
const completedJob = { id: "job-1", audioAssetId: "asset-1", status: "COMPLETED" as const, phase: "COMPLETED" as const };

beforeEach(() => {
  vi.useFakeTimers();
  fetchStatuses.mockReset();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

async function flushInitialLoad() {
  await act(async () => {
    await Promise.resolve();
  });
}

describe("useStudentAnalysisJobs", () => {
  it("opdaterer aktiv status live og stopper når jobbet er gennemført", async () => {
    fetchStatuses.mockResolvedValueOnce([runningJob]).mockResolvedValueOnce([completedJob]);
    const { result } = renderHook(() => useStudentAnalysisJobs(true));
    await flushInitialLoad();

    expect(result.current.jobs).toEqual([runningJob]);
    expect(fetchStatuses).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS);
    });
    expect(fetchStatuses).toHaveBeenCalledTimes(2);
    expect(result.current.jobs).toEqual([completedJob]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS * 2);
    });
    expect(fetchStatuses).toHaveBeenCalledTimes(2);
  });

  it("prøver igen efter en fejlet polling og rydder fejlen ved succes", async () => {
    fetchStatuses
      .mockResolvedValueOnce([runningJob])
      .mockRejectedValueOnce(new Error("network failed"))
      .mockResolvedValueOnce([completedJob]);
    const { result } = renderHook(() => useStudentAnalysisJobs(true));
    await flushInitialLoad();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS);
    });
    expect(result.current.error).toBe(true);
    expect(fetchStatuses).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS);
    });
    expect(result.current.error).toBe(false);
    expect(result.current.jobs).toEqual([completedJob]);
    expect(fetchStatuses).toHaveBeenCalledTimes(3);
  });

  it("starter polling når et nyt aktivt job tilføjes", async () => {
    fetchStatuses.mockResolvedValueOnce([]).mockResolvedValueOnce([completedJob]);
    const { result } = renderHook(() => useStudentAnalysisJobs(true));
    await flushInitialLoad();

    act(() => result.current.addJob(runningJob));
    expect(result.current.jobs).toEqual([runningJob]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS);
    });
    expect(fetchStatuses).toHaveBeenCalledTimes(2);
    expect(result.current.jobs).toEqual([completedJob]);
  });

  it("stopper polling når et aktivt jobs optagelse slettes", async () => {
    fetchStatuses.mockResolvedValueOnce([runningJob]);
    const { result } = renderHook(() => useStudentAnalysisJobs(true));
    await flushInitialLoad();

    act(() => result.current.removeJobsForAsset("asset-1"));
    expect(result.current.jobs).toEqual([]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS * 2);
    });
    expect(fetchStatuses).toHaveBeenCalledTimes(1);
  });

  it("henter ikke status, når elevportalen er deaktiveret", async () => {
    const { result } = renderHook(() => useStudentAnalysisJobs(false));
    await flushInitialLoad();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ANALYSIS_JOB_POLL_INTERVAL_MS * 2);
    });

    expect(fetchStatuses).not.toHaveBeenCalled();
    expect(result.current.jobs).toBeNull();
    expect(result.current.error).toBe(false);
  });
});
