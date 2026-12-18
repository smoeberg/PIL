import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import StudentLessonSchedule from "../app/student/lesson-schedule";
import { apiFetch } from "../lib/auth";

vi.mock("../lib/auth", () => ({ apiFetch: vi.fn() }));

const fetchApi = vi.mocked(apiFetch);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("StudentLessonSchedule", () => {
  it("shows upcoming lesson times and only homework linked to each lesson", async () => {
    fetchApi.mockResolvedValue([
      {
        id: "lesson-future",
        startsAt: "2030-06-12T09:00:00.000Z",
        endsAt: "2030-06-12T10:00:00.000Z",
        timeZone: "Europe/Copenhagen",
        status: "SCHEDULED",
        title: "Klaverlektion",
        relationship: { teacher: { displayName: "Anna Lærer" } },
        assignments: [{
          id: "assignment-linked",
          title: "Skalaøvelse",
          instructions: "Øv langsomt med metronom.",
          dueAt: "2030-06-12T08:00:00.000Z",
        }],
      },
      {
        id: "lesson-cancelled",
        startsAt: "2030-06-13T09:00:00.000Z",
        endsAt: "2030-06-13T10:00:00.000Z",
        timeZone: "Europe/Copenhagen",
        status: "CANCELLED",
        title: "Aflyst",
        relationship: { teacher: { displayName: "Anna Lærer" } },
        assignments: [],
      },
      {
        id: "lesson-past",
        startsAt: "2020-06-12T09:00:00.000Z",
        endsAt: "2020-06-12T10:00:00.000Z",
        timeZone: "Europe/Copenhagen",
        status: "SCHEDULED",
        title: "Gammel tid",
        relationship: { teacher: { displayName: "Anna Lærer" } },
        assignments: [],
      },
    ] as never);

    render(<StudentLessonSchedule />);

    expect(await screen.findByText("Klaverlektion · Anna Lærer")).toBeTruthy();
    expect(screen.getByText("Skalaøvelse")).toBeTruthy();
    expect(screen.getByText("Øv langsomt med metronom.")).toBeTruthy();
    expect(screen.queryByText("Aflyst · Anna Lærer")).toBeNull();
    expect(screen.queryByText("Gammel tid · Anna Lærer")).toBeNull();
  });

  it("shows a clear empty state when no upcoming scheduled lesson exists", async () => {
    fetchApi.mockResolvedValue([] as never);
    render(<StudentLessonSchedule />);

    expect(await screen.findByText(/Du har ingen kommende undervisningstider endnu/)).toBeTruthy();
  });

  it("shows a recoverable error when the lesson API fails", async () => {
    fetchApi.mockRejectedValue(new Error("network error"));
    render(<StudentLessonSchedule />);

    expect(await screen.findByRole("alert")).toBeTruthy();
  });
});
