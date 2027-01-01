import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminOperationsSettingsPage from "../app/admin/operations-settings/page";

const { apiFetch, replace } = vi.hoisted(() => ({ apiFetch: vi.fn(), replace: vi.fn() }));
vi.mock("../lib/auth", () => ({ apiFetch, destinationForMe: () => "/admin" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));

let lastBody: Record<string, unknown> | undefined;

beforeEach(() => {
  apiFetch.mockReset();
  replace.mockReset();
  lastBody = undefined;
  apiFetch.mockImplementation((path: string, init?: RequestInit) => {
    if (path === "/me") return Promise.resolve({ user: { role: "PIL_ADMIN" } });
    if (path === "/admin/operations-settings" && !init) return Promise.resolve({ config: null });
    if (path === "/admin/operations-settings" && init?.method === "PUT") {
      lastBody = JSON.parse(String(init.body)) as Record<string, unknown>;
      return Promise.resolve({ config: { id: 1, updatedAt: "2027-01-01T00:00:00.000Z", ...lastBody } });
    }
    return Promise.reject(new Error(`Unexpected request: ${path}`));
  });
});

afterEach(cleanup);

describe("AdminOperationsSettingsPage", () => {
  it("starts with empty fields and saves the values entered in the form", async () => {
    render(<AdminOperationsSettingsPage />);

    const hosting = await screen.findByLabelText("Hostingleverandør");
    expect((hosting as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("RPO (timer)") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Retention (dage)") as HTMLInputElement).value).toBe("");

    fireEvent.change(hosting, { target: { value: "  Min leverandør  " } });
    fireEvent.change(screen.getByLabelText("RPO (timer)"), { target: { value: "24" } });
    fireEvent.click(screen.getByRole("button", { name: "Gem driftsindstillinger" }));

    await waitFor(() => expect(lastBody).toBeDefined());
    expect(lastBody?.hostingProvider).toBe("Min leverandør");
    expect(lastBody?.rpoHours).toBe(24);
    expect(lastBody?.databaseProvider).toBeNull();
    expect(lastBody?.retentionDays).toBeNull();
    expect(await screen.findByText("Driftsindstillingerne er gemt.")).toBeTruthy();
  });
});
