import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import StudentAccount from "../app/student/student-account";
import { apiFetch } from "../lib/auth";

const routerMock = { replace: vi.fn() };

vi.mock("next/navigation", () => ({ useRouter: () => routerMock }));
vi.mock("../lib/auth", () => ({ apiFetch: vi.fn() }));

const fetchMock = vi.mocked(apiFetch);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function openConfirmation() {
  fireEvent.click(screen.getByRole("button", { name: "Slet min konto" }));
}

describe("StudentAccount", () => {
  it("viser kontooplysninger og konsekvenser og kan annullere", () => {
    render(<StudentAccount displayName="Alma Jensen" email="alma@example.test" />);

    expect(screen.getByText("Alma Jensen · alma@example.test")).toBeTruthy();
    expect(screen.getByText("Aktive undervisningsrelationer afsluttes.")).toBeTruthy();
    openConfirmation();
    expect(screen.getByText(/Vil du virkelig slette din konto/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Annullér" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Slet min konto" })).toBeTruthy();
  });

  it("sletter kontoen og viser loading før login-notice", async () => {
    let resolveDelete!: (value: { status: string }) => void;
    fetchMock.mockImplementation(() => new Promise((resolve) => { resolveDelete = resolve; }));
    render(<StudentAccount displayName="Alma Jensen" email="alma@example.test" />);

    openConfirmation();
    fireEvent.click(screen.getByRole("button", { name: "Ja, slet min konto" }));
    expect((screen.getByRole("button", { name: "Sletter…" }) as HTMLButtonElement).disabled).toBe(true);
    resolveDelete({ status: "DELETED" });

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/login?slettet=1"));
    expect(fetchMock).toHaveBeenCalledWith("/me", { method: "DELETE" });
  });

  it("viser fejl og bliver i kontoflowet ved mislykket sletning", async () => {
    fetchMock.mockRejectedValue(new Error("delete failed"));
    render(<StudentAccount displayName="Alma Jensen" email="alma@example.test" />);

    openConfirmation();
    fireEvent.click(screen.getByRole("button", { name: "Ja, slet min konto" }));

    expect(await screen.findByText("Kontoen kunne ikke slettes. Prøv igen, eller kontakt din lærer.")).toBeTruthy();
    expect(routerMock.replace).not.toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Ja, slet min konto" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
