"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchStudentAnalysisJobStatuses, type AnalysisJobStatus } from "../../lib/auth";

export const ANALYSIS_JOB_POLL_INTERVAL_MS = 5000;

const activeStatuses = new Set<AnalysisJobStatus["status"]>(["PENDING", "RUNNING"]);

export function useStudentAnalysisJobs(enabled: boolean) {
  const [jobs, setJobs] = useState<AnalysisJobStatus[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setJobs(null);
      setError(false);
      return;
    }

    let cancelled = false;
    setJobs(null);
    setError(false);
    void fetchStudentAnalysisJobStatuses()
      .then((nextJobs) => {
        if (cancelled) return;
        setJobs(nextJobs);
        setError(false);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !jobs?.some((job) => activeStatuses.has(job.status))) return;

    let cancelled = false;
    let timer: number | undefined;
    const poll = async () => {
      try {
        const nextJobs = await fetchStudentAnalysisJobStatuses();
        if (cancelled) return;
        setJobs(nextJobs);
        setError(false);
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) timer = window.setTimeout(() => void poll(), ANALYSIS_JOB_POLL_INTERVAL_MS);
      }
    };
    timer = window.setTimeout(() => void poll(), ANALYSIS_JOB_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [enabled, jobs]);

  const addJob = useCallback((job: AnalysisJobStatus) => {
    setJobs((current) => [job, ...(current ?? [])]);
    setError(false);
  }, []);

  const removeJobsForAsset = useCallback((audioAssetId: string) => {
    setJobs((current) => current?.filter((job) => job.audioAssetId !== audioAssetId) ?? current);
  }, []);

  return { jobs, error, addJob, removeJobsForAsset };
}
