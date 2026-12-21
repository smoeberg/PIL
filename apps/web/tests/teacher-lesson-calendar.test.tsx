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
  it("creates new homework directly on its scheduled lesson", async () => {
    fetchApi.mockImplementation(async (path, init) => {
      if (path === "/lessons") return [lesson] as never;
      if (path === "/assignments") {
        if (init?.method === "POST") return { id: "assignment-new" } as never;
        return [] as never;
      }
      if (path === "/pieces") return [{
        id: "piece-1", title: "Lille vals", composer: "Dansk komponist",
        versions: [{ id: "piece-version-1", version: 2 }],
      }] as never;
      throw new Error("Unexpected API request");
    });
    render(<TeacherLessonCalendar teacherOf={teacherOf} />);

    fireEvent.change(await screen.findByLabelText("Stykke til lektie for Alma"), { target: { value: "piece-version-1" } });
    fireEvent.change(screen.getByLabelText("Lektietitel"), { target: { value: "Øv takt 1–8" } });
    fireEvent.change(screen.getByLabelText("Instruktioner (valgfri)"), { target: { value: "Spil langsomt og jævnt." } });
    fireEvent.change(screen.getByLabelText("Øvetrin (ét pr. linje, valgfrit)"), { target: { value: "Højre hånd\nBegge hænder" } });
    fireEvent.click(screen.getByRole("button", { name: /Opret lektie til lektionen/ }));

    await waitFor(() => {
      expect(fetchApi).toHaveBeenCalledWith("/assignments", expect.objectContaining({ method: "POST" }));
    });
    const createCall = fetchApi.mock.calls.find(([path, init]) => path === "/assignments" && init?.method === "POST");
    expect(JSON.parse(String(createCall?.[1]?.body))).toEqual({
      relationshipId: "relationship-1",
      lessonId: "lesson-1",
      pieceVersionId: "piece-version-1",
      title: "Øv takt 1–8",
      instructions: "Spil langsomt og jævnt.",
      steps: [{ title: "Højre hånd" }, { title: "Begge hænder" }],
    });
  });

  it("keeps the created lesson visible when the calendar refresh fails", async () => {
    let lessonReads = 0;
    fetchApi.mockImplementation(async (path, init) => {
      if (path === "/lessons" && init?.method === "POST") return lesson as never;
      if (path === "/lessons") {
        lessonReads += 1;
        if (lessonReads === 1) return [] as never;
        throw new Error("refresh failed");
      }
      if (path === "/assignments" || path === "/pieces") return [] as never;
      throw new Error("Unexpected API request");
    });
    render(<TeacherLessonCalendar teacherOf={teacherOf} />);
    await screen.findByText("Ingen undervisningstider planlagt endnu.");

    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "2026-12-20T10:00" } });
    fireEvent.change(screen.getByLabelText("Slut"), { target: { value: "2026-12-20T11:00" } });
    fireEvent.click(screen.getByRole("button", { name: /Planlæg undervisning/ }));

    expect(await screen.findByText("Undervisningstiden er oprettet, men kalenderen kunne ikke opdateres. Genindlæs siden.")).toBeTruthy();
    expect(screen.queryByText("Undervisningstiden kunne ikke oprettes. Kontrollér tidspunkt og elevens aktive relation.")).toBeNull();
  });

  it("keeps the status change visible when the calendar refresh fails", async () => {
    let lessonReads = 0;
    fetchApi.mockImplementation(async (path, init) => {
      if (path === "/lessons/lesson-1" && init?.method === "PATCH") return { ...lesson, status: "COMPLETED" } as never;
      if (path === "/lessons") {
        lessonReads += 1;
        if (lessonReads === 1) return [lesson] as never;
        throw new Error("refresh failed");
      }
      if (path === "/assignments" || path === "/pieces") return [] as never;
      throw new Error("Unexpected API request");
    });
    render(<TeacherLessonCalendar teacherOf={teacherOf} />);
    fireEvent.click(await screen.findByRole("button", { name: "Markér gennemført" }));

    expect(await screen.findByText("Statusændringen er gemt, men kalenderen kunne ikke opdateres. Genindlæs siden.")).toBeTruthy();
    expect(screen.queryByText("Lektionen kunne ikke opdateres.")).toBeNull();
  });

  it("keeps the new homework visible when the calendar refresh fails", async () => {
    let lessonReads = 0;
    fetchApi.mockImplementation(async (path, init) => {
      if (path === "/lessons") {
        lessonReads += 1;
        if (lessonReads === 1) return [lesson] as never;
        throw new Error("refresh failed");
      }
      if (path === "/assignments" && init?.method === "POST") return { id: "assignment-new" } as never;
      if (path === "/assignments") return [] as never;
      if (path === "/pieces") return [{
        id: "piece-1", title: "Lille vals", composer: "Dansk komponist",
        versions: [{ id: "piece-version-1", version: 2 }],
      }] as never;
      throw new Error("Unexpected API request");
    });
    render(<TeacherLessonCalendar teacherOf={teacherOf} />);

    fireEvent.change(await screen.findByLabelText("Stykke til lektie for Alma"), { target: { value: "piece-version-1" } });
    fireEvent.change(screen.getByLabelText("Lektietitel"), { target: { value: "Øv takt 1–8" } });
    fireEvent.click(screen.getByRole("button", { name: /Opret lektie til lektionen/ }));

    expect(await screen.findByText("Lektien er oprettet og knyttet til undervisningstiden, men kalenderen kunne ikke opdateres. Genindlæs siden.")).toBeTruthy();
    expect(screen.queryByText("Lektien kunne ikke oprettes. Kontrollér repertoiret og lektionens status.")).toBeNull();
  });

  it("keeps the assignment link visible when the calendar refresh fails", async () => {
    let lessonReads = 0;
    fetchApi.mockImplementation(async (path, init) => {
      if (path === "/lessons") {
        lessonReads += 1;
        if (lessonReads === 1) return [lesson] as never;
        throw new Error("refresh failed");
      }
      if (path === "/assignments/assignment-1" && init?.method === "PATCH") return {} as never;
      if (path === "/assignments") return [{ id: "assignment-1", title: "Skalaøvelse", relationship: { id: "relationship-1" }, lessonId: null }] as never;
      if (path === "/pieces") return [] as never;
      throw new Error("Unexpected API request");
    });
    render(<TeacherLessonCalendar teacherOf={teacherOf} />);

    fireEvent.change(await screen.findByLabelText("Vælg lektie til Alma"), { target: { value: "assignment-1" } });
    fireEvent.click(screen.getByRole("button", { name: "Knyt lektie" }));

    expect(await screen.findByText("Lektien er knyttet til undervisningstiden, men kalenderen kunne ikke opdateres. Genindlæs siden.")).toBeTruthy();
    expect(screen.queryByText("Lektien kunne ikke knyttes til undervisningstiden.")).toBeNull();
  });

});
