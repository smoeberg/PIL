import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChildPictureSetupControl from "../components/child-picture-setup-control";
import { fetchOwnChildPictureLoginStatus } from "../lib/child-picture-login";

vi.mock("../lib/child-picture-login", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/child-picture-login")>();
  return {
    ...actual,
    fetchOwnChildPictureLoginStatus: vi.fn(),
    configureOwnChildPictureLogin: vi.fn(),
  };
});

const fetchStatus = vi.mocked(fetchOwnChildPictureLoginStatus);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ChildPictureSetupControl", () => {
  it("forklarer at en voksen skal aktivere billedlogin først", async () => {
    fetchStatus.mockResolvedValue({ enabled: false, configured: false, updatedAt: null });
    render(<ChildPictureSetupControl />);

    expect(await screen.findByRole("heading", { name: "Billedlogin til børn" })).toBeTruthy();
    expect(screen.getByText(/Din lærer eller en voksen skal slå billedlogin til først/)).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Vælg billeder i rækkefølge" })).toBeNull();
  });

  it("guider eleven gennem valg af egne billeder når tilvalget er aktivt", async () => {
    fetchStatus.mockResolvedValue({ enabled: true, configured: false, updatedAt: null });
    render(<ChildPictureSetupControl />);

    expect(await screen.findByRole("list", { name: "Sådan vælger du dine billeder" })).toBeTruthy();
    expect(screen.getByText("Venter på elev")).toBeTruthy();
    expect(screen.getByText(/Du er logget ind\. Vælg nu selv/)).toBeTruthy();
    expect(screen.getByText("Vælg mindst 6 billeder.")).toBeTruthy();
    expect(screen.getByText("Gem dem. Kun du kender rækkefølgen.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /Træ|Bil|Hus|Kat|Blomst|Stjerne|Fisk|Guitar|Sol/ })).toHaveLength(9);
  });

  it("viser at et konfigureret billedlogin kan skiftes", async () => {
    fetchStatus.mockResolvedValue({ enabled: true, configured: true, updatedAt: "2027-01-01T10:00:00.000Z" });
    render(<ChildPictureSetupControl />);

    expect(await screen.findByText(/Dit billedlogin er aktivt/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Skift billeder" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Vælg billeder i rækkefølge" })).toBeNull();
  });
});
