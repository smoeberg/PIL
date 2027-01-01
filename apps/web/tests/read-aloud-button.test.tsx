import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ReadAloudButton from "../components/read-aloud-button";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ReadAloudButton", () => {
  it("starts and stops Danish speech synthesis", () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    class Utterance {
      lang = "";
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(public text: string) {}
    }
    vi.stubGlobal("speechSynthesis", { speak, cancel });
    vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
    render(<ReadAloudButton text="Godt øvet" />);
    fireEvent.click(screen.getByRole("button", { name: "Læs højt" }));
    expect(speak).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Stop oplæsning" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop oplæsning" }));
    expect(cancel).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Læs højt" })).toBeTruthy();
  });

  it("explains when speech synthesis is unavailable", () => {
    vi.stubGlobal("speechSynthesis", undefined);
    vi.stubGlobal("SpeechSynthesisUtterance", undefined);
    render(<ReadAloudButton text="Godt øvet" />);
    fireEvent.click(screen.getByRole("button", { name: "Læs højt" }));
    expect(screen.getByRole("alert").textContent).toContain("ikke tilgængelig");
  });
});
