import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChildPictureLoginForm from "../components/child-picture-login-form";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

afterEach(cleanup);

describe("ChildPictureLoginForm", () => {
  it("forklarer voksenaktivering og barnets eget billedvalg før login", () => {
    render(<ChildPictureLoginForm />);

    expect(screen.getByText("En voksen slår billedlogin til for din konto.")).toBeTruthy();
    expect(screen.getByText("Skriv din e-mail og vælg 6–9 billeder i den rækkefølge, du vil huske.")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Sådan logger du ind med billeder" })).toBeTruthy();
    expect(screen.getByLabelText("E-mail")).toBeTruthy();
  });
});
