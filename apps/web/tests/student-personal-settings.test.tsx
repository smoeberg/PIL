import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StudentPersonalSettings from "../components/student-personal-settings";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("../lib/auth", () => ({ apiFetch }));

beforeEach(() => {
  apiFetch.mockReset();
  apiFetch.mockImplementation((path: string, init?: RequestInit) => {
    if (path === "/me/personal-goals" && !init) return Promise.resolve({ goals: [] });
    if (path === "/me/practice-preference" && !init) return Promise.resolve({ preference: null });
    if (path === "/me/personal-goals" && init?.method === "POST") {
      return Promise.resolve({ goal: { id: "goal-1", title: "Spil roligt", description: null, targetDate: null, status: "ACTIVE", createdAt: new Date().toISOString() } });
    }
    if (path === "/me/practice-preference" && init?.method === "PUT") {
      return Promise.resolve({ preference: { minutesPerWeek: 45, preferredDays: ["MONDAY"] } });
    }
    return Promise.reject(new Error(`Unexpected request: ${path}`));
  });
});

afterEach(cleanup);

describe("StudentPersonalSettings", () => {
  it("adds a personal goal without touching teacher-approved progression", async () => {
    render(<StudentPersonalSettings />);
    expect(await screen.findByText("Du har ikke tilføjet et personligt mål endnu.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Hvad vil du øve?"), { target: { value: "Spil roligt" } });
    fireEvent.click(screen.getByRole("button", { name: "Tilføj mål" }));
    expect(await screen.findByText("Spil roligt")).toBeTruthy();
    expect(apiFetch).toHaveBeenCalledWith("/me/personal-goals", expect.objectContaining({ method: "POST" }));
    expect(screen.getByText("Dit mål er gemt. Det ændrer ikke din lærers godkendte progression.")).toBeTruthy();
  });

  it("saves weekly practice preferences", async () => {
    render(<StudentPersonalSettings />);
    expect(await screen.findByText("Mine øvevaner")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Hvor mange minutter vil du øve om ugen?"), { target: { value: "45" } });
    fireEvent.click(screen.getByLabelText("Mandag"));
    fireEvent.click(screen.getByRole("button", { name: "Gem øvevaner" }));
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith("/me/practice-preference", expect.objectContaining({
      method: "PUT",
      body: JSON.stringify({ minutesPerWeek: 45, preferredDays: ["MONDAY"] }),
    })));
    expect(await screen.findByText("Din øvepræference er gemt.")).toBeTruthy();
  });
});
