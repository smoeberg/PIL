import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentApprovedAnalysis from "../app/student/student-approved-analysis";
import { fetchStudentApprovedAnalyses } from "../lib/auth";

vi.mock("../lib/auth", () => ({ fetchStudentApprovedAnalyses: vi.fn() }));

const fetchAnalyses = vi.mocked(fetchStudentApprovedAnalyses);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("StudentApprovedAnalysis", () => {
  beforeEach(() => {
    fetchAnalyses.mockResolvedValue([{
      id: "job-1",
      status: "COMPLETED", phase: "COMPLETED",
      createdAt: "2026-12-17T10:00:00.000Z",
      audioAsset: {
        id: "audio-1",
        assignmentId: "assignment-1",
        format: "audio/webm",
        durationSec: 75,
        createdAt: "2026-12-16T14:30:00.000Z",
        assignment: { id: "assignment-1", title: "Menuet – højre hånd" },
      },
      interpretations: [{
        id: "interpretation-1",
        content: "Prøv at holde pulsen jævnt gennem hele takten.",
        status: "ADJUSTED",
        createdAt: "2026-12-17T10:00:00.000Z",
        readAt: null,
      }],
    }]);
  });

  it("shows the assignment, recording date, duration and teacher-reviewed text", async () => {
    render(<StudentApprovedAnalysis />);

    expect(await screen.findByText("Menuet – højre hånd")).toBeTruthy();
    expect(screen.getByText(/Optaget 16. dec. 2026/)).toBeTruthy();
    expect(screen.getByText(/1 min. 15 sek./)).toBeTruthy();
    expect(screen.getByText("Prøv at holde pulsen jævnt gennem hele takten.")).toBeTruthy();
    expect(screen.getByText("Justeret af din lærer")).toBeTruthy();
    expect(screen.queryByText(/confidence|modelVersion|storageKey/i)).toBeNull();
  });

  it("keeps the empty state when no teacher-approved interpretation exists", async () => {
    fetchAnalyses.mockResolvedValue([]);
    render(<StudentApprovedAnalysis />);

    expect(await screen.findByText(/Der er endnu ingen lærer-godkendt analysefeedback/)).toBeTruthy();
  });
});
