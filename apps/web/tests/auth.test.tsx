import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, ApiError, clearToken, devLogin, getToken, setToken, useRoleGate } from "../lib/auth";

type FetchHandler = (input: RequestInfo | URL, init?: RequestInit) => Response | Promise<Response>;

let fetchHandler: FetchHandler;

const routerMock = { replace: vi.fn(), push: vi.fn() };

vi.mock("next/navigation", () => ({
  useRouter: () => routerMock,
}));

vi.mock("../lib/api", () => ({
  apiBaseUrl: "http://api.test",
}));

function stubFetch(handler: FetchHandler) {
  fetchHandler = handler;
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => fetchHandler(input, init)));
}

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

beforeEach(() => {
  localStorage.clear();
  routerMock.replace.mockClear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function Gate({ allowed }: { allowed: "teacher" | "student" }) {
  const { me, ready } = useRoleGate(allowed);
  if (!ready) return <p>Venter…</p>;
  return <p>Klar: {me?.user.displayName}</p>;
}

describe("apiFetch", () => {
  it("sætter Bearer-token og JSON-content-type", async () => {
    setToken("mit-token");
    let seenInit: RequestInit | undefined;
    stubFetch(async (_input, init) => {
      seenInit = init;
      return jsonResponse(200, { ok: true });
    });

    const data = await apiFetch<{ ok: boolean }>("/me", { method: "POST", body: JSON.stringify({ a: 1 }) });

    expect(data).toEqual({ ok: true });
    const headers = new Headers(seenInit?.headers);
    expect(headers.get("authorization")).toBe("Bearer mit-token");
    expect(headers.get("content-type")).toBe("application/json");
  });

  it("udløser token og omdirigerer ved 401", async () => {
    setToken("gammelt-token");
    stubFetch(async () => jsonResponse(401, { error: "Missing or invalid token." }));
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { pathname: "/teacher", assign: vi.fn() },
    });

    await expect(apiFetch("/me")).rejects.toBeInstanceOf(ApiError);
    expect(getToken()).toBeNull();
    expect(window.location.assign).toHaveBeenCalledWith("/login?udloebet=1");
  });

  it("kastet ApiError med statuskoden ved fejl", async () => {
    stubFetch(async () => jsonResponse(403, { error: "Forbidden" }));
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { pathname: "/login", assign: vi.fn() },
    });

    const error = await apiFetch("/me").catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(403);
  });
});

describe("devLogin", () => {
  it("gemmer token ved succes", async () => {
    stubFetch(async () => jsonResponse(200, { token: "nyt-token" }));

    await devLogin("elev@example.test");

    expect(getToken()).toBe("nyt-token");
  });

  it("forklarer venligt at dev-login er deaktiveret", async () => {
    stubFetch(async () => jsonResponse(404, { error: "Dev login is disabled." }));

    const error = await devLogin("elev@example.test").catch((e) => e);

    expect((error as ApiError).message).toContain("deaktiveret");
  });

  it("fortæller at e-mailen er ukendt", async () => {
    stubFetch(async () => jsonResponse(404, { error: "No user with that email." }));

    const error = await devLogin("ukendt@example.test").catch((e) => e);

    expect((error as ApiError).message).toBe("Ingen bruger med den e-mail.");
  });
});

describe("useRoleGate", () => {
  it("sender en bruger uden token til login", async () => {
    stubFetch(async () => jsonResponse(200, {}));

    render(<Gate allowed="teacher" />);

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/login"));
    expect(screen.getByText("Venter…")).toBeTruthy();
  });

  it("lukker en lærer ind på lærerportalen", async () => {
    setToken("token");
    stubFetch(async () =>
      jsonResponse(200, {
        user: { id: "u1", displayName: "Maria", email: "maria@example.test" },
        teacherOf: [{ relationshipId: "r1", student: { id: "u2", displayName: "Alma" } }],
        studentOf: [],
      }),
    );

    render(<Gate allowed="teacher" />);

    await waitFor(() => expect(screen.getByText("Klar: Maria")).toBeTruthy());
    expect(routerMock.replace).not.toHaveBeenCalled();
  });

  it("viser en elev videre til elevportalen fra lærerportalen", async () => {
    setToken("token");
    stubFetch(async () =>
      jsonResponse(200, {
        user: { id: "u2", displayName: "Alma", email: "alma@example.test" },
        teacherOf: [],
        studentOf: [{ relationshipId: "r1", teacher: { id: "u1", displayName: "Maria" } }],
      }),
    );

    render(<Gate allowed="teacher" />);

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/student"));
    clearToken();
  });
});
