import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import OrganizationInvitations from "../app/organization-admin/organization-invitations";
import { apiFetch } from "../lib/auth";

vi.mock("../lib/auth", () => ({ apiFetch: vi.fn() }));

const fetchApi = vi.mocked(apiFetch);
const organizationId = "org-1";
const invitationsUrl = `/organization-admin/invitations?organizationId=${organizationId}`;
const pendingInvitation = {
  id: "invitation-1",
  email: "pending@example.test",
  role: "TEACHER" as const,
  status: "PENDING" as const,
  expiresAt: "2026-12-31T10:00:00.000Z",
  createdAt: "2026-12-20T10:00:00.000Z",
  acceptedAt: null,
  emailDelivery: null,
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("OrganizationInvitations", () => {
  it("beholder oprettelsesnotice, når listen ikke kan genindlæses", async () => {
    let listCalls = 0;
    fetchApi.mockImplementation(async (path, init) => {
      if (path === invitationsUrl) {
        listCalls += 1;
        if (listCalls === 1) return { invitations: [] } as never;
        throw new Error("refresh failed");
      }
      if (path === "/organization-admin/invitations" && init?.method === "POST") return {} as never;
      throw new Error("Unexpected API request");
    });
    render(<OrganizationInvitations organizationId={organizationId} />);
    expect(await screen.findByText("Ingen organisationsinvitationer endnu.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("E-mailadresse"), { target: { value: "new@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));

    expect(await screen.findByText("Invitationen er oprettet og lagt i e-mailkøen.")).toBeTruthy();
    expect(await screen.findByText("Invitationen er oprettet, men listen kunne ikke opdateres. Genindlæs siden.")).toBeTruthy();
    expect(screen.queryByText(/Invitationen kunne ikke oprettes/)).toBeNull();
    expect((screen.getByLabelText("E-mailadresse") as HTMLInputElement).value).toBe("");
  });

  it("beholder tilbagekaldelsesnotice, når listen ikke kan genindlæses", async () => {
    let listCalls = 0;
    fetchApi.mockImplementation(async (path, init) => {
      if (path === invitationsUrl) {
        listCalls += 1;
        if (listCalls === 1) return { invitations: [pendingInvitation] } as never;
        throw new Error("refresh failed");
      }
      if (path === "/organization-admin/invitations/invitation-1/revoke" && init?.method === "POST") return {} as never;
      throw new Error("Unexpected API request");
    });
    render(<OrganizationInvitations organizationId={organizationId} />);
    expect(await screen.findByText("pending@example.test")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tilbagekald" }));

    expect(await screen.findByText("Invitationen er tilbagekaldt.")).toBeTruthy();
    expect(await screen.findByText("Invitationen er tilbagekaldt, men listen kunne ikke opdateres. Genindlæs siden.")).toBeTruthy();
    expect(screen.queryByText(/Invitationen kunne ikke tilbagekaldes/)).toBeNull();
  });

  it("kalder onChanged efter oprettelse og tilbagekaldelse", async () => {
    const onChanged = vi.fn();
    fetchApi.mockImplementation(async (path, init) => {
      if (path === invitationsUrl) return { invitations: [pendingInvitation] } as never;
      if (path === "/organization-admin/invitations" && init?.method === "POST") return {} as never;
      if (path === "/organization-admin/invitations/invitation-1/revoke" && init?.method === "POST") return {} as never;
      throw new Error("Unexpected API request");
    });
    render(<OrganizationInvitations organizationId={organizationId} onChanged={onChanged} />);
    expect(await screen.findByText("pending@example.test")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("E-mailadresse"), { target: { value: "new@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));

    expect(await screen.findByText("Invitationen er oprettet og lagt i e-mailkøen.")).toBeTruthy();
    expect(onChanged).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Tilbagekald" }));

    expect(await screen.findByText("Invitationen er tilbagekaldt.")).toBeTruthy();
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it("viser oprettelsesfejl uden en falsk succesnotice", async () => {
    fetchApi.mockImplementation(async (path, init) => {
      if (path === invitationsUrl) return { invitations: [] } as never;
      if (path === "/organization-admin/invitations" && init?.method === "POST") throw new Error("create failed");
      throw new Error("Unexpected API request");
    });
    render(<OrganizationInvitations organizationId={organizationId} />);
    expect(await screen.findByText("Ingen organisationsinvitationer endnu.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("E-mailadresse"), { target: { value: "new@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Send invitation" }));

    expect(await screen.findByText("Invitationen kunne ikke oprettes. Kontrollér e-mailen, og se om der allerede findes en aktiv invitation.")).toBeTruthy();
    expect(screen.queryByText("Invitationen er oprettet og lagt i e-mailkøen.")).toBeNull();
  });
});
