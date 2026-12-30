import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import NotificationCenter from "../components/notification-center";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock("../lib/auth", () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

afterEach(() => { cleanup(); apiFetch.mockReset(); });

describe("NotificationCenter", () => {
  it("shows unread count, marks one notification read and supports mark all read", async () => {
    apiFetch.mockResolvedValueOnce({
      unreadCount: 2,
      notifications: [
        { id: "n1", type: "MESSAGE", title: "Ny besked", body: "Du har fået en besked.", href: "/messages", createdAt: "2026-12-30T08:00:00Z", readAt: null },
        { id: "n2", type: "FEEDBACK", title: "Ny feedback", body: null, href: "/student", createdAt: "2026-12-30T07:00:00Z", readAt: null },
      ],
    });
    render(<NotificationCenter />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifikationer, 2 ulæste" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Notifikationer, 2 ulæste" }));
    expect(screen.getByRole("link", { name: "Ny besked" })).toBeTruthy();
    apiFetch.mockResolvedValueOnce({ updated: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Markér Ny besked som læst" }));
    await waitFor(() => expect(screen.getByText("1 ulæste")).toBeTruthy());
    apiFetch.mockResolvedValueOnce({ updated: 1 });
    fireEvent.click(screen.getByRole("button", { name: "Markér alle som læst" }));
    await waitFor(() => expect(screen.getByText("0 ulæste")).toBeTruthy());
  });

  it("shows an explicit empty state and safely falls back from an external destination", async () => {
    apiFetch.mockResolvedValueOnce({
      unreadCount: 0,
      notifications: [{ id: "n3", type: "SYSTEM", title: "Systembesked", body: null, href: "https://example.test", createdAt: "2026-12-30T06:00:00Z", readAt: "2026-12-30T07:00:00Z" }],
    });
    render(<NotificationCenter />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifikationer" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Notifikationer" }));
    expect(screen.getByRole("link", { name: "Systembesked" }).getAttribute("href")).toBe("/account");
    expect(screen.queryByRole("button", { name: /Markér alle/ })).toBeNull();
  });


  it("shows a clear empty state when the account has no notifications", async () => {
    apiFetch.mockResolvedValueOnce({ unreadCount: 0, notifications: [] });
    render(<NotificationCenter />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifikationer" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Notifikationer" }));
    expect(screen.getByText("Du har ingen notifikationer endnu.")).toBeTruthy();
  });

  it("reports load errors instead of showing a false empty state", async () => {
    apiFetch.mockRejectedValueOnce(new Error("offline"));
    render(<NotificationCenter />);
    fireEvent.click(screen.getByRole("button", { name: "Notifikationer" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Notifikationer kunne ikke hentes. Prøv igen."));
    expect(screen.queryByText("Du har ingen notifikationer endnu.")).toBeNull();
  });
});
