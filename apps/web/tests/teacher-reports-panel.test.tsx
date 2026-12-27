import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TeacherReportsPanel from "../app/teacher/reports-panel";
import { downloadTeacherProgressReport, fetchTeacherProgressReport } from "../lib/auth";

vi.mock("../lib/auth", () => ({
  downloadTeacherProgressReport: vi.fn(),
  fetchTeacherProgressReport: vi.fn(),
}));

const fetchReport = vi.mocked(fetchTeacherProgressReport);
const downloadReport = vi.mocked(downloadTeacherProgressReport);
const reportRow = {
  student: { id: "student-1", displayName: "Alma Jensen", email: "alma@example.test" },
  currentLevel: { number: 2, title: "Begynder" },
  targetLevel: { number: 4, title: "Øvet" },
  assignmentCount: 3,
  practiceSessionCount: 5,
  completedPracticeSessionCount: 4,
  feedbackCount: 2,
  lastPracticeAt: "2026-12-20T10:00:00.000Z",
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("TeacherReportsPanel", () => {
  it("viser rapportens sikre elevmetadata og måltal", async () => {
    fetchReport.mockResolvedValue({ generatedAt: "2026-12-20T12:00:00.000Z", rows: [reportRow] });
    render(<TeacherReportsPanel />);

    expect(await screen.findByText("Alma Jensen")).toBeTruthy();
    expect(screen.getByText("Niveau 2 → 4 · 3 lektier · 5 øvesessioner")).toBeTruthy();
    expect(screen.getByText("4 afsluttet")).toBeTruthy();
    expect(screen.getByText("2 feedback")).toBeTruthy();
    expect(fetchReport).toHaveBeenCalledTimes(1);
  });

  it("viser tomtilstand når der ikke er aktive elever", async () => {
    fetchReport.mockResolvedValue({ generatedAt: "2026-12-20T12:00:00.000Z", rows: [] });
    render(<TeacherReportsPanel />);

    expect(await screen.findByText("Ingen aktive elever at rapportere på.")).toBeTruthy();
    expect(screen.queryByRole("table", { name: "Elevrapport" })).toBeNull();
  });

  it("viser loadfejl uden en falsk tomtilstand", async () => {
    fetchReport.mockRejectedValue(new Error("report unavailable"));
    render(<TeacherReportsPanel />);

    expect(await screen.findByText("Kunne ikke hente rapporten.")).toBeTruthy();
    expect(screen.queryByText("Ingen aktive elever at rapportere på.")).toBeNull();
  });

  it("viser eksportfejl uden at påstå en gennemført download", async () => {
    fetchReport.mockResolvedValue({ generatedAt: "2026-12-20T12:00:00.000Z", rows: [] });
    downloadReport.mockRejectedValue(new Error("export unavailable"));
    render(<TeacherReportsPanel />);

    const exportButton = await screen.findByRole("button", { name: "Eksportér CSV" });
    await waitFor(() => expect((exportButton as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(exportButton);

    expect(await screen.findByText("Rapporten kunne ikke eksporteres.")).toBeTruthy();
    expect(downloadReport).toHaveBeenCalledTimes(1);
  });
});
