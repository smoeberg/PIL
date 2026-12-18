import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TeacherLessonCalendar from "../app/teacher/lesson-calendar";
import { apiFetch } from "../lib/auth";

vi.mock("../lib/auth", () => ({ apiFetch: vi.fn() }));

const fetchApi = vi.mocked(apiFetch);
const teacherOf = [{ relationshipId: "relationship-1", student: { id: "student-1", displayName: "Alma" } }];
const lesson = {
  id: "lesson-1",
  relationshipId: "relationship-1",
  startsAt: "2026-12-20T09:00:00.000Z",
  endsAt: "2026-12-20T10:00:00.000Z",
  timeZone: "Europe/Copenhagen",
  status: "SCHEDULED" as const,
  title: "Klaverlektion",
  relationship: { id: "relationship-1", student: { id: "student-1", displayName: "Alma" } },
  assignments: [],
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("TeacherLessonCalendar", () => {
  it("creates a lesson with UTC timestamps and the browser time zone", async () => {
    fetchApi.mockImplementation(async (path, init) => {
      if (path === "/lessons" && init?.method === "POST") return lesson as never;
      if (path === "/lessons") return [] as never;
      if (path === "/assignments") return [] as never;
      if (path === "/pieces") return [] as never;
      throw new Error("Unexpected API request");
    });
    render(<TeacherLessonCalendar teacherOf={teacherOf} />);

    await screen.findByText("Ingen undervisningstider planlagt endnu.");
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "2026-12-20T10:00" } });
    fireEvent.change(screen.getByLabelText("Slut"), { target: { value: "2026-12-20T11:00" } });
    fireEvent.change(screen.getByLabelText("Titel / fokus (valgfri)"), { target: { value: "Klaverlektion" } });
    fireEvent.click(screen.getByRole("button", { name: /Planlæg undervisning/ }));

    await waitFor(() => {
      expect(fetchApi).toHaveBeenCalledWith("/lessons", expect.objectContaining({ method: "POST" }));
    });
    const createCall = fetchApi.mock.calls.find(([path, init]) => path === "/lessons" && init?.method === "POST");
    const payload = JSON.parse(String(createCall?.[1]?.body));
    expect(payload.relationshipId).toBe("relationship-1");
    expect(payload.startsAt).toBe(new Date("2026-12-20T10:00").toISOString());
    expect(payload.endsAt).toBe(new Date("2026-12-20T11:00").toISOString());
    expect(payload.timeZone).toBeTruthy();
    expect(payload.title).toBe("Klaverlektion");
  });

  it("links an existing assignment to its scheduled lesson", async () => {
    fetchApi.mockImplementation(async (path, init) => {
      if (path === "/lessons") return [lesson] as never;
      if (path === "/pieces") return [] as never;
      if (path === "/assignments") return [{
        id: "assignment-1", title: "Skalaøvelse", relationship: { id: "relationship-1" }, lessonId: null,
      }] as never;
      if (path === "/assignments/assignment-1" && init?.method === "PATCH") return {} as never;
      throw new Error("Unexpected API request");
    });
    render(<TeacherLessonCalendar teacherOf={teacherOf} />);

    const selector = await screen.findByLabelText("Vælg lektie til Alma");
    fireEvent.change(selector, { target: { value: "assignment-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Knyt lektie" }));

    await waitFor(() => {
      expect(fetchApi).toHaveBeenCalledWith("/assignments/assignment-1", {
        method: "PATCH",
        body: JSON.stringify({ lessonId: "lesson-1" }),
      });
    });
  });
});
