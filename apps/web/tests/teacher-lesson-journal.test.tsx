import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import TeacherLessonJournal from "../app/teacher/teacher-lesson-journal";
import { apiFetch } from "../lib/auth";

vi.mock("../lib/auth", () => ({ apiFetch: vi.fn() }));

const fetchApi = vi.mocked(apiFetch);
const journalUrl = "/teacher/students/student-1/journal";
const lesson = {
  id: "lesson-1",
  relationshipId: "relationship-1",
  startsAt: "2026-12-20T09:00:00.000Z",
  timeZone: "Europe/Copenhagen",
  status: "COMPLETED" as const,
  title: "Klaverlektion",
  relationship: { studentId: "student-1" },
};
const entry = {
  id: "entry-1",
  lessonDate: "2026-12-20T12:00:00.000Z",
  scheduledLessonId: null,
  summary: "Eksisterende privat journalpost",
  observations: "",
  agreements: "",
  nextSteps: "",
  createdAt: "2026-12-20T12:00:00.000Z",
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("TeacherLessonJournal", () => {
  it("beholder journalposter, når lektionslisten fejler", async () => {
    fetchApi.mockImplementation(async (path) => {
      if (path === journalUrl) return [entry] as never;
      if (path === "/lessons") throw new Error("lessons unavailable");
      throw new Error("Unexpected API request");
    });
    render(<TeacherLessonJournal studentId="student-1" />);

    expect(await screen.findByText(entry.summary)).toBeTruthy();
    expect(screen.getByText("Gennemførte undervisningstider kunne ikke hentes.")).toBeTruthy();
    expect(screen.queryByText("Der er endnu ingen undervisningsregistreringer.")).toBeNull();
  });

  it("viser loadfejl uden en falsk tomtilstand", async () => {
    fetchApi.mockImplementation(async (path) => {
      if (path === journalUrl) throw new Error("journal unavailable");
      if (path === "/lessons") return [] as never;
      throw new Error("Unexpected API request");
    });
    render(<TeacherLessonJournal studentId="student-1" />);

    expect(await screen.findByText("Undervisningsjournalen kunne ikke hentes.")).toBeTruthy();
    expect(screen.queryByText("Der er endnu ingen undervisningsregistreringer.")).toBeNull();
  });

  it("viser tomtilstand og gemmer en gennemført lektion", async () => {
    const created = { ...entry, id: "entry-2", scheduledLessonId: lesson.id, summary: "Ny journalpost" };
    fetchApi.mockImplementation(async (path, init) => {
      if (path === journalUrl && init?.method === "POST") return created as never;
      if (path === journalUrl) return [] as never;
      if (path === "/lessons") return [lesson] as never;
      throw new Error("Unexpected API request");
    });
    render(<TeacherLessonJournal studentId="student-1" />);

    expect(await screen.findByText("Der er endnu ingen undervisningsregistreringer.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Gennemført undervisningstid/), { target: { value: lesson.id } });
    fireEvent.change(screen.getByLabelText(/Opsummering/), { target: { value: "Ny journalpost" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrér undervisning" }));

    expect(await screen.findByText("Undervisningen er registreret i journalen.")).toBeTruthy();
    expect(screen.getByText("Ny journalpost")).toBeTruthy();
    const postCall = fetchApi.mock.calls.find(([path, init]) => path === journalUrl && init?.method === "POST");
    expect(JSON.parse(String(postCall?.[1]?.body))).toMatchObject({ scheduledLessonId: lesson.id, summary: "Ny journalpost" });
  });

  it("viser gemfejl uden at fjerne eksisterende poster", async () => {
    fetchApi.mockImplementation(async (path, init) => {
      if (path === journalUrl && init?.method === "POST") throw new Error("save failed");
      if (path === journalUrl) return [entry] as never;
      if (path === "/lessons") return [lesson] as never;
      throw new Error("Unexpected API request");
    });
    render(<TeacherLessonJournal studentId="student-1" />);

    expect(await screen.findByText(entry.summary)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Gennemført undervisningstid/), { target: { value: lesson.id } });
    fireEvent.change(screen.getByLabelText(/Opsummering/), { target: { value: "Fejlet ny post" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrér undervisning" }));

    expect(await screen.findByText("Registreringen kunne ikke gemmes. Kontrollér din aktive elevrelation, og prøv igen.")).toBeTruthy();
    expect(screen.getByText(entry.summary)).toBeTruthy();
  });
});
