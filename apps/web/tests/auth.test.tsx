import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, ApiError, devLogin, requestMagicLink, useRoleGate, verifyMagicLink, endPracticeSession, declineRelationship, destinationForMe } from "../lib/auth";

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
  routerMock.replace.mockClear();
  routerMock.push.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Gate({ allowed }: { allowed: "teacher" | "student" }) {
  const { me, ready } = useRoleGate(allowed);
  if (!ready) return <p>Venter…</p>;
  return <p>Klar: {me?.user.displayName}</p>;
}

describe("apiFetch", () => {
  it("sender credentials og JSON-content-type i stedet for en Bearer-token", async () => {
    let seenInit: RequestInit | undefined;
    stubFetch(async (_input, init) => {
      seenInit = init;
      return jsonResponse(200, { ok: true });
    });

    const data = await apiFetch<{ ok: boolean }>("/me", { method: "POST", body: JSON.stringify({ a: 1 }) });

    expect(data).toEqual({ ok: true });
    const headers = new Headers(seenInit?.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(headers.get("content-type")).toBe("application/json");
    expect(seenInit?.credentials).toBe("include");
  });

  it("omdirigerer til login med udløb ved 401", async () => {
    stubFetch(async () => jsonResponse(401, { error: "Missing or invalid token." }));
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { pathname: "/teacher", assign: vi.fn() },
    });

    await expect(apiFetch("/me")).rejects.toBeInstanceOf(ApiError);
    expect(window.location.assign).toHaveBeenCalledWith("/login?udloebet=1");
  });

  it("kaster ApiError med statuskoden ved fejl", async () => {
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
  it("sender credentials og gemmer ikke token i localStorage", async () => {
    let seenInit: RequestInit | undefined;
    stubFetch(async (_input, init) => {
      seenInit = init;
      return jsonResponse(200, { user: { id: "u1" } });
    });

    await devLogin("elev@example.test");

    expect(seenInit?.credentials).toBe("include");
    expect(window.localStorage.length).toBe(0);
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

describe("magic link", () => {
  it("beder om et login-link og viser evt. udviklingslinket", async () => {
    let seenInit: RequestInit | undefined;
    stubFetch(async (_input, init) => {
      seenInit = init;
      return jsonResponse(202, { status: "accepted", devLink: "http://api.test/magisk?token=abc" });
    });

    const devLink = await requestMagicLink("elev@example.test");

    expect(devLink).toBe("http://api.test/magisk?token=abc");
    const headers = new Headers(seenInit?.headers);
    expect(headers.get("content-type")).toBe("application/json");
    expect(seenInit?.credentials).toBe("include");
  });

  it("returnerer null uden udviklingslink i produktion", async () => {
    stubFetch(async () => jsonResponse(202, { status: "accepted" }));

    await expect(requestMagicLink("elev@example.test")).resolves.toBeNull();
  });

  it("afviser et ugyldigt link med en dansk forklaring", async () => {
    stubFetch(async () => jsonResponse(401, { error: "Login-linket er ugyldigt eller udløbet." }));

    const error = await verifyMagicLink("bad-token").catch((e) => e);

    expect((error as ApiError).message).toBe("Login-linket er ugyldigt eller udløbet.");
  });

  it("udfylder sessionen via cookie ved et gyldigt link", async () => {
    let seenInit: RequestInit | undefined;
    stubFetch(async (_input, init) => {
      seenInit = init;
      return jsonResponse(200, { user: { id: "u1", displayName: "Maria", email: "maria@example.test" } });
    });

    await verifyMagicLink("good-token");

    expect(seenInit?.credentials).toBe("include");
    expect(JSON.parse(String(seenInit?.body))).toEqual({ token: "good-token" });
  });
});


describe("relationship invitation decline", () => {
  it("uses the student-only decline endpoint", async () => {
    let seenUrl = "";
    let seenInit: RequestInit | undefined;
    stubFetch(async (input, init) => {
      seenUrl = String(input);
      seenInit = init;
      return jsonResponse(200, { id: "relationship-1", status: "DECLINED" });
    });
    await expect(declineRelationship("relationship-1")).resolves.toMatchObject({ status: "DECLINED" });
    expect(seenUrl).toBe("http://api.test/relationships/relationship-1/decline");
    expect(seenInit?.method).toBe("POST");
    expect(seenInit?.credentials).toBe("include");
  });
});

describe("practice session completion", () => {
  it("saves an explicit end timestamp through the session API", async () => {
    let seenUrl = "";
    let seenInit: RequestInit | undefined;
    stubFetch(async (input, init) => {
      seenUrl = String(input);
      seenInit = init;
      return jsonResponse(200, { id: "session-1" });
    });

    await endPracticeSession("session-1", "2026-12-15T12:30:00.000Z");

    expect(seenUrl).toBe("http://api.test/practice-sessions/session-1");
    expect(seenInit?.method).toBe("PATCH");
    expect(JSON.parse(String(seenInit?.body))).toEqual({ endedAt: "2026-12-15T12:30:00.000Z" });
  });
});

describe("useRoleGate", () => {
  const roleCases = [
    { role: "TEACHER", portal: "teacher", destination: "ready" },
    { role: "TEACHER", portal: "student", destination: "/teacher" },
    { role: "STUDENT", portal: "teacher", destination: "/student" },
    { role: "STUDENT", portal: "student", destination: "ready" },
    { role: "ORGANIZATION_ADMIN", portal: "teacher", destination: "/organization-admin" },
    { role: "ORGANIZATION_ADMIN", portal: "student", destination: "/organization-admin" },
    { role: "PIL_ADMIN", portal: "teacher", destination: "/admin" },
    { role: "PIL_ADMIN", portal: "student", destination: "/admin" },
  ] as const;

  it.each(roleCases)("$role på $portal-portalen håndteres eksplicit", async ({ role, portal, destination }) => {
    stubFetch(async () =>
      jsonResponse(200, {
        user: { id: "u1", displayName: "Testbruger", email: "test@example.test", role },
        memberships: role === "ORGANIZATION_ADMIN"
          ? [{ organizationId: "org-1", role: "ORGANIZATION_ADMIN", active: true }]
          : [],
        teacherOf: [],
        studentOf: [],
      }),
    );

    render(<Gate allowed={portal} />);

    if (destination === "ready") {
      await waitFor(() => expect(screen.getByText("Klar: Testbruger")).toBeTruthy());
      expect(routerMock.replace).not.toHaveBeenCalled();
    } else {
      await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith(destination));
      expect(screen.getByText("Venter…")).toBeTruthy();
    }
  });

  it("sender en bruger uden gylden session til login", async () => {
    stubFetch(async () => jsonResponse(401, { error: "Missing or invalid token." }));
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { pathname: "/teacher", assign: vi.fn() },
    });

    render(<Gate allowed="teacher" />);

    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/login"));
    expect(screen.queryByText("Klar: Maria")).toBeNull();
  });

  it("afviser en ukendt runtime-rolle til neutral indgang på begge portaler", async () => {
    for (const portal of ["teacher", "student"] as const) {
      routerMock.replace.mockClear();
      stubFetch(async () =>
        jsonResponse(200, {
          user: { id: "u1", displayName: "Testbruger", email: "test@example.test", role: "UNKNOWN_ROLE" },
          memberships: [],
          teacherOf: [],
          studentOf: [],
        }),
      );

      const view = render(<Gate allowed={portal} />);
      await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith("/"));
      view.unmount();
    }
  });
});

describe("destinationForMe", () => {
  const makeMe = (
    role: "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN" | "PIL_ADMIN",
    memberships: { organizationId: string; role: "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN" | "PIL_ADMIN"; active: boolean }[] = [],
  ) => ({
    user: { id: "u1", displayName: "Test", email: "test@example.test", role },
    memberships,
    teacherOf: [],
    studentOf: [],
  });

  const landingCases: {
    role: "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN" | "PIL_ADMIN";
    memberships: { organizationId: string; role: "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN" | "PIL_ADMIN"; active: boolean }[];
    expected: string;
  }[] = [
    { role: "TEACHER", memberships: [], expected: "/teacher" },
    { role: "STUDENT", memberships: [], expected: "/student" },
    { role: "ORGANIZATION_ADMIN", memberships: [{ organizationId: "org-1", role: "ORGANIZATION_ADMIN", active: true }], expected: "/organization-admin" },
    { role: "ORGANIZATION_ADMIN", memberships: [], expected: "/" },
    { role: "PIL_ADMIN", memberships: [], expected: "/admin" },
    { role: "PIL_ADMIN", memberships: [{ organizationId: "org-1", role: "ORGANIZATION_ADMIN", active: true }], expected: "/admin" },
  ];

  it.each(landingCases)("routes $role to the correct workspace", ({ role, memberships, expected }) => {
    expect(destinationForMe(makeMe(role, memberships))).toBe(expected);
  });

  it("does not use an inactive organization-admin membership", () => {
    expect(destinationForMe(makeMe("TEACHER", [
      { organizationId: "org-1", role: "ORGANIZATION_ADMIN", active: false },
    ]))).toBe("/teacher");
  });
});
