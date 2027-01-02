import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PortalShell from "../components/portal-shell";

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn().mockResolvedValue({ notifications: [], unreadCount: 0 }) }));
vi.mock("../lib/auth", () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

afterEach(cleanup);

describe("PortalShell", () => {
  it("renders a labelled navigation with an explicit current page", () => {
    render(
      <PortalShell
        sectionLabel="UNDERVISNING"
        userLabel="teacher@example.test"
        navigation={[
          { href: "/teacher", label: "Overblik", icon: "⌂", active: true },
          { href: "#elever", label: "Mine elever", icon: "♙" },
        ]}
      >
        <div>Arbejdsområde</div>
      </PortalShell>,
    );

    expect(screen.getByRole("navigation", { name: "UNDERVISNING" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Overblik" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Mine elever" }).getAttribute("aria-current")).toBeNull();
    expect(screen.getByText("teacher@example.test")).toBeTruthy();
    expect(screen.getByRole("main").textContent).toContain("Arbejdsområde");
    const skipLink = screen.getByRole("link", { name: "Gå til hovedindhold" });
    expect(skipLink.getAttribute("href")).toBe("#portal-main");
    expect(document.getElementById("portal-main")?.getAttribute("tabindex")).toBe("-1");
  });

  it("provides an expandable mobile menu without removing navigation links", () => {
    render(
      <PortalShell
        sectionLabel="UNDERVISNING"
        navigation={[{ href: "/teacher", label: "Overblik", icon: "⌂", active: true }]}
      >
        <div>Arbejdsområde</div>
      </PortalShell>,
    );

    const toggle = screen.getByRole("button", { name: "Menu" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("navigation", { name: "UNDERVISNING" })).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Luk menu" }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("link", { name: "Overblik" }));
    expect(screen.getByRole("button", { name: "Menu" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps all supplied navigation items available to keyboard and assistive technology", () => {
    render(
      <PortalShell
        sectionLabel="ELEV"
        navigation={[{ href: "#opgaver", label: "Mine opgaver", icon: "♫" }]}
      >
        <div>Elevområde</div>
      </PortalShell>,
    );

    expect(screen.getByRole("link", { name: "Mine opgaver" })).toBeTruthy();
  });

  it("can leave the account link to a dedicated More section", () => {
    render(
      <PortalShell
        sectionLabel="ELEV"
        showAccountLink={false}
        navigation={[{ href: "#mere", label: "Mere", icon: "⚙" }]}
      >
        <div>Elevområde</div>
      </PortalShell>,
    );

    expect(screen.queryByRole("link", { name: "Konto og profil" })).toBeNull();
    expect(screen.getByRole("link", { name: "Mere" })).toBeTruthy();
  });
});
