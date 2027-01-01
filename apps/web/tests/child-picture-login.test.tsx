import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PictureSequencePicker from "../components/picture-sequence-picker";
import { loginWithChildPicture, type ChildPictureId } from "../lib/child-picture-login";

vi.mock("../lib/api", () => ({ apiBaseUrl: "http://api.test" }));

function PickerHarness() {
  const [value, setValue] = useState<ChildPictureId[]>([]);
  return <PictureSequencePicker value={value} onChange={setValue} />;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("picture sequence picker", () => {
  it("shows nine images and keeps the selected order", () => {
    render(<PickerHarness />);
    expect(screen.getAllByRole("button", { name: /Træ|Bil|Hus|Kat|Blomst|Stjerne|Fisk|Guitar|Sol/ })).toHaveLength(9);
    fireEvent.click(screen.getByRole("button", { name: "Træ" }));
    fireEvent.click(screen.getByRole("button", { name: "Bil" }));
    expect(screen.getByText("Din rækkefølge (2/9)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Træ, valgt som nummer 1" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Træ, valgt som nummer 1" }));
    expect(screen.getByText("Din rækkefølge (1/9)")).toBeTruthy();
  });
});

describe("child picture login", () => {
  it("sends email and the ordered image sequence with credentials", async () => {
    let seenInit: RequestInit | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      seenInit = init;
      return new Response(JSON.stringify({ user: { id: "student-1" } }), { status: 200, headers: { "content-type": "application/json" } });
    }));
    const sequence: ChildPictureId[] = ["tree", "car", "house", "cat", "flower", "star"];
    await loginWithChildPicture("Elev@Example.Test", sequence);
    expect(seenInit?.credentials).toBe("include");
    expect(JSON.parse(String(seenInit?.body))).toEqual({ email: "elev@example.test", sequence });
  });
});
