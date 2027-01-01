import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import OnboardingChecklist from "../components/onboarding-checklist";

afterEach(cleanup);

describe("OnboardingChecklist", () => {
  it("gives students concrete next actions without changing their approved goals", () => {
    render(<OnboardingChecklist role="student" />);

    expect(screen.getByText("Kom godt i gang")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Se mine lektier ↗" }).getAttribute("href")).toBe("#mine-lektier");
    expect(screen.getByRole("link", { name: "Øv nu ↗" }).getAttribute("href")).toBe("#ovecoach");
    expect(screen.getByRole("link", { name: "Mine refleksioner under Mere ↗" }).getAttribute("href")).toBe("#mere");
    expect(screen.getByRole("link", { name: "Konto og billedlogin under Mere ↗" }).getAttribute("href")).toBe("#mere");
    expect(screen.getByText("Du vælger, om din lærer må se din refleksion.")).toBeTruthy();
  });

  it("provides role-specific administration and teaching starting points", () => {
    const { rerender } = render(<OnboardingChecklist role="teacher" />);
    expect(screen.getByRole("link", { name: "Mine elever ↗" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Kalender ↗" })).toBeTruthy();

    rerender(<OnboardingChecklist role="organization-admin" />);
    expect(screen.getByText("Invitér medlemmer")).toBeTruthy();
    expect(screen.getByText("Kontrollér roller")).toBeTruthy();

    rerender(<OnboardingChecklist role="pil-admin" />);
    expect(screen.getByRole("link", { name: "Brugeradministration ↗" }).getAttribute("href")).toBe("/admin/users");
    expect(screen.getByRole("link", { name: "Driftsstatus ↗" }).getAttribute("href")).toBe("/admin/operations");
  });
});
