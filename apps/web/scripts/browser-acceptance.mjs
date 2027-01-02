/* global process, fetch, AbortSignal, console, window, document, URL */
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createRequire } from "node:module";
import { openStudentExtras } from "./browser-student.mjs";
import { assertAutomatedAccessibility } from "./accessibility.mjs";

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) {
  throw new Error("PLAYWRIGHT_MODULE_PATH must point to the installed Playwright package.");
}
const require = createRequire(import.meta.url);
const { chromium } = require(modulePath);

function fulfillJson(route, status, body) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

const baseUrl = process.env.PIL_BROWSER_BASE_URL ?? "http://127.0.0.1:3100";
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const server = spawn(
  "pnpm",
  ["exec", "next", "start", "--hostname", "127.0.0.1", "--port", "3100"],
  { cwd: process.cwd(), stdio: "inherit", env: process.env },
);

async function assertResponsiveAndKeyboard(page, label, pageErrors) {
  for (const width of [360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }));
    assert.ok(
      dimensions.document <= dimensions.viewport + 2 && dimensions.body <= dimensions.viewport + 2,
      `${label} has horizontal overflow at ${width}px: ${JSON.stringify(dimensions)}`,
    );
    const mobileMenu = page.getByRole("button", { name: "Menu" });
    if (await mobileMenu.count() && await mobileMenu.isVisible()) {
      await mobileMenu.click();
      await page.getByRole("button", { name: "Luk menu" }).waitFor({ state: "visible" });
      const expanded = await page.locator(".mobile-nav-toggle").getAttribute("aria-expanded");
      assert.equal(expanded, "true", `${label} mobile navigation must expose its expanded state at ${width}px.`);
      const expandedDimensions = await page.evaluate(() => ({
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
      }));
      assert.ok(
        expandedDimensions.document <= expandedDimensions.viewport + 2 && expandedDimensions.body <= expandedDimensions.viewport + 2,
        `${label} has horizontal overflow with mobile navigation open at ${width}px: ${JSON.stringify(expandedDimensions)}`,
      );
    }
    if (await page.locator(".side-nav").count()) {
      const visibleLabels = await page.locator(".side-nav .nav-text").evaluateAll((elements) => elements.filter((element) => {
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0;
      }).length);
      assert.ok(visibleLabels > 0, `${label} must keep navigation labels visible at ${width}px.`);
    }
    if (await page.locator(".side-nav a").count()) {
      const smallTargets = await page.locator(".side-nav a").evaluateAll((elements) => elements.filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.height < 44 || rect.width < 44;
      }).length);
      assert.equal(smallTargets, 0, `${label} has navigation targets smaller than 44px at ${width}px.`);
    }
    if (await page.getByRole("button", { name: "Luk menu" }).count()) {
      await page.getByRole("button", { name: "Luk menu" }).click();
    }
    if (await page.locator(".app-shell button").count()) {
      const smallButtons = await page.locator(".app-shell button").evaluateAll((elements) => elements.filter((element) => {
        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0 && (rect.height < 44 || rect.width < 44);
      }).length);
      assert.equal(smallButtons, 0, `${label} has buttons smaller than 44px at ${width}px.`);
    }
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  // Start the tab walk from the document, not from a previously focused
  // control that may have become hidden during the responsive viewport checks.
  await page.evaluate(() => {
    document.activeElement?.blur?.();
  });
  let focus = null;
  const tabStopSelector =
    'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  const tabStopCount = await page.locator(tabStopSelector).count();
  const focusDiagnostics = await page.evaluate((selector) => ({
    url: window.location.href,
    readyState: document.readyState,
    tabStops: document.querySelectorAll(selector).length,
    anchors: document.querySelectorAll("a[href]").length,
    buttons: document.querySelectorAll("button").length,
    bodyText: document.body?.innerText.slice(0, 500) ?? "",
  }), tabStopSelector);
  focusDiagnostics.pageErrors = pageErrors;
  const maxTabAttempts = Math.min(Math.max(tabStopCount + 1, 10), 200);
  for (let attempt = 0; attempt < maxTabAttempts && !focus?.visible; attempt += 1) {
    await page.keyboard.press("Tab");
    focus = await page.evaluate(() => {
      const element = document.activeElement;
      if (!element || element === document.body) return null;
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return {
        tag: element.tagName,
        visible: style.visibility !== "hidden" && style.display !== "none" && rect.width > 0 && rect.height > 0,
      };
    });
  }
  assert.ok(
    focus?.visible,
    `${label} must expose a visible keyboard focus target within its tab sequence (tab stops: ${tabStopCount}, active element: ${await page.evaluate(() => document.activeElement?.tagName ?? "none")}, page: ${JSON.stringify(focusDiagnostics)}).`,
  );
  if (await page.locator(".portal-skip-link").count()) {
    assert.equal(await page.locator("#portal-main").count(), 1, `${label} must have one skip-link target.`);
    await page.locator(".portal-skip-link").focus();
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement?.id), "portal-main", `${label} skip link must focus the main content.`);
  }
  await assertAutomatedAccessibility(page, label);
  console.log(`PASS ${label} is responsive at mobile/tablet/desktop widths and keyboard-focusable`);
}

async function assertNoHorizontalOverflow(page, label) {
  for (const width of [360, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
    }));
    assert.ok(
      dimensions.document <= dimensions.viewport + 2 && dimensions.body <= dimensions.viewport + 2,
      `${label} has horizontal overflow at ${width}px: ${JSON.stringify(dimensions)}`,
    );
  }
  await page.setViewportSize({ width: 1280, height: 900 });
  console.log(`PASS ${label} has no horizontal overflow at mobile/tablet/desktop widths`);
}

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`Next.js server exited early with code ${server.exitCode}.`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) {
        const health = await response.json();
        assert.equal(health.status, "ok");
        assert.equal(health.service, "pil-web");
        ready = true;
        break;
      }
    } catch {
      // The production server is still starting.
    }
    await delay(1_000);
  }
  assert.equal(ready, true, "Next.js production server did not become ready.");

  browser = await chromium.launch({ headless: true });
  const pageErrors = [];
  const page = await browser.newPage();
  page.on("pageerror", (error) => pageErrors.push(`[page] ${error.message}`));

  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.getByRole("heading", { name: /God øvning/i }).waitFor();
  assert.equal(await page.getByRole("link", { name: /Gå til elevens øverum/i }).count(), 1);
  assert.equal(await page.getByRole("link", { name: /Åbn lærerens arbejdsplads/i }).count(), 1);
  console.log("PASS landing page renders the main learning routes");
  const designSystemPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  designSystemPage.on("pageerror", (error) => pageErrors.push(`[designSystemPage] ${error.message}`));
  await designSystemPage.goto(`${baseUrl}/design-system`, { waitUntil: "networkidle" });
  await designSystemPage.getByRole("heading", { name: "Et roligt og tydeligt arbejdsrum for læring." }).waitFor();
  assert.equal(await designSystemPage.getByRole("button").count(), 4);
  assert.equal(await designSystemPage.getByLabel("Elevens navn").inputValue(), "Anna Jensen");
  assert.equal(await designSystemPage.getByText("Gennemført", { exact: true }).count(), 1);
  const deadDesignSystemAnchors = await designSystemPage.locator('a[href^="#"]').evaluateAll((anchors) => anchors.filter((anchor) => {
    const href = anchor.getAttribute("href") ?? "";
    return href.length > 1 && !document.getElementById(href.slice(1));
  }).map((anchor) => anchor.getAttribute("href")));
  assert.deepEqual(deadDesignSystemAnchors, [], "Design system reference contains dead local anchors.");
  await assertResponsiveAndKeyboard(designSystemPage, "PIL design system reference", pageErrors);
  await designSystemPage.close();
  console.log("PASS PIL design system reference renders tokens, components and responsive layout");


  await page.getByRole("link", { name: "Log ind" }).click();
  await page.getByRole("heading", { name: /Velkommen tilbage/i }).waitFor();
  const emailInputs = page.locator('input[type="email"]');
  assert.equal(await emailInputs.count(), 2, "Login and teacher-registration email fields should render.");
  assert.equal(await emailInputs.nth(0).getAttribute("required"), "");
  console.log("PASS login page renders login and teacher-registration forms");

  const roleLandingPage = await browser.newPage();
  roleLandingPage.on("pageerror", (error) => pageErrors.push(`[roleLandingPage] ${error.stack ?? error.message} (URL: ${roleLandingPage.url()})`));
  const apiOrigin = new URL(apiUrl).origin;
  let roleLandingMe = null;
  let roleLandingToken = 0;
  const makeRoleLandingMe = (role, memberships = []) => ({
    user: { id: `role-${role}`, displayName: `Test ${role}`, email: `${role.toLowerCase()}@example.test`, role },
    memberships,
    teacherOf: [],
    studentOf: [],
  });
  await roleLandingPage.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== apiOrigin) return route.continue();
    const method = request.method();
    if (url.pathname === "/auth/magic-link" && method === "POST") {
      roleLandingToken += 1;
      return fulfillJson(route, 202, {
        status: "accepted",
        devLink: `${baseUrl}/login/magisk?token=role-${roleLandingToken}`,
      });
    }
    if (url.pathname === "/auth/magic-link/verify" && method === "POST") {
      return fulfillJson(route, 200, {});
    }
    if (url.pathname === "/auth/dev-login" && method === "POST") {
      return fulfillJson(route, 200, {});
    }
    if (url.pathname === "/me" && method === "GET") {
      return fulfillJson(route, 200, roleLandingMe);
    }
    if (url.pathname === "/admin/operations" && method === "GET") {
      return fulfillJson(route, 200, {
        generatedAt: "2026-12-22T12:00:00.000Z",
        workers: [],
        analysis: { pending: 0, running: 0, completed: 0, failed: 0, expiredLeases: 0 },
        invitationMail: { pending: 0, processing: 0, sent: 0, failed: 0, deadLetters: 0, expiredLeases: 0 },
        organizationInvitationMail: { pending: 0, processing: 0, sent: 0, failed: 0, deadLetters: 0, expiredLeases: 0 },
      });
    }
    if (url.pathname === "/organization-admin/overview" && method === "GET") {
      return fulfillJson(route, 200, { organizations: [] });
    }
    if (url.pathname === "/organization-admin/audit" && method === "GET") {
      return fulfillJson(route, 200, { events: [] });
    }
    if (url.pathname === "/organization-admin/invitations" && method === "GET") {
      return fulfillJson(route, 200, { invitations: [] });
    }
    if (url.pathname === "/teacher/reports/progress" && method === "GET") {
      return fulfillJson(route, 200, { generatedAt: "2026-12-29T00:00:00.000Z", rows: [] });
    }
    if (url.pathname === "/levels" && method === "GET") {
      return fulfillJson(route, 200, { levels: [] });
    }
    if (method === "GET") return fulfillJson(route, 200, []);
    return fulfillJson(route, 404, { error: `Unmocked role landing request: ${method} ${url.pathname}` });
  });

  const roleLandingCases = [
    { role: "PIL_ADMIN", memberships: [], expected: "/admin" },
    {
      role: "TEACHER",
      memberships: [{ organizationId: "org-1", role: "ORGANIZATION_ADMIN", active: true }],
      expected: "/organization-admin",
    },
    { role: "TEACHER", memberships: [], expected: "/teacher" },
    { role: "STUDENT", memberships: [], expected: "/student" },
    { role: "ORGANIZATION_ADMIN", memberships: [], expected: "/" },
    { role: "UNKNOWN_ROLE", memberships: [], expected: "/" },
  ];
  for (const testCase of roleLandingCases) {
    roleLandingMe = makeRoleLandingMe(testCase.role, testCase.memberships);
    await roleLandingPage.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
    await roleLandingPage.locator('input[type="email"]').nth(0).fill(`${testCase.role.toLowerCase()}@example.test`);
    await roleLandingPage.getByRole("button", { name: "Send login-link", exact: true }).click();
    await roleLandingPage.getByRole("link", { name: "Åbn login-linket her (kun i udvikling)" }).click();
    await roleLandingPage.waitForURL((url) => url.pathname === testCase.expected, { timeout: 15_000 });
    assert.equal(new URL(roleLandingPage.url()).pathname, testCase.expected);
    console.log(`PASS ${testCase.role} magic-link login lands on ${testCase.expected}`);
  }

  for (const testCase of [
    { role: "TEACHER", button: "Lærer · Maria", expected: "/teacher" },
    { role: "STUDENT", button: "Elev · Alma", expected: "/student" },
  ]) {
    roleLandingMe = makeRoleLandingMe(testCase.role);
    await roleLandingPage.goto(`${baseUrl}/login`, { waitUntil: "networkidle" });
    await roleLandingPage.getByRole("button", { name: testCase.button, exact: true }).click();
    await roleLandingPage.waitForURL((url) => url.pathname === testCase.expected, { timeout: 15_000 });
    console.log(`PASS ${testCase.role} dev-login lands on ${testCase.expected}`);
  }

  for (const testCase of [
    { role: "PIL_ADMIN", memberships: [], source: "/teacher", expected: "/admin" },
    {
      role: "TEACHER",
      memberships: [{ organizationId: "org-1", role: "ORGANIZATION_ADMIN", active: true }],
      source: "/student",
      expected: "/organization-admin",
    },
    { role: "TEACHER", memberships: [], source: "/student", expected: "/teacher" },
    { role: "STUDENT", memberships: [], source: "/teacher", expected: "/student" },
  ]) {
    roleLandingMe = makeRoleLandingMe(testCase.role, testCase.memberships);
    await roleLandingPage.goto(`${baseUrl}${testCase.source}`, { waitUntil: "domcontentloaded" });
    await roleLandingPage.waitForURL((url) => url.pathname === testCase.expected, { timeout: 15_000 });
    console.log(`PASS ${testCase.role} portal gate redirects ${testCase.source} to ${testCase.expected}`);
  }
  await roleLandingPage.close();

  const protectedPage = await browser.newPage();
  protectedPage.on("pageerror", (error) => pageErrors.push(`[protectedPage] ${error.message}`));
  await protectedPage.route("**/me", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ error: "Unauthenticated" }),
    }),
  );
  await protectedPage.goto(`${baseUrl}/teacher`, { waitUntil: "domcontentloaded" });
  await protectedPage.waitForURL((url) => url.pathname === "/login", { timeout: 15_000 });
  console.log("PASS protected teacher portal redirects unauthenticated users to login");
  await protectedPage.goto(`${baseUrl}/student`, { waitUntil: "domcontentloaded" });
  await protectedPage.waitForURL((url) => url.pathname === "/login", { timeout: 15_000 });
  console.log("PASS protected student portal redirects unauthenticated users to login");

  const adminAccessPage = await browser.newPage();
  adminAccessPage.on("pageerror", (error) => pageErrors.push(`[adminAccessPage] ${error.message}`));
  await adminAccessPage.route("**/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      user: { id: "student-user", displayName: "Elev", email: "elev@example.test", role: "STUDENT" },
      memberships: [], teacherOf: [], studentOf: [],
    }),
  }));
  for (const path of ["/admin", "/admin/users", "/admin/organizations", "/admin/mail", "/admin/operations", "/admin/audit"]) {
    await adminAccessPage.goto(`${baseUrl}${path}`, { waitUntil: "domcontentloaded" });
    await adminAccessPage.waitForURL((url) => url.pathname === "/student", { timeout: 15_000 });
  }
  console.log("PASS PIL admin pages redirect authenticated non-admin users to their own portal");
  await adminAccessPage.close();

  const invitationPage = await browser.newPage();
  invitationPage.on("pageerror", (error) => pageErrors.push(`[invitationPage] ${error.message}`));
  let declineCalls = 0;
  const pendingRelationship = {
    id: "invitation-1",
    teacherId: "teacher-1",
    studentId: "student-1",
    status: "PENDING",
    teacher: { id: "teacher-1", displayName: "Test Lærer", email: "teacher@example.test" },
    student: { id: "student-1", displayName: "Test Elev", email: "elev@example.test" },
  };
  let relationships = [pendingRelationship];
  await invitationPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "student-1", displayName: "Test Elev", email: "elev@example.test", role: "STUDENT" },
        memberships: [], teacherOf: [], studentOf: [],
      });
    }
    if (path === "/relationships" && method === "GET") {
      if (declineCalls > 0) return fulfillJson(route, 500, { error: "refresh failed" });
      return fulfillJson(route, 200, relationships);
    }
    if (path === "/relationships/invitation-1/decline" && method === "POST") {
      declineCalls += 1;
      relationships = [{ ...pendingRelationship, status: "DECLINED", endsAt: new Date().toISOString() }];
      return fulfillJson(route, 200, relationships[0]);
    }
    if (["/assignments", "/practice-sessions", "/access-grants", "/notes", "/feedback", "/audio-assets", "/student/analysis-jobs", "/lessons"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    if (/^\/students\/[^/]+\/progression$/.test(path)) return fulfillJson(route, 404, { error: "No progression" });
    return fulfillJson(route, 404, { error: `Unmocked invitation API request: ${method} ${path}` });
  });
  await invitationPage.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await invitationPage.getByRole("heading", { name: "Invitation til undervisning" }).waitFor();
  await invitationPage.getByRole("button", { name: "Afvis invitation", exact: true }).click();
  await invitationPage.getByRole("button", { name: "Annullér", exact: true }).click();
  assert.equal(declineCalls, 0);
  await invitationPage.getByRole("button", { name: "Afvis invitation", exact: true }).click();
  await invitationPage.getByRole("button", { name: "Ja, afvis invitation", exact: true }).click();
  await invitationPage.getByText("Invitationen er afvist, men listen kunne ikke opdateres. Genindlæs siden.", { exact: true }).waitFor();
  assert.equal(declineCalls, 1);
  assert.equal(await invitationPage.getByRole("heading", { name: "Invitation til undervisning" }).count(), 0);
  assert.equal(await invitationPage.getByRole("heading", { name: "Din lærer", exact: true }).count(), 0);
  assert.equal(await invitationPage.getByText(/Kunne ikke afvise invitationen/).count(), 0);
  console.log("PASS student keeps a saved invitation decline when relationship refresh fails");
  await invitationPage.close();

  const previousTeachersPage = await browser.newPage();
  previousTeachersPage.on("pageerror", (error) => pageErrors.push(`[previousTeachersPage] ${error.message}`));
  const previousTeacherRelationships = [
    {
      id: "relationship-active",
      status: "ACTIVE",
      startsAt: "2026-09-01T00:00:00.000Z",
      endsAt: null,
      teacher: { id: "teacher-current", displayName: "Nuværende Lærer", email: "current@example.test" },
      student: { id: "student-1", displayName: "Test Elev", email: "elev@example.test" },
    },
    {
      id: "relationship-ended",
      status: "ENDED",
      startsAt: "2026-01-01T00:00:00.000Z",
      endsAt: "2026-06-01T00:00:00.000Z",
      teacher: { id: "teacher-old", displayName: "Tidligere Lærer", email: "old@example.test" },
      student: { id: "student-1", displayName: "Test Elev", email: "elev@example.test" },
    },
    {
      id: "relationship-declined",
      status: "DECLINED",
      startsAt: null,
      endsAt: "2026-07-01T00:00:00.000Z",
      teacher: { id: "teacher-declined", displayName: "Afvist Lærer", email: "declined@example.test" },
      student: { id: "student-1", displayName: "Test Elev", email: "elev@example.test" },
    },
  ];
  const previousTeacherAssignments = [
    {
      id: "assignment-active",
      title: "Nuværende lektie",
      instructions: null,
      relationship: { id: "relationship-active" },
      pieceVersion: null,
      levelGoal: null,
      passages: [],
      steps: [],
    },
    {
      id: "assignment-old-1",
      title: "Tidligere vals",
      instructions: null,
      relationship: { id: "relationship-ended" },
      pieceVersion: null,
      levelGoal: null,
      passages: [],
      steps: [],
    },
    {
      id: "assignment-old-2",
      title: "Tidligere etude",
      instructions: null,
      relationship: { id: "relationship-ended" },
      pieceVersion: null,
      levelGoal: null,
      passages: [],
      steps: [],
    },
    {
      id: "assignment-declined",
      title: "Afvist lektie",
      instructions: null,
      relationship: { id: "relationship-declined" },
      pieceVersion: null,
      levelGoal: null,
      passages: [],
      steps: [],
    },
  ];
  await previousTeachersPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "student-1", displayName: "Test Elev", email: "elev@example.test", role: "STUDENT" },
        memberships: [], teacherOf: [], studentOf: [],
      });
    }
    if (path === "/relationships" && method === "GET") return fulfillJson(route, 200, previousTeacherRelationships);
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, previousTeacherAssignments);
    if (["/practice-sessions", "/access-grants", "/notes", "/feedback", "/audio-assets", "/student/analysis-jobs", "/lessons"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    if (/^\/students\/[^/]+\/progression$/.test(path)) return fulfillJson(route, 404, { error: "No progression" });
    return fulfillJson(route, 404, { error: `Unmocked previous teacher API request: ${method} ${path}` });
  });
  await previousTeachersPage.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  const previousTeachersPanel = previousTeachersPage.locator("#tidligere-laerere");
  assert.equal(await previousTeachersPanel.count(), 0);
  await previousTeachersPage.getByRole("button", { name: /^Mere:/ }).click();
  await previousTeachersPanel.getByRole("heading", { name: "Tidligere lærere" }).waitFor();
  await previousTeachersPanel.getByText("Tidligere Lærer", { exact: true }).waitFor();
  await previousTeachersPanel.getByText("Tidligere vals", { exact: true }).waitFor();
  await previousTeachersPanel.getByText("Tidligere etude", { exact: true }).waitFor();
  assert.match(await previousTeachersPanel.innerText(), /2026/);
  assert.equal(await previousTeachersPanel.getByText("Nuværende Lærer", { exact: true }).count(), 0);
  assert.equal(await previousTeachersPanel.getByText("Afvist Lærer", { exact: true }).count(), 0);
  assert.equal(await previousTeachersPanel.getByText("Nuværende lektie", { exact: true }).count(), 0);
  assert.equal(await previousTeachersPanel.getByText("Afvist lektie", { exact: true }).count(), 0);
  await assertResponsiveAndKeyboard(previousTeachersPage, "Student previous teachers", pageErrors);
  console.log("PASS student sees previous teachers with only their own assignments");
  await previousTeachersPage.close();

  const lessonDetailPage = await browser.newPage();
  lessonDetailPage.on("pageerror", (error) => pageErrors.push(`[lessonDetailPage] ${error.message}`));
  const detailedAssignment = {
    id: "assignment-detail",
    title: "Detaljeret vals",
    instructions: "Øv fraseringen roligt.",
    relationship: { id: "relationship-active" },
    pieceVersion: { id: "version-1", version: 1, piece: { id: "piece-1", title: "Vals i C", composer: "Testkomponist" } },
    levelGoal: { id: "goal-1", code: "GOAL", title: "Spil jævnt", area: { id: "area-1", code: "TECHNIQUE", title: "Teknik" } },
    passages: [{ id: "passage-1", anchor: null, instruction: "Første passage" }],
    steps: [
      { id: "step-1", position: 1, title: "Lyt til frasen", instruction: "Hold tempoet.", anchor: null },
      { id: "step-2", position: 2, title: "Øv begge hænder", instruction: null, anchor: null },
    ],
  };
  const detailedAudioBase = {
    status: "UPLOADED",
    pieceVersionId: "version-1",
    anchor: null,
    format: "audio/mpeg",
    rightsStatus: "OWN_WORK",
    retentionUntil: null,
    createdAt: "2026-12-17T09:00:00.000Z",
    assignment: { id: "assignment-detail", title: "Detaljeret vals" },
    pieceVersion: { id: "version-1", version: 1, piece: { id: "piece-1", title: "Vals i C" } },
  };
  const detailedAudioAssets = [
    {
      ...detailedAudioBase,
      id: "reference-1",
      kind: "REFERENCE",
      uploaderId: "teacher-1",
      assignmentId: "assignment-detail",
      sharingScope: "ASSIGNMENT",
      checksum: "reference-checksum",
      durationSec: 65,
      provenance: "Egen reference",
    },
    {
      ...detailedAudioBase,
      id: "reference-private",
      kind: "REFERENCE",
      uploaderId: "student-1",
      assignmentId: "assignment-detail",
      sharingScope: "PRIVATE",
      checksum: "private-checksum",
      durationSec: 12,
      provenance: null,
    },
  ];
  await lessonDetailPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "student-1", displayName: "Test Elev", email: "elev@example.test", role: "STUDENT" },
        memberships: [], teacherOf: [],
        studentOf: [{ relationshipId: "relationship-active", teacher: { id: "teacher-1", displayName: "Test Lærer" } }],
      });
    }
    if (path === "/relationships" && method === "GET") {
      return fulfillJson(route, 200, [{
        id: "relationship-active",
        status: "ACTIVE",
        startsAt: null,
        endsAt: null,
        teacher: { id: "teacher-1", displayName: "Test Lærer", email: "teacher@example.test" },
        student: { id: "student-1", displayName: "Test Elev", email: "elev@example.test" },
      }]);
    }
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, [detailedAssignment]);
    if (path === "/audio-assets" && method === "GET") return fulfillJson(route, 200, detailedAudioAssets);
    if (["/practice-sessions", "/access-grants", "/notes", "/feedback", "/student/analysis-jobs", "/lessons"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    if (/^\/students\/[^/]+\/progression$/.test(path)) return fulfillJson(route, 404, { error: "No progression" });
    return fulfillJson(route, 404, { error: `Unmocked lesson detail API request: ${method} ${path}` });
  });
  await lessonDetailPage.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  const assignmentPanel = lessonDetailPage.locator("#mine-lektier");
  await assignmentPanel.getByText("Detaljeret vals", { exact: true }).waitFor();
  await assignmentPanel.getByText("Øv fraseringen roligt.", { exact: true }).waitFor();
  await assignmentPanel.getByText("Vals i C", { exact: true }).waitFor();
  await assignmentPanel.getByText("Mål · Spil jævnt", { exact: true }).waitFor();
  await assignmentPanel.getByRole("button", { name: /Hør eksempeloptagelse/ }).waitFor();
  assert.equal(await assignmentPanel.getByRole("button", { name: /Hør eksempeloptagelse/ }).count(), 1);
  await assignmentPanel.getByText("1. Lyt til frasen", { exact: true }).waitFor();
  await assignmentPanel.getByText("2. Øv begge hænder", { exact: true }).waitFor();
  const coachPanel = lessonDetailPage.locator("#ovecoach");
  await coachPanel.getByText("Mål: Spil jævnt", { exact: true }).waitFor();
  await coachPanel.getByRole("button", { name: /Åbn noder og tastatur/ }).waitFor();
  console.log("PASS student sees assignment goal, instructions, score version, reference audio and practice steps");
  await lessonDetailPage.close();

  const calendarDetailPage = await browser.newPage();
  calendarDetailPage.on("pageerror", (error) => pageErrors.push(`[calendarDetailPage] ${error.message}`));
  let calendarDetailLessons = [
    {
      id: "lesson-detail-1",
      startsAt: "2030-06-12T09:00:00.000Z",
      endsAt: "2030-06-12T10:00:00.000Z",
      timeZone: "Europe/Copenhagen",
      status: "SCHEDULED",
      title: "Klaverlektion",
      relationship: { teacher: { displayName: "Anna Lærer" } },
      assignments: [{
        id: "assignment-linked",
        title: "Skalaøvelse",
        instructions: "Øv langsomt med metronom.",
        dueAt: "2030-06-12T08:00:00.000Z",
      }],
    },
    {
      id: "lesson-detail-2",
      startsAt: "2030-06-13T09:00:00.000Z",
      endsAt: "2030-06-13T10:00:00.000Z",
      timeZone: "Europe/Copenhagen",
      status: "SCHEDULED",
      title: "Rytmeundervisning",
      relationship: { teacher: { displayName: "Anna Lærer" } },
      assignments: [],
    },
  ];
  let calendarDetailRelationships = [{
    id: "relationship-calendar",
    status: "ACTIVE",
    startsAt: null,
    endsAt: null,
    teacher: { id: "teacher-anna", displayName: "Anna Lærer", email: "anna@example.test" },
    student: { id: "student-1", displayName: "Test Elev", email: "elev@example.test" },
  }];
  let calendarDetailShouldFail = false;
  await calendarDetailPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "student-1", displayName: "Test Elev", email: "elev@example.test", role: "STUDENT" },
        memberships: [], teacherOf: [],
        studentOf: calendarDetailRelationships.map((relationship) => ({
          relationshipId: relationship.id,
          teacher: { id: relationship.teacher.id, displayName: relationship.teacher.displayName },
        })),
      });
    }
    if (path === "/relationships" && method === "GET") return fulfillJson(route, 200, calendarDetailRelationships);
    if (path === "/lessons" && method === "GET") {
      if (calendarDetailShouldFail) return fulfillJson(route, 500, { error: "lessons unavailable" });
      return fulfillJson(route, 200, calendarDetailLessons);
    }
    if (["/assignments", "/practice-sessions", "/access-grants", "/notes", "/feedback", "/audio-assets", "/student/analysis-jobs"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    if (/^\/students\/[^/]+\/progression$/.test(path)) return fulfillJson(route, 404, { error: "No progression" });
    return fulfillJson(route, 404, { error: `Unmocked calendar detail API request: ${method} ${path}` });
  });
  await calendarDetailPage.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await openStudentExtras(calendarDetailPage);
  const studentCalendarDetailPanel = calendarDetailPage.locator("#undervisning");
  await studentCalendarDetailPanel.getByRole("heading", { name: "Kommende undervisning" }).waitFor();
  await studentCalendarDetailPanel.getByText("Klaverlektion · Anna Lærer", { exact: true }).waitFor();
  await studentCalendarDetailPanel.getByText("Skalaøvelse", { exact: true }).waitFor();
  await studentCalendarDetailPanel.getByText("Øv langsomt med metronom.", { exact: true }).waitFor();
  await studentCalendarDetailPanel.getByText("Rytmeundervisning · Anna Lærer", { exact: true }).waitFor();
  await studentCalendarDetailPanel.getByText("Der er endnu ikke knyttet lektier til denne undervisningstid.", { exact: true }).waitFor();
  const initialCalendarText = await studentCalendarDetailPanel.innerText();
  assert.match(initialCalendarText, /12\. juni 2030/);
  assert.match(initialCalendarText, /11\.00/);
  assert.match(initialCalendarText, /12\.00/);
  assert.match(await studentCalendarDetailPanel.getByText(/Frist:/).innerText(), /2030/);
  console.log("PASS student sees complete calendar details and empty homework state");

  calendarDetailLessons = [{
    ...calendarDetailLessons[0],
    id: "lesson-detail-new",
    title: "Ny lektion",
    relationship: { teacher: { displayName: "Bent Lærer" } },
    assignments: [],
  }];
  calendarDetailRelationships = [{
    ...calendarDetailRelationships[0],
    teacher: { id: "teacher-bent", displayName: "Bent Lærer", email: "bent@example.test" },
  }];
  await calendarDetailPage.reload({ waitUntil: "networkidle" });
  await openStudentExtras(calendarDetailPage);
  await studentCalendarDetailPanel.getByText("Ny lektion · Bent Lærer", { exact: true }).waitFor();
  assert.equal(await studentCalendarDetailPanel.getByText(/Anna Lærer/).count(), 0);
  console.log("PASS student calendar shows a teacher change");

  calendarDetailShouldFail = true;
  await calendarDetailPage.reload({ waitUntil: "networkidle" });
  await openStudentExtras(calendarDetailPage);
  await studentCalendarDetailPanel.getByText("Undervisningstiderne kunne ikke hentes. Prøv at genindlæse siden.", { exact: true }).waitFor();
  assert.equal(await studentCalendarDetailPanel.getByText(/Du har ingen kommende undervisningstider/).count(), 0);
  assert.equal(await studentCalendarDetailPanel.getByText(/Ny lektion/).count(), 0);
  console.log("PASS student calendar shows an honest load error");

  calendarDetailShouldFail = false;
  calendarDetailLessons = [];
  await calendarDetailPage.reload({ waitUntil: "networkidle" });
  await openStudentExtras(calendarDetailPage);
  await studentCalendarDetailPanel.getByText("Du har ingen kommende undervisningstider endnu. Når din lærer planlægger en tid, vises den her.", { exact: true }).waitFor();
  console.log("PASS student calendar shows an empty state");
  await calendarDetailPage.close();

  const weekPlanPage = await browser.newPage();
  weekPlanPage.on("pageerror", (error) => pageErrors.push(`[weekPlanPage] ${error.message}`));
  await weekPlanPage.addInitScript(() => {
    const fixedNow = new Date("2026-12-28T10:00:00.000Z").getTime();
    const RealDate = Date;
    class MockDate extends RealDate {
      constructor(...args) {
        if (args.length === 0) super(fixedNow);
        else super(...args);
      }
      static now() { return fixedNow; }
    }
    window.Date = MockDate;
  });
  const weekLessons = [
    {
      id: "lesson-today", startsAt: "2026-12-28T15:00:00.000Z", endsAt: "2026-12-28T16:00:00.000Z",
      timeZone: "UTC", status: "SCHEDULED", title: "I dag-lektion",
      relationship: { teacher: { displayName: "Test Lærer" } },
      assignments: [{ id: "hw-today", title: "Dagens lektie", instructions: "Øv skalaen.", dueAt: "2026-12-28T20:00:00.000Z" }],
    },
    {
      id: "lesson-week", startsAt: "2026-12-30T10:00:00.000Z", endsAt: "2026-12-30T11:00:00.000Z",
      timeZone: "UTC", status: "SCHEDULED", title: "Uge-lektion",
      relationship: { teacher: { displayName: "Test Lærer" } }, assignments: [],
    },
    {
      id: "lesson-later", startsAt: "2027-01-20T10:00:00.000Z", endsAt: "2027-01-20T11:00:00.000Z",
      timeZone: "UTC", status: "SCHEDULED", title: "Sen-lektion",
      relationship: { teacher: { displayName: "Test Lærer" } }, assignments: [],
    },
    {
      id: "lesson-past", startsAt: "2026-12-27T10:00:00.000Z", endsAt: "2026-12-27T11:00:00.000Z",
      timeZone: "UTC", status: "SCHEDULED", title: "Fortids-lektion",
      relationship: { teacher: { displayName: "Test Lærer" } }, assignments: [],
    },
    {
      id: "lesson-cancelled", startsAt: "2026-12-29T10:00:00.000Z", endsAt: "2026-12-29T11:00:00.000Z",
      timeZone: "UTC", status: "CANCELLED", title: "Aflyst-lektion",
      relationship: { teacher: { displayName: "Test Lærer" } }, assignments: [],
    },
  ];
  await weekPlanPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "student-1", displayName: "Test Elev", email: "elev@example.test", role: "STUDENT" },
        memberships: [], teacherOf: [],
        studentOf: [{ relationshipId: "rel-1", teacher: { id: "teacher-1", displayName: "Test Lærer" } }],
      });
    }
    if (path === "/relationships" && method === "GET") {
      return fulfillJson(route, 200, [{
        id: "rel-1", status: "ACTIVE", startsAt: null, endsAt: null,
        teacher: { id: "teacher-1", displayName: "Test Lærer", email: "teacher@example.test" },
        student: { id: "student-1", displayName: "Test Elev", email: "elev@example.test" },
      }]);
    }
    if (path === "/lessons" && method === "GET") return fulfillJson(route, 200, weekLessons);
    if (["/assignments", "/practice-sessions", "/access-grants", "/notes", "/feedback", "/audio-assets", "/student/analysis-jobs"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    if (/^\/students\/[^/]+\/progression$/.test(path)) return fulfillJson(route, 404, { error: "No progression" });
    return fulfillJson(route, 404, { error: `Unmocked week plan request: ${method} ${path}` });
  });
  await weekPlanPage.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await openStudentExtras(weekPlanPage);
  const weekPlanPanel = weekPlanPage.locator("#undervisning");
  await weekPlanPanel.getByRole("heading", { name: "Kommende undervisning" }).waitFor();
  const todayGroup = weekPlanPanel.locator(".lesson-period-group").filter({ hasText: "I dag-lektion" });
  const weekGroup = weekPlanPanel.locator(".lesson-period-group").filter({ hasText: "Uge-lektion" });
  const laterGroup = weekPlanPanel.locator(".lesson-period-group").filter({ hasText: "Sen-lektion" });
  await todayGroup.getByRole("heading", { name: "I dag", exact: true }).waitFor();
  await todayGroup.getByText("I dag-lektion · Test Lærer", { exact: true }).waitFor();
  await todayGroup.getByText("Dagens lektie", { exact: true }).waitFor();
  await todayGroup.getByText("Lektier til denne gang", { exact: true }).waitFor();
  await todayGroup.getByText(/Frist:/).waitFor();
  await weekGroup.getByRole("heading", { name: "Denne uge", exact: true }).waitFor();
  await weekGroup.getByText("Uge-lektion · Test Lærer", { exact: true }).waitFor();
  await laterGroup.getByRole("heading", { name: "Senere", exact: true }).waitFor();
  await laterGroup.getByText("Sen-lektion · Test Lærer", { exact: true }).waitFor();
  assert.equal(await weekPlanPanel.getByText("Fortids-lektion · Test Lærer", { exact: true }).count(), 0);
  assert.equal(await weekPlanPanel.getByText("Aflyst-lektion · Test Lærer", { exact: true }).count(), 0);
  console.log("PASS student sees today, this week and later lesson groups with homework");
  await weekPlanPage.close();

  const scoreLayersPage = await browser.newPage();
  scoreLayersPage.on("pageerror", (error) => pageErrors.push(`[score-layers] ${error.stack ?? error.message}`));
  let scoreLayersShouldFail = false;
  let scoreLayersShouldConflict = false;
  const scoreRevisionPayloads = [];
  let scoreProposalPayload = null;
  const scoreAssignment = {
    id: "assignment-score",
    title: "Nodevia-forløb",
    instructions: null,
    relationship: { id: "relationship-score" },
    pieceVersion: { id: "piece-version-1", piece: { title: "Teststykke" } },
    levelGoal: null,
    passages: [],
    steps: [],
  };
  const scoreStructure = {
    pieceVersionId: "piece-version-1",
    version: 1,
    measures: [{ id: "measure-1-1", partId: "part-1", index: 0, sourceNumber: "1", staffIds: ["staff-1"], voiceIds: ["voice-1"] }],
    events: [{
      id: "event-1", partId: "part-1", measureId: "measure-1-1", staffId: "staff-1", voiceId: "voice-1",
      onset: { numerator: 0, denominator: 1 }, duration: { numerator: 1, denominator: 4 },
      pitch: { step: "C", alter: 0, octave: 4 },
      isRest: false, isGrace: false, isChordTone: false, tieStart: false, tieStop: false,
    }],
  };
  const scoreStudentEntry = {
    id: "student-entry-1", type: "correction", operation: "set_pitch",
    target: { type: "event", pieceVersionId: "piece-version-1", partId: "part-1", measureId: "measure-1-1", staffId: "staff-1", voiceId: "voice-1", eventId: "event-1" },
    pitch: { step: "D", alter: 0, octave: 4 },
  };
  const makeScoreRevision = (id, revision, entries, createdById, displayName, createdAt, parentRevisionId) => ({
    id, revision,
    content: { schema: "pil.score-layer-content", version: 1, entries },
    createdById, createdBy: { displayName }, createdAt, parentRevisionId,
  });
  const scoreLayersData = {
    assignmentId: "assignment-score",
    basePieceVersionId: "piece-version-1",
    layers: [
      {
        id: "layer-teacher", kind: "TEACHER", basePieceVersionId: "piece-version-1", currentRevision: 1,
        revisions: [makeScoreRevision("teacher-revision-1", 1, [], "teacher-user", "Test Lærer", "2026-12-20T10:00:00.000Z", null)],
        proposals: [],
      },
      {
        id: "layer-student", kind: "STUDENT", basePieceVersionId: "piece-version-1", currentRevision: 1,
        revisions: [makeScoreRevision("student-revision-1", 1, [scoreStudentEntry], "student-user", "Alma Elev", "2026-12-21T10:00:00.000Z", null)],
        proposals: [],
      },
    ],
  };
  await scoreLayersPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "teacher-user", displayName: "Test Lærer", email: "teacher@example.test", role: "TEACHER" },
        memberships: [], teacherOf: [], studentOf: [],
      });
    }
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, [scoreAssignment]);
    if (path === "/assignments/assignment-score/score-layers" && method === "GET") {
      if (scoreLayersShouldFail) return fulfillJson(route, 500, { error: "Simuleret scorelagfejl" });
      return fulfillJson(route, 200, scoreLayersData);
    }
    if (path === "/piece-versions/piece-version-1/structure" && method === "GET") return fulfillJson(route, 200, scoreStructure);
    if (path === "/assignments/assignment-score/score-layers/teacher/revisions" && method === "POST") {
      const payload = request.postDataJSON();
      scoreRevisionPayloads.push(payload);
      const teacherLayer = scoreLayersData.layers.find((layer) => layer.kind === "TEACHER");
      if (scoreLayersShouldConflict || payload.expectedRevision !== teacherLayer.currentRevision) {
        return fulfillJson(route, 409, { error: "Revisionen er forældet" });
      }
      const revision = makeScoreRevision(
        `teacher-revision-${teacherLayer.currentRevision + 1}`, teacherLayer.currentRevision + 1,
        payload.content.entries, "teacher-user", "Test Lærer", "2026-12-28T03:00:00.000Z",
        teacherLayer.revisions[teacherLayer.revisions.length - 1].id,
      );
      teacherLayer.revisions.push(revision);
      teacherLayer.currentRevision = revision.revision;
      return fulfillJson(route, 201, revision);
    }
    if (path === "/assignments/assignment-score/score-layers/student/proposals" && method === "POST") {
      scoreProposalPayload = request.postDataJSON();
      const studentLayer = scoreLayersData.layers.find((layer) => layer.kind === "STUDENT");
      const proposal = {
        id: "proposal-1", status: "PENDING",
        targetRevisionId: studentLayer.revisions[studentLayer.revisions.length - 1].id,
        changes: scoreProposalPayload.proposal,
        reason: scoreProposalPayload.reason ?? null,
        createdById: "teacher-user", createdBy: { displayName: "Test Lærer" },
        createdAt: "2026-12-28T03:01:00.000Z", decidedBy: null, decidedAt: null, acceptedRevisionId: null,
      };
      studentLayer.proposals.push(proposal);
      return fulfillJson(route, 201, proposal);
    }
    return fulfillJson(route, 404, { error: `Unmocked score layers request: ${method} ${path}` });
  });
  await scoreLayersPage.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  await scoreLayersPage.getByRole("button", { name: "Vis noder" }).click();
  await scoreLayersPage.getByRole("heading", { name: "Nodevia-lag · Teststykke" }).waitFor();
  await scoreLayersPage.getByText("Lærerlaget (revision 1)", { exact: true }).waitFor();
  await scoreLayersPage.getByText("Ingen lærernoter på dette forløb.", { exact: true }).waitFor();
  await scoreLayersPage.getByText("Elevlaget – gældende revision 1", { exact: true }).waitFor();
  await scoreLayersPage.getByText("Rettelse (takt 1): tone → D4", { exact: true }).waitFor();
  console.log("PASS teacher sees score layers with teacher and student entries");

  const scoreComposer = scoreLayersPage.locator("details").filter({ hasText: "Tilføj rettelse eller note i lærerlaget" });
  const openScoreComposer = async () => {
    if (!(await scoreComposer.evaluate((element) => element.open))) {
      await scoreComposer.locator("summary").click();
    }
    await scoreComposer.getByLabel("Takt", { exact: true }).waitFor();
  };
  await openScoreComposer();
  await scoreComposer.getByLabel("Rettelse af tonehøjde").selectOption("event-1");
  await scoreComposer.getByLabel("Trin", { exact: true }).selectOption("E");
  await scoreComposer.getByRole("button", { name: "Gem rettelse" }).click();
  await scoreLayersPage.getByText("Din rettelse er gemt i lærerlaget – elevens nodegrundlag er uændret.", { exact: true }).waitFor();
  assert.equal(scoreRevisionPayloads.length, 1);
  assert.equal(scoreRevisionPayloads[0].expectedRevision, 1);
  assert.equal(scoreRevisionPayloads[0].content.entries.length, 1);
  assert.equal(scoreRevisionPayloads[0].content.entries[0].pitch.step, "E");
  await scoreLayersPage.getByText("Lærerlaget (revision 2)", { exact: true }).waitFor();
  await scoreLayersPage.getByText("Rettelse (takt 1): tone → E4", { exact: true }).waitFor();
  console.log("PASS teacher saves a pitch correction in the teacher layer");

  await openScoreComposer();
  await scoreComposer.getByLabel("Takt", { exact: true }).selectOption("measure-1-1");
  await scoreComposer.getByLabel("Notetekst", { exact: true }).fill("Spil roligt her");
  await scoreComposer.getByRole("button", { name: "Gem note" }).click();
  await scoreLayersPage.getByText("Din note er gemt i lærerlaget.", { exact: true }).waitFor();
  assert.equal(scoreRevisionPayloads.length, 2);
  assert.equal(scoreRevisionPayloads[1].expectedRevision, 2);
  assert.equal(scoreRevisionPayloads[1].content.entries.length, 2);
  await scoreLayersPage.getByText("Lærerlaget (revision 3)", { exact: true }).waitFor();
  await scoreLayersPage.getByText("Note (takt 1): Spil roligt her", { exact: true }).waitFor();
  console.log("PASS teacher saves an annotation in the teacher layer");

  const teacherHistory = scoreLayersPage.locator("details").filter({ hasText: "Historik: lærerlaget (3 revisioner)" });
  await teacherHistory.locator("summary").click();
  assert.equal(await teacherHistory.locator("li.student-history-item").count(), 3);
  await teacherHistory.getByText("Tom startrevision", { exact: true }).waitFor();
  console.log("PASS teacher sees the teacher layer revision history");

  await scoreLayersPage.getByRole("button", { name: "Foreslå rettelse" }).click();
  await scoreLayersPage.getByLabel("Begrundelse", { exact: true }).fill("Prøv det roligt");
  await scoreLayersPage.getByRole("button", { name: "Send", exact: true }).click();
  await scoreLayersPage.getByText("Dit forslag er sendt – eleven beslutter selv, om det skal gælde.", { exact: true }).waitFor();
  assert.equal(scoreProposalPayload.expectedRevision, 1);
  assert.equal(scoreProposalPayload.proposal.targetEntryId, "student-entry-1");
  assert.equal(scoreProposalPayload.reason, "Prøv det roligt");
  console.log("PASS teacher submits a correction proposal for the student to decide");

  scoreLayersShouldConflict = true;
  await openScoreComposer();
  await scoreComposer.getByLabel("Notetekst", { exact: true }).fill("Konfliktnote");
  await scoreComposer.getByRole("button", { name: "Gem note" }).click();
  await scoreLayersPage.getByText(/Nodevia-laget er ændret et andet sted/).waitFor();
  await scoreLayersPage.getByRole("button", { name: "Genindlæs" }).click();
  await scoreLayersPage.getByText("Lærerlaget (revision 3)", { exact: true }).waitFor();
  scoreLayersShouldConflict = false;
  console.log("PASS teacher sees a conflict notice and can reload the current revision");

  scoreLayersShouldFail = true;
  await scoreLayersPage.reload({ waitUntil: "networkidle" });
  await scoreLayersPage.getByRole("button", { name: "Vis noder" }).click();
  await scoreLayersPage.getByText(/Nodevia-lagene kunne ikke hentes/).waitFor();
  await scoreLayersPage.locator(".score-layers-panel").getByRole("button", { name: "Prøv igen" }).waitFor();
  console.log("PASS teacher sees an honest score layers load error");
  await scoreLayersPage.close();

  const scoreStudentPage = await browser.newPage();
  scoreStudentPage.on("pageerror", (error) => pageErrors.push(`[scoreStudentPage] ${error.message}`));
  let scoreStudentShouldFail = false;
  let scoreDecisionShouldConflict = false;
  const scoreDecisionPayloads = [];
  let scoreStudentRevisionPayload = null;
  const scoreStudentAssignment = {
    id: "assignment-score-student",
    title: "Nodevia-elevforløb",
    instructions: null,
    relationship: { id: "relationship-active" },
    pieceVersion: { id: "piece-version-1", version: 1, piece: { id: "piece-1", title: "Teststykke" } },
    levelGoal: null,
    passages: [],
    steps: [],
  };
  const scoreStudentOwnEntry = {
    id: "student-entry-1", type: "correction", operation: "set_pitch",
    target: { type: "event", pieceVersionId: "piece-version-1", partId: "part-1", measureId: "measure-1-1", staffId: "staff-1", voiceId: "voice-1", eventId: "event-1" },
    pitch: { step: "D", alter: 0, octave: 4 },
  };
  const makeScoreProposal = (id, step, reason) => ({
    id, status: "PENDING", targetRevisionId: "student-revision-1",
    changes: {
      schema: "pil.score-layer-proposal", version: 1, targetEntryId: "student-entry-1",
      changes: [{
        id: `change-${id}`, type: "correction", operation: "set_pitch",
        target: { type: "event", pieceVersionId: "piece-version-1", partId: "part-1", measureId: "measure-1-1", staffId: "staff-1", voiceId: "voice-1", eventId: "event-1" },
        pitch: { step, alter: 0, octave: 4 },
      }],
    },
    reason,
    createdById: "teacher-user", createdBy: { displayName: "Test Lærer" },
    createdAt: "2026-12-27T10:00:00.000Z", decidedBy: null, decidedAt: null, acceptedRevisionId: null,
  });
  const scoreStudentLayersData = {
    assignmentId: "assignment-score-student",
    basePieceVersionId: "piece-version-1",
    layers: [
      {
        id: "layer-teacher", kind: "TEACHER", basePieceVersionId: "piece-version-1", currentRevision: 1,
        revisions: [makeScoreRevision("teacher-revision-1", 1, [{
          id: "teacher-note-1", type: "annotation",
          anchor: { type: "measure", pieceVersionId: "piece-version-1", partId: "part-1", measureId: "measure-1-1" },
          kind: "instruction", text: "Spil roligt her",
        }], "teacher-user", "Test Lærer", "2026-12-20T10:00:00.000Z", null)],
        proposals: [],
      },
      {
        id: "layer-student", kind: "STUDENT", basePieceVersionId: "piece-version-1", currentRevision: 1,
        revisions: [makeScoreRevision("student-revision-1", 1, [scoreStudentOwnEntry], "student-user", "Alma Elev", "2026-12-21T10:00:00.000Z", null)],
        proposals: [makeScoreProposal("proposal-1", "E", "Spil højere her"), makeScoreProposal("proposal-2", "F", "Prøv F i stedet"), makeScoreProposal("proposal-3", "G", "Konfliktforslag")],
      },
    ],
  };
  await scoreStudentPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "student-user", displayName: "Alma Elev", email: "alma@example.test", role: "STUDENT" },
        memberships: [], teacherOf: [],
        studentOf: [{ relationshipId: "relationship-active", teacher: { id: "teacher-user", displayName: "Test Lærer" } }],
      });
    }
    if (path === "/relationships" && method === "GET") {
      return fulfillJson(route, 200, [{
        id: "relationship-active", status: "ACTIVE", startsAt: null, endsAt: null,
        teacher: { id: "teacher-user", displayName: "Test Lærer", email: "teacher@example.test" },
        student: { id: "student-user", displayName: "Alma Elev", email: "alma@example.test" },
      }]);
    }
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, [scoreStudentAssignment]);
    if (path === "/assignments/assignment-score-student/score-layers" && method === "GET") {
      if (scoreStudentShouldFail) return fulfillJson(route, 500, { error: "Simuleret scorelagfejl" });
      return fulfillJson(route, 200, scoreStudentLayersData);
    }
    if (path === "/piece-versions/piece-version-1/structure" && method === "GET") return fulfillJson(route, 200, scoreStructure);
    const decisionMatch = path.match(/^\/assignments\/assignment-score-student\/score-layers\/student\/proposals\/(proposal-\d+)\/decision$/);
    if (decisionMatch && method === "POST") {
      const payload = request.postDataJSON();
      scoreDecisionPayloads.push({ proposalId: decisionMatch[1], decision: payload.decision });
      const studentLayer = scoreStudentLayersData.layers.find((layer) => layer.kind === "STUDENT");
      const proposal = studentLayer.proposals.find((item) => item.id === decisionMatch[1]);
      if (scoreDecisionShouldConflict) {
        proposal.status = "EXPIRED";
        proposal.decidedAt = "2026-12-28T04:00:00.000Z";
        return fulfillJson(route, 409, { error: "Forslaget er forældet" });
      }
      proposal.status = payload.decision === "accept" ? "ACCEPTED" : "REJECTED";
      proposal.decidedBy = { displayName: "Alma Elev" };
      proposal.decidedAt = "2026-12-28T04:00:00.000Z";
      let revision = null;
      if (payload.decision === "accept") {
        const change = proposal.changes.changes[0];
        revision = makeScoreRevision(
          `student-revision-${studentLayer.currentRevision + 1}`, studentLayer.currentRevision + 1,
          [...studentLayer.revisions[studentLayer.revisions.length - 1].content.entries, {
            id: `student-entry-${studentLayer.currentRevision + 1}`, type: "correction", operation: "set_pitch",
            target: change.target, pitch: change.pitch,
          }],
          "student-user", "Alma Elev", "2026-12-28T04:00:00.000Z",
          studentLayer.revisions[studentLayer.revisions.length - 1].id,
        );
        studentLayer.revisions.push(revision);
        studentLayer.currentRevision = revision.revision;
        proposal.acceptedRevisionId = revision.id;
      }
      return fulfillJson(route, 200, { proposal, revision });
    }
    if (path === "/assignments/assignment-score-student/score-layers/student/revisions" && method === "POST") {
      scoreStudentRevisionPayload = request.postDataJSON();
      const studentLayer = scoreStudentLayersData.layers.find((layer) => layer.kind === "STUDENT");
      if (scoreStudentRevisionPayload.expectedRevision !== studentLayer.currentRevision) {
        return fulfillJson(route, 409, { error: "Revisionen er forældet" });
      }
      const revision = makeScoreRevision(
        `student-revision-${studentLayer.currentRevision + 1}`, studentLayer.currentRevision + 1,
        scoreStudentRevisionPayload.content.entries, "student-user", "Alma Elev", "2026-12-28T04:01:00.000Z",
        studentLayer.revisions[studentLayer.revisions.length - 1].id,
      );
      studentLayer.revisions.push(revision);
      studentLayer.currentRevision = revision.revision;
      return fulfillJson(route, 201, revision);
    }
    if (["/practice-sessions", "/access-grants", "/notes", "/feedback", "/audio-assets", "/student/analysis-jobs", "/lessons"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    return fulfillJson(route, 404, { error: `Unmocked student score layers request: ${method} ${path}` });
  });
  await scoreStudentPage.goto(`${baseUrl}/student`, { waitUntil: "networkidle" });
  await scoreStudentPage.getByRole("button", { name: "Vis noder" }).click();
  await scoreStudentPage.getByRole("heading", { name: "Nodevia-lag · Teststykke" }).waitFor();
  await scoreStudentPage.getByText("Forslag fra din lærer", { exact: true }).waitFor();
  await scoreStudentPage.getByText("Lærerlaget (revision 1)", { exact: true }).waitFor();
  await scoreStudentPage.getByText("Note (takt 1): Spil roligt her", { exact: true }).waitFor();
  await scoreStudentPage.getByText("Elevlaget – gældende revision 1", { exact: true }).waitFor();
  await scoreStudentPage.locator(".goal-list").filter({ hasText: "Elevlaget – gældende revision 1" })
    .getByText("Rettelse (takt 1): tone → D4", { exact: true }).waitFor();
  await scoreStudentPage.getByText("Begrundelse: Spil højere her", { exact: true }).waitFor();
  console.log("PASS student sees teacher proposals and both score layers");

  const acceptProposalRow = scoreStudentPage.locator(".goal-item").filter({ hasText: "Spil højere her" });
  await acceptProposalRow.getByRole("button", { name: "Godkend" }).click();
  await scoreStudentPage.getByText("Forslaget er godkendt – elevlaget har fået en ny gældende revision.", { exact: true }).waitFor();
  assert.deepEqual(scoreDecisionPayloads[0], { proposalId: "proposal-1", decision: "accept" });
  await scoreStudentPage.getByText("Elevlaget – gældende revision 2", { exact: true }).waitFor();
  await scoreStudentPage.getByText(/· godkendt/).waitFor();
  await scoreStudentPage.getByText("Besluttet af: Alma Elev", { exact: true }).first().waitFor();
  console.log("PASS student accepts a teacher proposal and gets a new current revision");

  const rejectProposalRow = scoreStudentPage.locator(".goal-item").filter({ hasText: "Prøv F i stedet" });
  await rejectProposalRow.getByRole("button", { name: "Afvis" }).click();
  await scoreStudentPage.getByText("Forslaget er afvist – dit nodevia er uændret.", { exact: true }).waitFor();
  assert.deepEqual(scoreDecisionPayloads[1], { proposalId: "proposal-2", decision: "reject" });
  await scoreStudentPage.getByText(/· afvist/).waitFor();
  console.log("PASS student rejects a teacher proposal without changing the score");

  scoreDecisionShouldConflict = true;
  const conflictProposalRow = scoreStudentPage.locator(".goal-item").filter({ hasText: "Konfliktforslag" });
  await conflictProposalRow.getByRole("button", { name: "Godkend" }).click();
  await scoreStudentPage.getByText(/Forslaget er forældet, fordi elevlaget er ændret/).waitFor();
  await scoreStudentPage.getByText(/· udløbet/).waitFor();
  scoreDecisionShouldConflict = false;
  console.log("PASS student sees an expired proposal after a conflict");

  const studentComposer = scoreStudentPage.locator("details").filter({ hasText: "Tilføj rettelse eller note i mit lag" });
  if (!(await studentComposer.evaluate((element) => element.open))) {
    await studentComposer.locator("summary").click();
  }
  await studentComposer.getByLabel("Rettelse af tonehøjde").selectOption("event-1");
  await studentComposer.getByLabel("Trin", { exact: true }).selectOption("A");
  await studentComposer.getByRole("button", { name: "Gem rettelse" }).click();
  await scoreStudentPage.getByText("Din rettelse er gemt som den nye gældende revision.", { exact: true }).waitFor();
  assert.equal(scoreStudentRevisionPayload.expectedRevision, 2);
  assert.equal(scoreStudentRevisionPayload.content.entries.length, 3);
  await scoreStudentPage.getByText("Elevlaget – gældende revision 3", { exact: true }).waitFor();
  console.log("PASS student saves a correction in their own score layer");

  scoreStudentShouldFail = true;
  await scoreStudentPage.reload({ waitUntil: "networkidle" });
  await scoreStudentPage.getByRole("button", { name: "Vis noder" }).click();
  await scoreStudentPage.getByText(/Nodevia-lagene kunne ikke hentes/).waitFor();
  await scoreStudentPage.locator(".score-layers-panel").getByRole("button", { name: "Prøv igen" }).waitFor();
  console.log("PASS student sees an honest score layers load error");
  await scoreStudentPage.close();

  const teacherChangePage = await browser.newPage();
  teacherChangePage.on("pageerror", (error) => pageErrors.push(`[teacherChangePage] ${error.message}`));
  const changeAssignment = {
    id: "assignment-change",
    title: "Ny lektie efter lærerskift",
    instructions: null,
    relationship: { id: "rel-new" },
    pieceVersion: null,
    levelGoal: null,
    passages: [],
    steps: [],
  };
  const changeStudentLink = { relationshipId: "rel-new", student: { id: "student-change", displayName: "Alma Elev" } };
  let changeAccessGrants = [{
    id: "grant-1", status: "PENDING", createdAt: "2026-12-28T05:00:00.000Z", updatedAt: "2026-12-28T05:00:00.000Z",
    student: { id: "student-change", displayName: "Alma Elev", email: "alma@example.test" },
    teacher: { id: "teacher-new", displayName: "Ny Lærer", email: "ny-laerer@example.test" },
  }];
  await teacherChangePage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "teacher-new", displayName: "Ny Lærer", email: "ny-laerer@example.test", role: "TEACHER" },
        memberships: [], teacherOf: [changeStudentLink], studentOf: [],
      });
    }
    if (path === "/relationships" && method === "GET") {
      return fulfillJson(route, 200, [
        {
          id: "rel-old", status: "ENDED", startsAt: "2026-01-01T00:00:00.000Z", endsAt: "2026-06-01T00:00:00.000Z",
          teacher: { id: "teacher-old", displayName: "Tidligere Lærer", email: "tidligere@example.test" },
          student: { id: "student-change", displayName: "Alma Elev", email: "alma@example.test" },
        },
        {
          id: "rel-new", status: "ACTIVE", startsAt: "2026-06-02T00:00:00.000Z", endsAt: null,
          teacher: { id: "teacher-new", displayName: "Ny Lærer", email: "ny-laerer@example.test" },
          student: { id: "student-change", displayName: "Alma Elev", email: "alma@example.test" },
        },
      ]);
    }
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, [changeAssignment]);
    if (path === "/access-grants" && method === "GET") return fulfillJson(route, 200, changeAccessGrants);
    if (path === "/teacher/students/student-change/notes" && method === "GET") {
      return fulfillJson(route, 200, [{
        id: "note-new", relationshipId: "rel-new", content: "Nuværende lærers note",
        createdAt: "2026-12-28T05:00:00.000Z", updatedAt: "2026-12-28T05:00:00.000Z",
      }]);
    }
    return fulfillJson(route, 404, { error: `Unmocked teacher change request: ${method} ${path}` });
  });
  await teacherChangePage.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  await teacherChangePage.getByRole("button", { name: "Vis profil" }).click();
  await teacherChangePage.getByText("Ny lektie efter lærerskift", { exact: true }).first().waitFor();
  const changeNotesPanel = teacherChangePage.locator("section[aria-labelledby='private-teaching-notes-title']");
  await changeNotesPanel.locator("article").getByText("Nuværende lærers note", { exact: true }).waitFor();
  assert.equal(await teacherChangePage.getByText("Tidligere lærers private note", { exact: true }).count(), 0);
  await teacherChangePage.getByText(/tidligere undervisningsforløb i historikken/).waitFor();
  await teacherChangePage.getByText("Adgang til elevens tidligere historik afventer elevens godkendelse. Du kan se data fra den aktive undervisningsrelation.", { exact: true }).waitFor();
  console.log("PASS new teacher sees current profile data and no previous teacher notes");
  console.log("PASS new teacher sees pending history access status");

  changeAccessGrants = [{ ...changeAccessGrants[0], status: "GRANTED" }];
  await teacherChangePage.reload({ waitUntil: "networkidle" });
  await teacherChangePage.getByRole("button", { name: "Vis profil" }).click();
  await teacherChangePage.getByText("Eleven har givet dig adgang til elevens tidligere historik.", { exact: true }).waitFor();
  console.log("PASS teacher sees history access granted by the student");

  changeAccessGrants = [{ ...changeAccessGrants[0], status: "REVOKED" }];
  await teacherChangePage.reload({ waitUntil: "networkidle" });
  await teacherChangePage.getByRole("button", { name: "Vis profil" }).click();
  await teacherChangePage.getByText("Eleven har tilbagekaldt adgangen til elevens tidligere historik.", { exact: true }).waitFor();
  console.log("PASS teacher sees history access revoked by the student");
  await teacherChangePage.close();

  const formerTeacherPage = await browser.newPage();
  formerTeacherPage.on("pageerror", (error) => pageErrors.push(`[formerTeacherPage] ${error.message}`));
  await formerTeacherPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "teacher-old", displayName: "Tidligere Lærer", email: "tidligere@example.test", role: "TEACHER" },
        memberships: [], teacherOf: [], studentOf: [],
      });
    }
    if (path === "/relationships" && method === "GET") {
      return fulfillJson(route, 200, [{
        id: "rel-old", status: "ENDED", startsAt: "2026-01-01T00:00:00.000Z", endsAt: "2026-06-01T00:00:00.000Z",
        teacher: { id: "teacher-old", displayName: "Tidligere Lærer", email: "tidligere@example.test" },
        student: { id: "student-change", displayName: "Alma Elev", email: "alma@example.test" },
      }]);
    }
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, []);
    return fulfillJson(route, 404, { error: `Unmocked former teacher request: ${method} ${path}` });
  });
  await formerTeacherPage.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  await formerTeacherPage.getByText("Ingen aktive elever på din konto endnu – invitér din første elev nedenfor.", { exact: true }).waitFor();
  assert.equal(await formerTeacherPage.getByRole("button", { name: "Vis profil" }).count(), 0);
  console.log("PASS former teacher without an active relationship cannot open the student profile");
  await formerTeacherPage.close();

  const lessonEditPage = await browser.newPage();
  lessonEditPage.on("pageerror", (error) => pageErrors.push(`[lessonEditPage] ${error.message}`));
  let editPatchPayload = null;
  let editAssignments = [{
    id: "assignment-edit",
    title: "Oprindelig lektie",
    instructions: "Gammel instruktion",
    dueAt: "2026-12-30T12:00:00.000Z",
    relationship: { id: "rel-edit" },
    pieceVersion: { id: "version-edit", piece: { title: "Teststykke", composer: null } },
    levelGoal: null,
    passages: [],
    steps: [],
  }];
  await lessonEditPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "teacher-edit", displayName: "Test Lærer", email: "teacher@example.test", role: "TEACHER" },
        memberships: [],
        teacherOf: [{ relationshipId: "rel-edit", student: { id: "student-edit", displayName: "Alma Elev" } }],
        studentOf: [],
      });
    }
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, editAssignments);
    if (path === "/assignments/assignment-edit" && method === "PATCH") {
      editPatchPayload = request.postDataJSON();
      const updated = {
        ...editAssignments[0],
        title: editPatchPayload.title,
        instructions: editPatchPayload.instructions,
        dueAt: editPatchPayload.dueAt,
        levelGoal: editPatchPayload.levelGoalId ? { id: editPatchPayload.levelGoalId, code: "G2", title: "Hold tempoet", area: { id: "area-1", code: "TECH", title: "Teknik" } } : null,
      };
      editAssignments = [updated];
      return fulfillJson(route, 200, updated);
    }
    if (path === "/teacher/students/student-edit/progression" && method === "GET") {
      const area = { id: "area-1", code: "TECH", title: "Teknik", goals: [{ id: "goal-1", code: "G1", title: "Spil jævnt", description: null }] };
      return fulfillJson(route, 200, {
        progression: {
          id: "profile-edit", currentLevelId: "level-2", targetLevelId: "level-4", areaProgress: [],
          currentLevel: { number: 2, title: "Begynder", areas: [area] },
          targetLevel: { number: 4, title: "Øvet", areas: [{ ...area, goals: [...area.goals, { id: "goal-2", code: "G2", title: "Hold tempoet", description: null }] }] },
          history: [],
        },
      });
    }
    return fulfillJson(route, 404, { error: `Unmocked lesson edit request: ${method} ${path}` });
  });
  await lessonEditPage.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  const lessonEditPanel = lessonEditPage.locator("#lektier-api");
  await lessonEditPanel.getByText("Oprindelig lektie", { exact: true }).waitFor();
  await lessonEditPage.getByRole("button", { name: "Rediger", exact: true }).click();
  assert.equal(await lessonEditPage.getByLabel("Lektietitel", { exact: true }).inputValue(), "Oprindelig lektie");
  assert.equal(await lessonEditPage.getByLabel("Lektieinstruktioner", { exact: true }).inputValue(), "Gammel instruktion");
  assert.match(await lessonEditPage.getByLabel("Lektiefrist", { exact: true }).inputValue(), /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  await lessonEditPage.getByLabel("Lektietitel", { exact: true }).fill("Ny lektietitel");
  await lessonEditPage.getByLabel("Lektieinstruktioner", { exact: true }).fill("Ny instruktion");
  await lessonEditPage.getByLabel("Lektiefrist", { exact: true }).fill("2026-12-31T10:30");
  await lessonEditPage.getByLabel("Lektielæringsmål", { exact: true }).selectOption("goal-2");
  await lessonEditPage.getByRole("button", { name: "Gem", exact: true }).click();
  await lessonEditPage.getByText("Lektien er opdateret.", { exact: true }).waitFor();
  assert.equal(editPatchPayload.title, "Ny lektietitel");
  assert.equal(editPatchPayload.instructions, "Ny instruktion");
  assert.equal(editPatchPayload.levelGoalId, "goal-2");
  assert.match(editPatchPayload.dueAt, /^2026-12-3[01]T.*Z$/);
  await lessonEditPanel.getByText("Ny lektietitel").first().waitFor();
  await lessonEditPanel.getByText("Teknik · Hold tempoet", { exact: true }).waitFor();
  console.log("PASS teacher edits lesson title, instructions, deadline and goal");
  await lessonEditPage.reload({ waitUntil: "networkidle" });
  await lessonEditPanel.getByText("Ny lektietitel").first().waitFor();
  console.log("PASS edited lesson persists after reload");
  await lessonEditPage.close();

  const lessonDeletePage = await browser.newPage();
  lessonDeletePage.on("pageerror", (error) => pageErrors.push(`[lessonDeletePage] ${error.message}`));
  let deleteAssignments = [
    {
      id: "assignment-delete-clean", title: "Ren lektie", instructions: null, dueAt: null,
      relationship: { id: "rel-delete" }, pieceVersion: null, levelGoal: null, passages: [], steps: [],
    },
    {
      id: "assignment-delete-session", title: "Lektie med sessioner", instructions: null, dueAt: null,
      relationship: { id: "rel-delete" }, pieceVersion: null, levelGoal: null, passages: [], steps: [],
    },
  ];
  await lessonDeletePage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "teacher-delete", displayName: "Test Lærer", email: "teacher@example.test", role: "TEACHER" },
        memberships: [],
        teacherOf: [{ relationshipId: "rel-delete", student: { id: "student-delete", displayName: "Alma Elev" } }],
        studentOf: [],
      });
    }
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, deleteAssignments);
    if (path === "/assignments/assignment-delete-clean" && method === "DELETE") {
      deleteAssignments = deleteAssignments.filter((item) => item.id !== "assignment-delete-clean");
      return route.fulfill({ status: 204 });
    }
    if (path === "/assignments/assignment-delete-session" && method === "DELETE") {
      return fulfillJson(route, 409, { error: "Assignment has practice sessions and cannot be deleted." });
    }
    return fulfillJson(route, 404, { error: `Unmocked lesson delete request: ${method} ${path}` });
  });
  await lessonDeletePage.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  const lessonDeletePanel = lessonDeletePage.locator("#lektier-api");
  await lessonDeletePanel.getByText("Ren lektie", { exact: true }).waitFor();
  const cleanRow = lessonDeletePanel.locator(".goal-item").filter({ hasText: "Ren lektie" });
  await cleanRow.getByRole("button", { name: "Slet", exact: true }).click();
  await cleanRow.getByRole("button", { name: "Bekræft sletning?" }).click();
  await lessonDeletePage.getByText("Lektien er slettet.", { exact: true }).waitFor();
  assert.equal(await lessonDeletePanel.getByText("Ren lektie", { exact: true }).count(), 0);
  console.log("PASS teacher deletes a lesson after confirmation");
  const sessionRow = lessonDeletePanel.locator(".goal-item").filter({ hasText: "Lektie med sessioner" });
  await sessionRow.getByRole("button", { name: "Slet", exact: true }).click();
  await sessionRow.getByRole("button", { name: "Bekræft sletning?" }).click();
  await lessonDeletePage.getByText("Lektien kan ikke slettes – den har øvesessioner.", { exact: true }).waitFor();
  await lessonDeletePanel.getByText("Lektie med sessioner", { exact: true }).waitFor();
  console.log("PASS teacher keeps a lesson with practice sessions when deletion fails");
  await lessonDeletePage.close();

  const organizationPage = await browser.newPage();
  organizationPage.on("pageerror", (error) => pageErrors.push(`[organizationPage] ${error.message}`));
  let currentMemberRole = "TEACHER";
  let roleChangePayload = null;
  let auditContainsRoleChange = false;
  let organizationName = "Musikskolen Test";
  let organizationNamePayload = null;
  let organizationContactPayload = null;
  let organizationContact = { contactPerson: null, contactEmail: null, contactPhone: null };
  let auditContainsNameChange = false;
  let auditContainsInvitationCreated = false;
  let auditContainsInvitationRevoked = false;
  let auditContainsMemberRemoved = false;
  let memberWasRemoved = false;
  let organizationInvitations = [];
  let invitationPayload = null;
  let invitationRevokeCalls = 0;
  let invitationRevokeShouldFail = false;
  await organizationPage.route("**/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      user: { id: "admin-user", displayName: "Org Admin", email: "admin@example.test", role: "TEACHER" },
      memberships: [{ organizationId: "org-1", role: "ORGANIZATION_ADMIN", active: true }],
      teacherOf: [],
      studentOf: [],
    }),
  }));
  await organizationPage.route("**/organization-admin/overview", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      organizations: [{
        id: "org-1",
        name: organizationName,
        kind: "MUSIC_SCHOOL",
        ...organizationContact,
        counts: { members: 2, teachers: currentMemberRole === "TEACHER" ? 1 : 0, students: currentMemberRole === "STUDENT" ? 1 : 0, activeTeachingRelationships: 0, pendingInvitations: 0 },
        members: memberWasRemoved ? [{
          id: "membership-admin",
          role: "ORGANIZATION_ADMIN",
          createdAt: "2026-12-01T10:00:00.000Z",
          user: { id: "admin-user", displayName: "Org Admin", email: "admin@example.test", status: "ACTIVE" },
        }] : [{
          id: "membership-teacher",
          role: currentMemberRole,
          createdAt: "2026-12-01T10:00:00.000Z",
          user: { id: "member-user", displayName: "Test Underviser", email: "teacher@example.test", status: "ACTIVE" },
        }, {
          id: "membership-admin",
          role: "ORGANIZATION_ADMIN",
          createdAt: "2026-12-01T10:00:00.000Z",
          user: { id: "admin-user", displayName: "Org Admin", email: "admin@example.test", status: "ACTIVE" },
        }],
      }],
    }),
  }));
  await organizationPage.route("**/organization-admin/audit*", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      events: [
        ...(auditContainsRoleChange ? [{
          id: "audit-role-1",
          action: "organization.member_role_changed",
          occurredAt: "2026-12-17T07:00:00.000Z",
          resourceId: "membership-teacher",
          actor: { displayName: "Org Admin", email: "admin@example.test" },
        }] : []),
        ...(auditContainsNameChange ? [{
          id: "audit-organization-1",
          action: "organization.updated",
          occurredAt: "2026-12-17T08:00:00.000Z",
          resourceId: "org-1",
          actor: { displayName: "Org Admin", email: "admin@example.test" },
        }] : []),
        ...(auditContainsInvitationCreated ? [{
          id: "audit-invitation-created-1",
          action: "organization.invitation.created",
          occurredAt: "2026-12-20T11:00:00.000Z",
          resourceId: "org-invitation-1",
          actor: { displayName: "Org Admin", email: "admin@example.test" },
        }] : []),
        ...(auditContainsInvitationRevoked ? [{
          id: "audit-invitation-revoked-1",
          action: "organization.invitation.revoked",
          occurredAt: "2026-12-20T12:00:00.000Z",
          resourceId: "org-invitation-1",
          actor: { displayName: "Org Admin", email: "admin@example.test" },
        }] : []),
        ...(auditContainsMemberRemoved ? [{
          id: "audit-member-removed-1",
          action: "organization.member_removed",
          occurredAt: "2026-12-17T09:00:00.000Z",
          resourceId: "membership-teacher",
          actor: { displayName: "Org Admin", email: "admin@example.test" },
        }] : []),
        {
          id: "audit-invitation-email-1",
          action: "organization.invitation.email_sent",
          occurredAt: "2026-12-20T11:05:00.000Z",
          resourceId: "org-invitation-1",
          actor: null,
        },
        {
          id: "audit-invitation-accepted-1",
          action: "organization.invitation.accepted",
          occurredAt: "2026-12-21T09:00:00.000Z",
          resourceId: "org-invitation-accepted-1",
          actor: { displayName: "Ny Elev", email: "ny-elev@example.test" },
        },
        {
          id: "audit-declined-1",
          action: "relationship.declined",
          occurredAt: "2026-12-16T09:00:00.000Z",
          resourceId: "relationship-1",
          actor: { displayName: "Elev Alma", email: "alma@example.test" },
        },
      ],
    }),
  }));
  await organizationPage.route("**/organization-admin/organizations/org-1", async (route) => {
    const requestPath = new URL(route.request().url()).pathname;
    if (requestPath !== "/organization-admin/organizations/org-1" || route.request().method() !== "PATCH") return route.continue();
    const payload = route.request().postDataJSON();
    if (Object.hasOwn(payload, "name")) {
      organizationNamePayload = payload;
      organizationName = payload.name;
      auditContainsNameChange = true;
      return fulfillJson(route, 200, { organization: { id: "org-1", name: organizationName, kind: "MUSIC_SCHOOL", ...organizationContact } });
    }
    organizationContactPayload = payload;
    organizationContact = { contactPerson: payload.contactPerson, contactEmail: payload.contactEmail, contactPhone: payload.contactPhone };
    return fulfillJson(route, 200, { organization: { id: "org-1", name: organizationName, kind: "MUSIC_SCHOOL", ...organizationContact } });
  });
  await organizationPage.route("**/organization-admin/organizations/org-1/members/**", async (route) => {
    if (route.request().method() === "DELETE") {
      memberWasRemoved = true;
      auditContainsMemberRemoved = true;
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ membership: { id: "membership-teacher", active: false } }) });
      return;
    }
    roleChangePayload = route.request().postDataJSON();
    assert.equal(route.request().method(), "PATCH");
    currentMemberRole = roleChangePayload.role;
    auditContainsRoleChange = true;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ membership: { id: "membership-student", userId: "member-user", role: currentMemberRole, active: true } }),
    });
  });
  await organizationPage.route("**/organization-admin/invitations*", async (route) => {
    const request = route.request();
    const method = request.method();
    const path = new URL(request.url()).pathname;
    if (path === "/organization-admin/invitations" && method === "GET") {
      return fulfillJson(route, 200, { invitations: organizationInvitations });
    }
    if (path === "/organization-admin/invitations" && method === "POST") {
      invitationPayload = request.postDataJSON();
      auditContainsInvitationCreated = true;
      const invitation = {
        id: "org-invitation-1",
        email: invitationPayload.email,
        role: invitationPayload.role,
        status: "PENDING",
        expiresAt: "2026-12-31T10:00:00.000Z",
        createdAt: "2026-12-20T10:00:00.000Z",
        acceptedAt: null,
        emailDelivery: { status: "QUEUED", attempts: 0, sentAt: null },
      };
      organizationInvitations = [invitation];
      return fulfillJson(route, 201, { invitation, delivery: "QUEUED" });
    }
    return fulfillJson(route, 404, { error: `Unmocked organization invitation request: ${method} ${path}` });
  });
  await organizationPage.route("**/organization-admin/invitations/*/revoke", async (route) => {
    if (route.request().method() !== "POST") return fulfillJson(route, 405, { error: "Method not allowed" });
    invitationRevokeCalls += 1;
    if (invitationRevokeShouldFail) return fulfillJson(route, 500, { error: "Simuleret tilbagekaldelsesfejl" });
    auditContainsInvitationRevoked = true;
    organizationInvitations = organizationInvitations.map((invitation) => ({ ...invitation, status: "REVOKED" }));
    return fulfillJson(route, 200, { status: "REVOKED" });
  });
  await organizationPage.goto(`${baseUrl}/organization-admin`, { waitUntil: "networkidle" });
  await organizationPage.getByRole("heading", { name: "Organisationsoversigt" }).waitFor();
  await organizationPage.getByRole("button", { name: /Notifikationer/ }).waitFor();
  console.log("PASS organization portal exposes the shared notification center");
  await organizationPage.getByText("Elev afviste invitation", { exact: true }).waitFor();
  console.log("PASS organization audit labels a declined student invitation");
  await organizationPage.getByText("Invitationsmail sendt", { exact: true }).waitFor();
  await organizationPage.getByText("Organisationsinvitation accepteret", { exact: true }).waitFor();
  console.log("PASS organization audit labels invitation email delivery and acceptance");
  await assertResponsiveAndKeyboard(organizationPage, "Organization administrator portal", pageErrors);
  const organizationNameInput = organizationPage.getByRole("textbox", { name: "Organisationsnavn for Musikskolen Test", exact: true });
  await organizationNameInput.fill("Musikskolen Nyt Navn");
  await organizationPage.getByRole("button", { name: "Gem navn", exact: true }).click();
  await organizationPage.getByText("Navnet er gemt.", { exact: true }).waitFor();
  assert.deepEqual(organizationNamePayload, { name: "Musikskolen Nyt Navn" });
  await organizationPage.getByRole("heading", { name: "Musikskolen Nyt Navn", exact: true }).waitFor();
  await organizationPage.getByText("Organisationsprofil opdateret", { exact: true }).waitFor();
  console.log("PASS organization administrator renames the organization and sees the audit event");
  await organizationPage.getByRole("textbox", { name: "Kontaktperson for Musikskolen Nyt Navn" }).fill("Anna Jensen");
  await organizationPage.getByRole("textbox", { name: "Kontakt-e-mail for Musikskolen Nyt Navn" }).fill("anna@example.dk");
  await organizationPage.getByRole("textbox", { name: "Telefon for Musikskolen Nyt Navn" }).fill("12 34 56 78");
  await organizationPage.getByRole("button", { name: "Gem kontaktoplysninger" }).click();
  await organizationPage.getByText("Kontaktoplysningerne er gemt.", { exact: true }).waitFor();
  assert.deepEqual(organizationContactPayload, { contactPerson: "Anna Jensen", contactEmail: "anna@example.dk", contactPhone: "12 34 56 78" });
  console.log("PASS organization administrator updates contact person, e-mail and phone");
  const memberRoleSelect = organizationPage.getByRole("combobox", { name: "Rolle for Test Underviser" });
  await memberRoleSelect.selectOption("STUDENT");
  await organizationPage.getByRole("button", { name: "Gem rolle" }).first().click();
  await organizationPage.getByText("Medlemsrollen er opdateret.", { exact: true }).waitFor();
  assert.deepEqual(roleChangePayload, { role: "STUDENT" });
  assert.equal(await memberRoleSelect.inputValue(), "STUDENT");
  await organizationPage.getByText("Medlemsrolle ændret").waitFor();
  console.log("PASS organization administrator changes a membership role and sees the audit event");
  const memberRows = organizationPage.locator(".organization-member-row");
  const memberSearch = organizationPage.getByLabel("Søg medlemmer på navn eller e-mail", { exact: true });
  const noMembersMessage = organizationPage.getByText("Ingen medlemmer matcher søgningen og filtrene.", { exact: true });
  const waitForMemberRows = (count) => organizationPage.waitForFunction(
    (expected) => document.querySelectorAll(".organization-member-row").length === expected,
    count,
  );
  await memberSearch.fill("teacher@example.test");
  await memberRows.filter({ hasText: "Test Underviser" }).waitFor();
  await waitForMemberRows(1);
  await memberSearch.fill("no-such-member");
  await noMembersMessage.waitFor();
  await waitForMemberRows(0);
  await memberSearch.fill("");
  await waitForMemberRows(2);
  const memberRoleFilter = organizationPage.getByLabel("Filtrér medlemmer efter rolle", { exact: true });
  await memberRoleFilter.selectOption("STUDENT");
  await waitForMemberRows(1);
  await memberRows.filter({ hasText: "Test Underviser" }).waitFor();
  await memberRoleFilter.selectOption("TEACHER");
  await noMembersMessage.waitFor();
  await waitForMemberRows(0);
  await memberRoleFilter.selectOption("ALL");
  await waitForMemberRows(2);
  const memberStatusFilter = organizationPage.getByLabel("Filtrér medlemmer efter kontostatus", { exact: true });
  await memberStatusFilter.selectOption("INACTIVE");
  await noMembersMessage.waitFor();
  await waitForMemberRows(0);
  await memberStatusFilter.selectOption("ACTIVE");
  await waitForMemberRows(2);
  console.log("PASS organization administrator searches and filters members by email, role and account status");
  await memberRoleSelect.selectOption("TEACHER");
  await organizationPage.getByRole("button", { name: "Gem rolle" }).first().click();
  await organizationPage.getByText("Medlemsrollen er opdateret.", { exact: true }).waitFor();
  assert.deepEqual(roleChangePayload, { role: "TEACHER" });
  assert.equal(await memberRoleSelect.inputValue(), "TEACHER");
  console.log("PASS organization administrator restores an existing member to TEACHER");
  organizationPage.on("dialog", (dialog) => dialog.accept());
  const teacherMemberRow = organizationPage.locator(".student-row").filter({ hasText: "Test Underviser" });
  await teacherMemberRow.getByRole("button", { name: "Fraknyt medlem" }).click();
  await organizationPage.getByText("Test Underviser", { exact: true }).waitFor({ state: "detached" });
  assert.equal(memberWasRemoved, true);
  console.log("PASS organization administrator can detach a member through the audited DELETE flow");
  await organizationPage.getByText("Medlem fraknyttet organisation", { exact: true }).waitFor();
  console.log("PASS organization audit shows member removal without reload");

  const invitationPanel = organizationPage.locator("section[aria-labelledby='invitation-heading-org-1']");
  await invitationPanel.getByLabel("E-mailadresse").fill("new-member@example.test");
  await invitationPanel.locator("select").selectOption("STUDENT");
  await invitationPanel.getByRole("button", { name: "Send invitation" }).click();
  await organizationPage.getByText("Invitationen er oprettet og lagt i e-mailkøen.", { exact: true }).waitFor();
  assert.deepEqual(invitationPayload, { organizationId: "org-1", email: "new-member@example.test", role: "STUDENT" });
  await invitationPanel.getByText("new-member@example.test", { exact: true }).waitFor();
  await invitationPanel.getByText(/E-mail: QUEUED/).waitFor();
  console.log("PASS organization administrator creates an invitation with role and queued email status");
  await organizationPage.getByText("Organisationsinvitation oprettet", { exact: true }).waitFor();
  console.log("PASS organization audit shows the created invitation event without reload");
  await invitationPanel.getByRole("button", { name: "Tilbagekald" }).click();
  await organizationPage.getByText("Invitationen er tilbagekaldt.", { exact: true }).waitFor();
  assert.equal(invitationRevokeCalls, 1);
  await invitationPanel.getByRole("button", { name: "Tilbagekald" }).waitFor({ state: "detached" });
  await invitationPanel.getByText("REVOKED", { exact: true }).waitFor();
  console.log("PASS organization administrator revokes a pending invitation");
  await organizationPage.getByText("Organisationsinvitation tilbagekaldt", { exact: true }).waitFor();
  console.log("PASS organization audit shows the revoked invitation event without reload");

  await invitationPanel.getByLabel("E-mailadresse").fill("failing-member@example.test");
  await invitationPanel.locator("select").selectOption("STUDENT");
  await invitationPanel.getByRole("button", { name: "Send invitation" }).click();
  await organizationPage.getByText("Invitationen er oprettet og lagt i e-mailkøen.", { exact: true }).waitFor();
  invitationRevokeShouldFail = true;
  await invitationPanel.getByRole("button", { name: "Tilbagekald" }).click();
  await invitationPanel.getByText("Invitationen kunne ikke tilbagekaldes. Den kan allerede være accepteret eller udløbet.", { exact: true }).waitFor();
  assert.equal(await invitationPanel.getByText("Invitationen er tilbagekaldt.", { exact: true }).count(), 0);
  assert.equal(invitationRevokeCalls, 2);
  await invitationPanel.getByText("PENDING", { exact: true }).waitFor();
  await invitationPanel.getByRole("button", { name: "Tilbagekald" }).waitFor();
  console.log("PASS organization administrator keeps a pending invitation when revoke fails");

  await organizationPage.goto(`${baseUrl}/student`, { waitUntil: "domcontentloaded" });
  await organizationPage.waitForURL((url) => url.pathname === "/organization-admin", { timeout: 15_000 });
  await organizationPage.getByRole("heading", { name: "Organisationsoversigt" }).waitFor();
  await organizationPage.getByText(/Denne oversigt viser ikke elevoptagelser/).waitFor();
  assert.equal(await organizationPage.locator("#mine-optagelser").count(), 0);
  assert.equal(await organizationPage.locator("#konto").count(), 0);
  console.log("PASS organization membership does not expose the private student portal");

  const teacherJournalPage = await browser.newPage();
  teacherJournalPage.on("pageerror", (error) => {
    pageErrors.push(`[teacherJournalPage] ${error.stack ?? error.message}`);
    console.error("TEACHER PORTAL PAGE ERROR:", error.stack ?? error.message);
  });
  teacherJournalPage.on("console", (message) => {
    if (message.type() === "error") console.error("TEACHER PORTAL CONSOLE ERROR:", message.text());
  });
  const studentId = "00000000-0000-4000-8000-000000000022";
  const journalEntries = [];
  let journalPostPayload = null;
  let journalPostShouldFail = false;
  let journalLoadShouldFail = false;
  let privateNotes = [];
  let privateNotePayload = null;
  let privateNotePatchPayload = null;
  let privateNoteDeleteCalls = 0;
  const analysisDecisionPayloads = [];
  const analysisJobs = [
    { id: "job-accept", suggestion: "Godkend dette forslag." },
    { id: "job-adjust", suggestion: "Juster dette forslag." },
    { id: "job-reject", suggestion: "Afvis dette forslag." },
    { id: "job-evidence", suggestion: "Bed om mere evidens." },
  ].map(({ id, suggestion }) => ({
    id,
    status: "COMPLETED",
    engineName: "muse",
    engineVersion: "0.1",
    createdAt: "2026-12-17T10:00:00.000Z",
    audioAsset: {
      id: `asset-${id}`,
      kind: "STUDENT_RECORDING",
      assignmentId: "assignment-1",
      format: "audio/webm",
      durationSec: 30,
      createdAt: "2026-12-17T09:00:00.000Z",
      assignment: {
        id: "assignment-1",
        title: "Test-etude",
        relationship: { student: { id: studentId, displayName: "Test Elev" } },
      },
    },
    observations: [],
    interpretations: [{
      id: `interp-${id}`,
      suggestion,
      adjustedSuggestion: null,
      status: "SUGGESTED",
      confidence: 0.8,
      modelVersion: "test-model",
      promptVersion: "test-prompt",
      createdAt: "2026-12-17T10:00:00.000Z",
      observations: [],
    }],
  }));
  await teacherJournalPage.route("**/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      user: { id: "teacher-user", displayName: "Test Lærer", email: "teacher@example.test", role: "TEACHER" },
      memberships: [],
      teacherOf: [{ relationshipId: "00000000-0000-4000-8000-000000000011", student: { id: studentId, displayName: "Test Elev" } }],
      studentOf: [],
    }),
  }));
  await teacherJournalPage.route("**/teacher/students/*/progression", (route) => route.fulfill({
    status: 404, contentType: "application/json", body: JSON.stringify({ error: "No progression" }),
  }));
  await teacherJournalPage.route("**/assignments", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await teacherJournalPage.route("**/practice-sessions", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await teacherJournalPage.route("**/pieces", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await teacherJournalPage.route("**/relationships", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await teacherJournalPage.route("**/lessons", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify([{
      id: "00000000-0000-4000-8000-000000000077",
      relationshipId: "00000000-0000-4000-8000-000000000011",
      startsAt: "2026-12-17T10:00:00.000Z",
      endsAt: "2026-12-17T11:00:00.000Z",
      timeZone: "Europe/Copenhagen",
      status: "COMPLETED",
      title: "Klaverlektion",
      relationship: {
        id: "00000000-0000-4000-8000-000000000011",
        studentId,
        student: { id: studentId, displayName: "Test Elev" },
      },
      assignments: [],
    }]),
  }));
  await teacherJournalPage.route("**/feedback", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await teacherJournalPage.route("**/audio-assets", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
  await teacherJournalPage.route("**/teacher/analysis-jobs", (route) => fulfillJson(route, 200, analysisJobs));
  await teacherJournalPage.route("**/analysis-jobs/*/interpretations/*/decision", async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return fulfillJson(route, 405, { error: "Method not allowed" });
    const match = new URL(request.url()).pathname.match(/^\/analysis-jobs\/([^/]+)\/interpretations\/([^/]+)\/decision$/);
    if (!match) return fulfillJson(route, 404, { error: "Unknown decision route" });
    const [, jobId, interpretationId] = match;
    const body = request.postDataJSON();
    const job = analysisJobs.find((item) => item.id === jobId);
    const interpretation = job?.interpretations.find((item) => item.id === interpretationId);
    if (!job || !interpretation) return fulfillJson(route, 404, { error: "Unknown analysis interpretation" });
    interpretation.status = body.status;
    if (body.status === "ADJUSTED") interpretation.adjustedSuggestion = body.adjustedText;
    analysisDecisionPayloads.push({ jobId, interpretationId, ...body });
    return fulfillJson(route, 200, interpretation);
  });
  await teacherJournalPage.route("**/teacher/students/*/notes", async (route) => {
    const request = route.request();
    const method = request.method();
    if (method === "GET") return fulfillJson(route, 200, privateNotes);
    if (method === "POST") {
      const body = request.postDataJSON();
      privateNotePayload = body;
      const note = {
        id: "private-note-1",
        content: body.content,
        createdAt: "2026-12-17T12:30:00.000Z",
        updatedAt: "2026-12-17T12:30:00.000Z",
      };
      privateNotes = [note];
      return fulfillJson(route, 201, note);
    }
    return fulfillJson(route, 405, { error: "Method not allowed" });
  });
  await teacherJournalPage.route("**/teacher/notes/private-note-1", async (route) => {
    const request = route.request();
    const method = request.method();
    if (method === "PATCH") {
      const body = request.postDataJSON();
      privateNotePatchPayload = body;
      const note = { ...privateNotes[0], content: body.content, updatedAt: "2026-12-17T12:35:00.000Z" };
      privateNotes = [note];
      return fulfillJson(route, 200, note);
    }
    if (method === "DELETE") {
      privateNoteDeleteCalls += 1;
      privateNotes = [];
      return fulfillJson(route, 200, {});
    }
    return fulfillJson(route, 405, { error: "Method not allowed" });
  });
  await teacherJournalPage.route("**/teacher/students/*/journal", async (route) => {
    if (route.request().method() === "POST") {
      journalPostPayload = route.request().postDataJSON();
      if (journalPostShouldFail) {
        await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "save failed" }) });
        return;
      }
      const entry = {
        id: "journal-entry-1",
        ...journalPostPayload,
        lessonDate: "2026-12-17T12:00:00.000Z",
        createdAt: "2026-12-17T12:00:00.000Z",
      };
      journalEntries.unshift(entry);
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify(entry) });
      return;
    }
    if (journalLoadShouldFail) {
      await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "journal unavailable" }) });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(journalEntries) });
  });
  // Observe the authentication request explicitly: networkidle does not prove
  // that the client-side role gate has completed.
  const teacherMeResponse = teacherJournalPage.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/me"),
  );
  await teacherJournalPage.goto(`${baseUrl}/teacher`, { waitUntil: "domcontentloaded" });
  const meResponse = await teacherMeResponse;
  assert.equal(meResponse.status(), 200, "Teacher portal must resolve /me successfully before the journal flow.");
  await teacherJournalPage.getByRole("button", { name: /Notifikationer/ }).waitFor();
  console.log("PASS teacher portal exposes the shared notification center");
  // This acceptance flow verifies the teacher journal, not the sidebar.
  // Wait for the authenticated teacher's actual profile action, which proves
  // the role gate has populated the page with the mocked teacher relationship.
  assert.equal(new URL(teacherJournalPage.url()).pathname, "/teacher");
  await teacherJournalPage.getByRole("button", { name: "Vis profil" }).waitFor({ state: "visible" });
  await assertResponsiveAndKeyboard(teacherJournalPage, "Teacher portal", pageErrors);
  await teacherJournalPage.locator("details.teacher-secondary-tools").first().locator("summary").click();
  const analysisPanel = teacherJournalPage.locator("#ai-analyse");
  await analysisPanel.getByRole("heading", { name: "Elevoptagelser og AI-analyser" }).waitFor();
  const acceptJob = analysisPanel.locator(".analysis-job").filter({ hasText: "Godkend dette forslag." });
  await acceptJob.getByRole("button", { name: "Godkend forslag" }).click();
  await teacherJournalPage.getByText("Forslaget er godkendt.", { exact: true }).waitFor();
  assert.deepEqual(analysisDecisionPayloads[0], { jobId: "job-accept", interpretationId: "interp-job-accept", status: "ACCEPTED" });
  await acceptJob.getByText("Endeligt besluttet.", { exact: true }).waitFor();
  console.log("PASS teacher approves an AI suggestion through the analysis GUI");

  const adjustJob = analysisPanel.locator(".analysis-job").filter({ hasText: "Juster dette forslag." });
  await adjustJob.getByLabel("Faglig justering").fill(" ");
  await adjustJob.getByRole("button", { name: "Gem justering" }).click();
  await teacherJournalPage.getByText("Skriv den faglige justering, før du gemmer.", { exact: true }).waitFor();
  assert.equal(analysisDecisionPayloads.length, 1);
  await adjustJob.getByLabel("Faglig justering").fill("Spil passagen langsommere.");
  await adjustJob.getByRole("button", { name: "Gem justering" }).click();
  await teacherJournalPage.getByText("Din justering er gemt.", { exact: true }).waitFor();
  assert.deepEqual(analysisDecisionPayloads[1], { jobId: "job-adjust", interpretationId: "interp-job-adjust", status: "ADJUSTED", adjustedText: "Spil passagen langsommere." });
  await adjustJob.locator(".analysis-adjusted").waitFor();
  console.log("PASS teacher validates and saves an adjusted AI suggestion");

  const rejectJob = analysisPanel.locator(".analysis-job").filter({ hasText: "Afvis dette forslag." });
  await rejectJob.getByRole("button", { name: "Afvis forslag" }).click();
  await teacherJournalPage.getByText("Forslaget er afvist.", { exact: true }).waitFor();
  assert.deepEqual(analysisDecisionPayloads[2], { jobId: "job-reject", interpretationId: "interp-job-reject", status: "REJECTED" });
  await rejectJob.getByText("Endeligt besluttet.", { exact: true }).waitFor();
  console.log("PASS teacher rejects an AI suggestion through the analysis GUI");

  const evidenceJob = analysisPanel.locator(".analysis-job").filter({ hasText: "Bed om mere evidens." });
  await evidenceJob.getByRole("button", { name: "Bed om mere evidens" }).click();
  await teacherJournalPage.getByText("Der er anmodet om mere evidens. Der sendes ikke feedback til eleven.", { exact: true }).waitFor();
  assert.deepEqual(analysisDecisionPayloads[3], { jobId: "job-evidence", interpretationId: "interp-job-evidence", status: "REQUEST_MORE_EVIDENCE" });
  await evidenceJob.getByText("Afventer mere evidens; ingen elevfeedback er sendt.", { exact: true }).waitFor();
  console.log("PASS teacher requests more evidence without sending student feedback");

  await teacherJournalPage.getByRole("button", { name: "Vis profil" }).click();
  await teacherJournalPage.getByRole("heading", { name: "Undervisningsjournal" }).waitFor();
  await teacherJournalPage.getByText("Der er endnu ingen undervisningsregistreringer.", { exact: true }).waitFor();
  await teacherJournalPage.getByLabel("Gennemført undervisningstid").selectOption("00000000-0000-4000-8000-000000000077");
  await teacherJournalPage.getByLabel("Opsummering").fill("Arbejdede med frasering.");
  await teacherJournalPage.getByLabel("Faglige observationer").fill("Tempoet var stabilt.");
  await teacherJournalPage.getByLabel("Aftaler").fill("Øv langsomt med metronom.");
  await teacherJournalPage.getByLabel("Næste skridt").fill("Følg op på frasering.");
  journalPostShouldFail = true;
  await teacherJournalPage.getByRole("button", { name: "Registrér undervisning" }).click();
  await teacherJournalPage.getByText("Registreringen kunne ikke gemmes. Kontrollér din aktive elevrelation, og prøv igen.", { exact: true }).waitFor();
  assert.equal(await teacherJournalPage.getByLabel("Gennemført undervisningstid").inputValue(), "00000000-0000-4000-8000-000000000077");
  assert.equal(await teacherJournalPage.getByLabel("Opsummering").inputValue(), "Arbejdede med frasering.");
  assert.equal(await teacherJournalPage.getByText("Undervisningen er registreret i journalen.", { exact: true }).count(), 0);
  assert.equal(await teacherJournalPage.getByText("Der er endnu ingen undervisningsregistreringer.", { exact: true }).count(), 1);
  console.log("PASS teacher keeps the journal draft and empty state when saving fails");
  journalPostShouldFail = false;
  await teacherJournalPage.getByRole("button", { name: "Registrér undervisning" }).click();
  await teacherJournalPage.getByText("Undervisningen er registreret i journalen.").waitFor();
  assert.equal(journalPostPayload.scheduledLessonId, "00000000-0000-4000-8000-000000000077");
  assert.equal(journalPostPayload.summary, "Arbejdede med frasering.");
  assert.equal(journalPostPayload.observations, "Tempoet var stabilt.");
  await teacherJournalPage.getByText("Næste skridt: Følg op på frasering.", { exact: true }).waitFor();
  await teacherJournalPage.getByText("Undervisning · Arbejdede med frasering.").waitFor();
  console.log("PASS teacher records a structured lesson entry in the student profile");

  const privateNotesPanel = teacherJournalPage.locator("section[aria-labelledby='private-teaching-notes-title']");
  await privateNotesPanel.getByText("Du har endnu ikke skrevet private noter til denne elev.", { exact: true }).waitFor();
  await teacherJournalPage.locator("#teacher-private-note").fill("Første private note");
  const privateNoteResponse = teacherJournalPage.waitForResponse((response) =>
    new URL(response.url()).pathname.endsWith("/notes") && response.request().method() === "POST",
  );
  await teacherJournalPage.getByRole("button", { name: "Gem privat note", exact: true }).click();
  const createdNoteResponse = await privateNoteResponse;
  assert.equal(createdNoteResponse.status(), 201);
  await privateNotesPanel.locator("article").getByText("Første private note", { exact: true }).waitFor();
  assert.deepEqual(privateNotePayload, { content: "Første private note" });
  console.log("PASS teacher creates a private teaching note in the student profile");

  await privateNotesPanel.getByRole("button", { name: "Rediger", exact: true }).click();
  await teacherJournalPage.locator("#teacher-private-note").fill("Opdateret privat note");
  await teacherJournalPage.getByRole("button", { name: "Gem ændring", exact: true }).click();
  await privateNotesPanel.locator("article").getByText("Opdateret privat note", { exact: true }).waitFor();
  assert.deepEqual(privateNotePatchPayload, { content: "Opdateret privat note" });
  console.log("PASS teacher edits a private teaching note in the student profile");

  teacherJournalPage.once("dialog", (dialog) => dialog.dismiss());
  await privateNotesPanel.getByRole("button", { name: "Slet", exact: true }).click();
  await privateNotesPanel.locator("article").getByText("Opdateret privat note", { exact: true }).waitFor();
  assert.equal(privateNoteDeleteCalls, 0);
  teacherJournalPage.once("dialog", (dialog) => dialog.accept());
  await privateNotesPanel.getByRole("button", { name: "Slet", exact: true }).click();
  await privateNotesPanel.getByText("Du har endnu ikke skrevet private noter til denne elev.", { exact: true }).waitFor();
  assert.equal(privateNoteDeleteCalls, 1);
  console.log("PASS teacher deletes a private teaching note only after confirmation");

  journalLoadShouldFail = true;
  await teacherJournalPage.reload({ waitUntil: "networkidle" });
  await teacherJournalPage.getByRole("button", { name: "Vis profil" }).waitFor();
  await teacherJournalPage.getByRole("button", { name: "Vis profil" }).click();
  await teacherJournalPage.getByRole("heading", { name: "Undervisningsjournal" }).waitFor();
  await teacherJournalPage.getByText("Undervisningsjournalen kunne ikke hentes.", { exact: true }).waitFor();
  assert.equal(await teacherJournalPage.getByText("Der er endnu ingen undervisningsregistreringer.", { exact: true }).count(), 0);
  assert.equal(await teacherJournalPage.getByText("Næste skridt: Følg op på frasering.", { exact: true }).count(), 0);
  console.log("PASS teacher sees an honest journal load error without a false empty state");
  journalLoadShouldFail = false;
  await teacherJournalPage.getByLabel("Undervisningsjournal").getByRole("button", { name: "Prøv igen", exact: true }).click();
  await teacherJournalPage.getByText("Næste skridt: Følg op på frasering.", { exact: true }).waitFor();
  assert.equal(await teacherJournalPage.getByText("Undervisningsjournalen kunne ikke hentes.", { exact: true }).count(), 0);
  console.log("PASS teacher journal recovers in place after retry without reloading the profile");

  const referenceAudioPage = await browser.newPage();
  referenceAudioPage.on("pageerror", (error) => pageErrors.push(`[referenceAudioPage] ${error.message}`));
  let referenceAudioPayload = null;
  let referenceAudioAssets = [];
  const referenceAssignment = {
    id: "assignment-reference",
    title: "Referencelektie",
    instructions: null,
    relationship: { id: "relationship-reference" },
    pieceVersion: null,
    levelGoal: null,
    passages: [],
    steps: [],
  };
  await referenceAudioPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "teacher-user", displayName: "Test Lærer", email: "teacher@example.test", role: "TEACHER" },
        memberships: [], teacherOf: [], studentOf: [],
      });
    }
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, [referenceAssignment]);
    if (path === "/audio-assets" && method === "GET") return fulfillJson(route, 200, referenceAudioAssets);
    if (path === "/audio-assets" && method === "POST") {
      referenceAudioPayload = request.postDataJSON();
      const created = {
        id: "reference-asset-1",
        ...referenceAudioPayload,
        uploaderId: "teacher-user",
        pieceVersionId: null,
        anchor: null,
        checksum: "checksum-1",
        status: "UPLOADED",
        retentionUntil: null,
        createdAt: "2026-12-17T12:00:00.000Z",
        assignment: { id: referenceAudioPayload.assignmentId, title: referenceAssignment.title },
        pieceVersion: null,
      };
      referenceAudioAssets = [created];
      return fulfillJson(route, 201, created);
    }
    if (["/lessons", "/pieces", "/practice-sessions", "/feedback", "/relationships", "/teacher/analysis-jobs"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    if (/^\/teacher\/students\/[^/]+\/progression$/.test(path)) return fulfillJson(route, 404, { error: "No progression" });
    return fulfillJson(route, 404, { error: `Unmocked reference audio API request: ${method} ${path}` });
  });
  await referenceAudioPage.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  const audioPanel = referenceAudioPage.locator("#lyd");
  await audioPanel.getByRole("heading", { name: "Lyd og optagelser" }).waitFor();
  await audioPanel.getByText("Ingen lyd registreret endnu.", { exact: true }).waitFor();
  await audioPanel.locator("select").first().selectOption("assignment-reference");
  await audioPanel.getByLabel("Kilde", { exact: true }).fill("Egen indspilning");
  const rightsSelect = referenceAudioPage.getByLabel("Rettighedsstatus for reference-lyd", { exact: true });
  assert.equal(await rightsSelect.inputValue(), "UNKNOWN");
  await rightsSelect.selectOption("LICENSED");
  await audioPanel.getByRole("button", { name: "Tilknyt reference-lyd" }).click();
  await referenceAudioPage.getByText("Reference-lyden er tilknyttet lektien.", { exact: true }).waitFor();
  assert.equal(await referenceAudioPage.getByText("Reference-lyden er tilknyttet lektien.", { exact: true }).count(), 1);
  assert.deepEqual(referenceAudioPayload, {
    kind: "REFERENCE",
    assignmentId: "assignment-reference",
    format: "audio/mpeg",
    provenance: "Egen indspilning",
    rightsStatus: "LICENSED",
    sharingScope: "ASSIGNMENT",
  });
  const referenceAudioItem = audioPanel.locator(".goal-item").filter({ hasText: "Referencelektie" });
  await referenceAudioItem.getByText("Licenseret", { exact: true }).waitFor();
  await referenceAudioItem.getByText("Delt på lektien", { exact: true }).waitFor();
  await referenceAudioItem.getByText(/Egen indspilning/).waitFor();
  assert.equal(await rightsSelect.inputValue(), "UNKNOWN");
  await assertResponsiveAndKeyboard(referenceAudioPage, "Teacher reference audio", pageErrors);
  console.log("PASS teacher adds reference audio with provenance, rights status and assignment sharing");
  await referenceAudioPage.close();

  const referenceUploadPage = await browser.newPage();
  referenceUploadPage.on("pageerror", (error) => pageErrors.push(`[referenceUploadPage] ${error.message}`));
  const sampleRate = 8000;
  const sampleCount = sampleRate * 2;
  const wav = Buffer.alloc(44 + sampleCount);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + sampleCount, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(sampleCount, 40);
  wav.fill(128, 44);
  let referenceUploadPayload = null;
  let referenceAssetCreateCalls = 0;
  let referenceFileUploadCalls = 0;
  let referenceFileShouldFail = true;
  await referenceUploadPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "teacher-user", displayName: "Test Lærer", email: "teacher@example.test", role: "TEACHER" },
        memberships: [], teacherOf: [], studentOf: [],
      });
    }
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, [referenceAssignment]);
    if (path === "/audio-assets" && method === "GET") return fulfillJson(route, 200, []);
    if (path === "/audio-assets" && method === "POST") {
      referenceAssetCreateCalls += 1;
      referenceUploadPayload = request.postDataJSON();
      const created = {
        id: "reference-upload-asset",
        ...referenceUploadPayload,
        uploaderId: "teacher-user",
        pieceVersionId: null,
        anchor: null,
        checksum: null,
        status: "DRAFT",
        retentionUntil: null,
        createdAt: "2026-12-17T12:00:00.000Z",
        assignment: { id: referenceUploadPayload.assignmentId, title: referenceAssignment.title },
        pieceVersion: null,
      };
      return fulfillJson(route, 201, created);
    }
    const fileMatch = path.match(/^\/audio-assets\/([^/]+)\/file$/);
    if (fileMatch && method === "POST") {
      referenceFileUploadCalls += 1;
      if (referenceFileShouldFail) return fulfillJson(route, 500, { error: "upload failed" });
      return fulfillJson(route, 200, { id: fileMatch[1], checksum: "sha256-reference", byteSize: wav.length });
    }
    if (["/lessons", "/pieces", "/practice-sessions", "/feedback", "/relationships", "/teacher/analysis-jobs"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    if (/^\/teacher\/students\/[^/]+\/progression$/.test(path)) return fulfillJson(route, 404, { error: "No progression" });
    return fulfillJson(route, 404, { error: `Unmocked reference upload API request: ${method} ${path}` });
  });
  await referenceUploadPage.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  const uploadAudioPanel = referenceUploadPage.locator("#lyd");
  await uploadAudioPanel.getByRole("heading", { name: "Lyd og optagelser" }).waitFor();
  await uploadAudioPanel.locator("select").first().selectOption("assignment-reference");
  await uploadAudioPanel.getByLabel("Kilde", { exact: true }).fill("Upload-test");
  await referenceUploadPage.getByLabel("Rettighedsstatus for reference-lyd", { exact: true }).selectOption("LICENSED");
  await referenceUploadPage.locator("#reference-fil").setInputFiles({ name: "reference.wav", mimeType: "audio/wav", buffer: wav });
  await uploadAudioPanel.getByRole("button", { name: "Tilknyt reference-lyd" }).click();
  await referenceUploadPage.getByText("Kunne ikke tilknytte reference-lyden.", { exact: true }).waitFor();
  assert.equal(referenceAssetCreateCalls, 1);
  assert.equal(referenceFileUploadCalls, 1);
  await uploadAudioPanel.getByRole("button", { name: "Prøv upload igen" }).waitFor();
  referenceFileShouldFail = false;
  await uploadAudioPanel.getByRole("button", { name: "Prøv upload igen" }).click();
  await referenceUploadPage.getByText("Reference-lyden er uploadet og tilknyttet lektien.", { exact: true }).waitFor();
  assert.equal(referenceAssetCreateCalls, 1);
  assert.equal(referenceFileUploadCalls, 2);
  assert.equal(await referenceUploadPage.getByText("Kunne ikke tilknytte reference-lyden.", { exact: true }).count(), 0);
  assert.deepEqual(referenceUploadPayload, {
    kind: "REFERENCE",
    assignmentId: "assignment-reference",
    format: "audio/wav",
    durationSec: 2,
    provenance: "Upload-test",
    rightsStatus: "LICENSED",
    sharingScope: "ASSIGNMENT",
  });
  const referenceUploadItem = uploadAudioPanel.locator(".goal-item").filter({ hasText: "Referencelektie" });
  await referenceUploadItem.getByText("Licenseret", { exact: true }).waitFor();
  await referenceUploadItem.getByRole("button", { name: /Afspil/ }).waitFor();
  console.log("PASS teacher retries reference audio file upload on the same asset");
  await referenceUploadPage.close();

  const calendarPage = await browser.newPage();
  calendarPage.on("pageerror", (error) => pageErrors.push(`[calendarPage] ${error.message}`));
  let calendarLessons = [{
    id: "lesson-cancel",
    relationshipId: "relationship-1",
    startsAt: "2027-01-10T10:00:00.000Z",
    endsAt: "2027-01-10T11:00:00.000Z",
    timeZone: "Europe/Copenhagen",
    status: "SCHEDULED",
    title: "Aflyst lektion",
    relationship: { id: "relationship-1", student: { id: "student-1", displayName: "Test Elev" } },
    assignments: [],
  }];
  let lessonCreatePayload = null;
  const lessonStatusPayloads = [];
  await calendarPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "teacher-user", displayName: "Test Lærer", email: "teacher@example.test", role: "TEACHER" },
        memberships: [],
        teacherOf: [{ relationshipId: "relationship-1", student: { id: "student-1", displayName: "Test Elev" } }],
        studentOf: [],
      });
    }
    if (path === "/lessons" && method === "GET") return fulfillJson(route, 200, calendarLessons);
    if (path === "/lessons" && method === "POST") {
      lessonCreatePayload = request.postDataJSON();
      const lesson = {
        id: "lesson-new",
        ...lessonCreatePayload,
        status: "SCHEDULED",
        relationship: { id: "relationship-1", student: { id: "student-1", displayName: "Test Elev" } },
        assignments: [],
      };
      calendarLessons = [...calendarLessons, lesson];
      return fulfillJson(route, 201, lesson);
    }
    const statusMatch = path.match(/^\/lessons\/([^/]+)$/);
    if (statusMatch && method === "PATCH") {
      const body = request.postDataJSON();
      lessonStatusPayloads.push({ id: statusMatch[1], ...body });
      calendarLessons = calendarLessons.map((lesson) => lesson.id === statusMatch[1] ? { ...lesson, ...body } : lesson);
      return fulfillJson(route, 200, calendarLessons.find((lesson) => lesson.id === statusMatch[1]));
    }
    if (["/pieces", "/assignments", "/practice-sessions", "/relationships", "/feedback", "/audio-assets", "/teacher/analysis-jobs"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    if (/^\/teacher\/students\/[^/]+\/progression$/.test(path)) return fulfillJson(route, 404, { error: "No progression" });
    return fulfillJson(route, 404, { error: `Unmocked calendar request: ${method} ${path}` });
  });
  await calendarPage.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  const calendarPanel = calendarPage.locator("#kalender");
  await calendarPanel.getByRole("heading", { name: "Undervisningskalender" }).waitFor();
  const cancelLesson = calendarPanel.locator(".activity-item").filter({ hasText: "Aflyst lektion" });
  await cancelLesson.getByRole("button", { name: "Aflys", exact: true }).click();
  await calendarPage.getByText("Lektionen er aflyst.", { exact: true }).waitFor();
  assert.deepEqual(lessonStatusPayloads[0], { id: "lesson-cancel", status: "CANCELLED" });
  await cancelLesson.getByRole("button", { name: "Aflys", exact: true }).waitFor({ state: "detached" });
  console.log("PASS teacher cancels a scheduled lesson through the calendar GUI");

  const dateInputs = calendarPanel.locator('input[type="datetime-local"]');
  await dateInputs.nth(0).fill("2027-02-01T10:00");
  await dateInputs.nth(1).fill("2027-02-01T11:00");
  await calendarPanel.getByPlaceholder("Fx klaverlektion – rytme og frasering").fill("Rytme og frasering");
  await calendarPanel.getByRole("button", { name: /Planlæg undervisning/ }).click();
  await calendarPage.getByText("Undervisningstiden er oprettet.", { exact: true }).waitFor();
  assert.equal(lessonCreatePayload.relationshipId, "relationship-1");
  assert.equal(lessonCreatePayload.title, "Rytme og frasering");
  assert.ok(Date.parse(lessonCreatePayload.startsAt) < Date.parse(lessonCreatePayload.endsAt));
  const newLesson = calendarPanel.locator(".activity-item").filter({ hasText: "Rytme og frasering" });
  await newLesson.waitFor();
  await newLesson.getByRole("button", { name: "Markér gennemført" }).click();
  await calendarPage.getByText("Lektionen er markeret som gennemført.", { exact: true }).waitFor();
  assert.deepEqual(lessonStatusPayloads[1], { id: "lesson-new", status: "COMPLETED" });
  await newLesson.getByRole("button", { name: "Markér gennemført" }).waitFor({ state: "detached" });
  console.log("PASS teacher creates and completes a lesson through the calendar GUI");
  await calendarPage.close();

  const homeworkPage = await browser.newPage();
  homeworkPage.on("pageerror", (error) => pageErrors.push(`[homeworkPage] ${error.message}`));
  let homeworkLesson = {
    id: "lesson-homework",
    relationshipId: "relationship-1",
    startsAt: "2027-02-03T10:00:00.000Z",
    endsAt: "2027-02-03T11:00:00.000Z",
    timeZone: "Europe/Copenhagen",
    status: "SCHEDULED",
    title: "Lektieundervisning",
    relationship: { id: "relationship-1", student: { id: "student-1", displayName: "Test Elev" } },
    assignments: [],
  };
  let homeworkAssignments = [{
    id: "assignment-existing",
    title: "Eksisterende skalaøvelse",
    instructions: null,
    dueAt: null,
    relationship: { id: "relationship-1" },
    lessonId: null,
    pieceVersion: null,
    levelGoal: null,
    passages: [],
    steps: [],
  }];
  const homeworkPieces = [{
    id: "piece-1",
    title: "Lille vals",
    composer: "Dansk komponist",
    versions: [{ id: "piece-version-1", version: 2 }],
  }];
  const homeworkCreatePayloads = [];
  let homeworkLinkPayload = null;
  await homeworkPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "teacher-user", displayName: "Test Lærer", email: "teacher@example.test", role: "TEACHER" },
        memberships: [],
        teacherOf: [{ relationshipId: "relationship-1", student: { id: "student-1", displayName: "Test Elev" } }],
        studentOf: [],
      });
    }
    if (path === "/lessons" && method === "GET") return fulfillJson(route, 200, [homeworkLesson]);
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, homeworkAssignments);
    if (path === "/pieces" && method === "GET") return fulfillJson(route, 200, homeworkPieces);
    if (path === "/assignments" && method === "POST") {
      const body = request.postDataJSON();
      homeworkCreatePayloads.push(body);
      const assignment = {
        id: "assignment-new",
        title: body.title,
        instructions: body.instructions ?? null,
        dueAt: null,
        relationship: { id: body.relationshipId },
        lessonId: body.lessonId,
        pieceVersion: null,
        levelGoal: null,
        passages: [],
        steps: body.steps ?? [],
      };
      homeworkAssignments = [...homeworkAssignments, assignment];
      homeworkLesson = { ...homeworkLesson, assignments: [...homeworkLesson.assignments, assignment] };
      return fulfillJson(route, 201, assignment);
    }
    if (path === "/assignments/assignment-existing" && method === "PATCH") {
      const body = request.postDataJSON();
      homeworkLinkPayload = body;
      const assignment = homeworkAssignments.find((item) => item.id === "assignment-existing");
      const linkedAssignment = { ...assignment, lessonId: body.lessonId };
      homeworkAssignments = homeworkAssignments.map((item) => item.id === assignment.id ? linkedAssignment : item);
      homeworkLesson = { ...homeworkLesson, assignments: [...homeworkLesson.assignments, linkedAssignment] };
      return fulfillJson(route, 200, linkedAssignment);
    }
    if (["/practice-sessions", "/relationships", "/feedback", "/audio-assets", "/teacher/analysis-jobs"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    if (/^\/teacher\/students\/[^/]+\/progression$/.test(path)) return fulfillJson(route, 404, { error: "No progression" });
    return fulfillJson(route, 404, { error: `Unmocked calendar homework request: ${method} ${path}` });
  });
  await homeworkPage.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  const teacherOverview = homeworkPage.locator("#elever");
  const teacherInbox = homeworkPage.locator("#beskeder");
  await teacherOverview.waitFor();
  await teacherInbox.waitFor();
  const overviewPosition = await teacherOverview.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
  const inboxPosition = await teacherInbox.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
  assert.ok(overviewPosition < inboxPosition, "The student overview must appear before the message inbox.");
  const secondaryTools = homeworkPage.locator(".teacher-secondary-tools");
  assert.equal(await secondaryTools.count(), 2);
  assert.equal(await secondaryTools.nth(0).evaluate((element) => element.open), false, "AI review must be collapsed by default.");
  assert.equal(await secondaryTools.nth(1).evaluate((element) => element.open), false, "Reports must be collapsed by default.");
  const homeworkPanel = homeworkPage.locator("#kalender");
  await homeworkPanel.getByRole("heading", { name: "Undervisningskalender" }).waitFor();
  const homeworkLessonPanel = homeworkPanel.locator(".activity-item").filter({ hasText: "Lektieundervisning" });
  await homeworkLessonPanel.waitFor();
  await homeworkLessonPanel.getByLabel("Stykke til lektie for Test Elev").selectOption("piece-version-1");
  await homeworkLessonPanel.getByPlaceholder("Fx Øv takt 1–8").fill("Øv takt 1–8");
  const homeworkTextareas = homeworkLessonPanel.locator("textarea");
  await homeworkTextareas.nth(0).fill("Spil langsomt og jævnt.");
  await homeworkTextareas.nth(1).fill("Højre hånd\nBegge hænder");
  await homeworkLessonPanel.getByRole("button", { name: /Opret lektie til lektionen/ }).click();
  await homeworkPage.getByText("Lektien er oprettet og knyttet til undervisningstiden.", { exact: true }).waitFor();
  assert.deepEqual(homeworkCreatePayloads[0], {
    relationshipId: "relationship-1",
    lessonId: "lesson-homework",
    pieceVersionId: "piece-version-1",
    title: "Øv takt 1–8",
    instructions: "Spil langsomt og jævnt.",
    steps: [{ title: "Højre hånd" }, { title: "Begge hænder" }],
  });
  await homeworkLessonPanel.getByText("Lektier: Øv takt 1–8", { exact: true }).waitFor();
  console.log("PASS teacher creates homework directly on a scheduled lesson through the calendar GUI");

  const assignmentWizard = homeworkPage.locator("#lektier-api");
  await assignmentWizard.getByRole("heading", { name: "Lektier og repertoire" }).waitFor();
  await assignmentWizard.getByLabel("Elev").selectOption("relationship-1");
  await assignmentWizard.getByLabel("Stykke").selectOption("piece-version-1");
  await assignmentWizard.locator('li[aria-current="step"]').getByText("1. Elev og stykke").waitFor();
  await assignmentWizard.getByRole("button", { name: "Næste" }).click();
  await assignmentWizard.locator('li[aria-current="step"]').getByText("2. Titel og mål").waitFor();
  await assignmentWizard.getByLabel("Opgavetitel").fill("Lille vals – tre trin");
  await assignmentWizard.getByRole("button", { name: "Næste" }).click();
  await assignmentWizard.locator('li[aria-current="step"]').getByText("3. Øvetrin").waitFor();
  await assignmentWizard.getByLabel("Øvetrin (valgfrit)").fill("Spil langsomt\nGentag det svære sted");
  await assignmentWizard.getByRole("button", { name: "Opret lektie" }).click();
  await homeworkPage.getByText("Lektien er gemt.", { exact: true }).waitFor();
  assert.deepEqual(homeworkCreatePayloads[1], {
    relationshipId: "relationship-1",
    pieceVersionId: "piece-version-1",
    title: "Lille vals – tre trin",
    steps: [{ title: "Spil langsomt" }, { title: "Gentag det svære sted" }],
  });
  await assignmentWizard.locator('li[aria-current="step"]').getByText("1. Elev og stykke").waitFor();
  console.log("PASS teacher creates an ordinary homework assignment in three guided steps");

  await homeworkLessonPanel.getByLabel("Vælg lektie til Test Elev").selectOption("assignment-existing");
  await homeworkLessonPanel.getByRole("button", { name: "Knyt lektie", exact: true }).click();
  await homeworkPage.getByText("Lektien er knyttet til undervisningstiden.", { exact: true }).waitFor();
  assert.deepEqual(homeworkLinkPayload, { lessonId: "lesson-homework" });
  await homeworkLessonPanel.getByText(/Lektier: .*Eksisterende skalaøvelse/).waitFor();
  console.log("PASS teacher links an existing homework to a scheduled lesson through the calendar GUI");
  await homeworkPage.close();

  const profilePage = await browser.newPage();
  profilePage.on("pageerror", (error) => pageErrors.push(`[profilePage] ${error.message}`));
  const profileAssignments = [{
    id: "assignment-1",
    title: "Øv takt 1–8",
    instructions: "Spil langsomt.",
    dueAt: null,
    relationship: { id: "relationship-1" },
    lessonId: null,
    pieceVersion: { id: "version-1", version: 1, piece: { id: "piece-1", title: "Lille vals" } },
    levelGoal: null,
    passages: [],
    steps: [{ id: "step-1", position: 1, title: "Højre hånd", instruction: null }],
  }, {
    id: "assignment-2",
    title: "Anden relation",
    instructions: null,
    dueAt: null,
    relationship: { id: "relationship-2" },
    lessonId: null,
    pieceVersion: { id: "version-2", version: 1, piece: { id: "piece-2", title: "Andet stykke" } },
    levelGoal: null,
    passages: [],
    steps: [],
  }];
  const profileSessions = [{
    id: "session-1",
    assignmentId: "assignment-1",
    studentId: "student-1",
    startedAt: "2026-12-18T10:00:00.000Z",
    endedAt: "2026-12-18T10:20:00.000Z",
    reflection: "Delt refleksion",
    reflectionShared: true,
    progress: [{ stepId: "step-1", completed: true }],
    assignment: { steps: [{ id: "step-1", position: 1, title: "Højre hånd", instruction: null }] },
  }, {
    id: "session-private-old",
    assignmentId: "assignment-2",
    studentId: "student-1",
    startedAt: "2026-12-17T10:00:00.000Z",
    endedAt: "2026-12-17T10:20:00.000Z",
    reflection: "Privat gammel refleksion",
    reflectionShared: false,
    progress: [],
    assignment: { steps: [] },
  }, {
    id: "session-other-student",
    assignmentId: "assignment-1",
    studentId: "student-2",
    startedAt: "2026-12-18T11:00:00.000Z",
    endedAt: "2026-12-18T11:20:00.000Z",
    reflection: "Anden elev refleksion",
    reflectionShared: true,
    progress: [],
    assignment: { steps: [] },
  }];
  const profileFeedback = [{
    id: "feedback-1",
    assignmentId: "assignment-1",
    content: "Flot arbejde",
    status: "SHARED",
    source: "TEACHER",
    positionSec: null,
    anchor: null,
    createdAt: "2026-12-19T10:00:00.000Z",
    assignment: { id: "assignment-1", title: "Øv takt 1–8" },
    createdBy: { id: "teacher-user", displayName: "Test Lærer" },
    audioAsset: null,
  }, {
    id: "feedback-2",
    assignmentId: "assignment-2",
    content: "Anden relations feedback",
    status: "SHARED",
    source: "TEACHER",
    positionSec: null,
    anchor: null,
    createdAt: "2026-12-19T11:00:00.000Z",
    assignment: { id: "assignment-2", title: "Anden relation" },
    createdBy: { id: "teacher-user", displayName: "Test Lærer" },
    audioAsset: null,
  }];
  const profileProgression = {
    id: "progression-1",
    currentLevelId: "level-2",
    targetLevelId: "level-4",
    currentLevel: {
      number: 2,
      title: "Begynder",
      areas: [{ id: "area-1", title: "Rytme", goals: [{ id: "goal-1", title: "Spil jævnt", description: "Hold et jævnt tempo" }] }],
    },
    targetLevel: { number: 4, title: "Øvet", areas: [] },
    areaProgress: [{
      id: "progress-1",
      status: "IN_PROGRESS",
      updatedAt: "2026-12-18T10:00:00.000Z",
      area: { id: "area-1", title: "Rytme" },
      goal: { id: "goal-1", title: "Spil jævnt", description: "Hold et jævnt tempo", area: { id: "area-1", title: "Rytme" } },
    }],
    history: [{
      id: "decision-1",
      decision: "ADVANCE_LEVEL",
      approvedStatus: null,
      createdAt: "2026-12-18T10:00:00.000Z",
      goal: null,
      fromLevel: { number: 2, title: "Begynder" },
      toLevel: { number: 4, title: "Øvet" },
    }],
  };
  let accessGrantRequests = 0;
  await profilePage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "teacher-user", displayName: "Test Lærer", email: "teacher@example.test", role: "TEACHER" },
        memberships: [],
        teacherOf: [{ relationshipId: "relationship-1", student: { id: "student-1", displayName: "Alma Jensen" } }],
        studentOf: [],
      });
    }
    if (path === "/access-grants" && method === "GET") {
      accessGrantRequests += 1;
      return accessGrantRequests === 1
        ? fulfillJson(route, 503, { error: "Temporary access status failure" })
        : fulfillJson(route, 200, []);
    }
    if (path === "/teacher/students/student-1/progression" && method === "GET") return fulfillJson(route, 200, { progression: profileProgression });
    if (path === "/teacher/students/student-1/notes" && method === "GET") return fulfillJson(route, 200, []);
    if (path === "/teacher/students/student-1/journal" && method === "GET") return fulfillJson(route, 200, []);
    if (path === "/assignments" && method === "GET") return fulfillJson(route, 200, profileAssignments);
    if (path === "/practice-sessions" && method === "GET") return fulfillJson(route, 200, profileSessions);
    if (path === "/feedback" && method === "GET") return fulfillJson(route, 200, profileFeedback);
    if (path === "/teacher/reports/progress" && method === "GET") return fulfillJson(route, 200, { generatedAt: "2026-12-20T12:00:00.000Z", rows: [] });
    if (["/lessons", "/pieces", "/relationships", "/audio-assets", "/teacher/analysis-jobs"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    if (path === "/levels" && method === "GET") return fulfillJson(route, 200, { levels: [] });
    return fulfillJson(route, 404, { error: `Unmocked profile request: ${method} ${path}` });
  });
  await profilePage.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  await profilePage.getByRole("button", { name: "Vis profil", exact: true }).click();
  const studentProfile = profilePage.getByLabel("Elevprofil: Alma Jensen");
  await studentProfile.getByRole("heading", { name: "Alma Jensen", exact: true }).waitFor();
  const accessGrantError = studentProfile.getByRole("alert").filter({ hasText: "Status for adgang til tidligere historik kunne ikke hentes." });
  await accessGrantError.waitFor();
  await accessGrantError.getByRole("button", { name: "Prøv igen", exact: true }).click();
  await accessGrantError.waitFor({ state: "detached" });
  assert.equal(accessGrantRequests, 2, "The access-grant retry must issue a second API request.");
  await studentProfile.getByText("2 · Begynder", { exact: true }).waitFor();
  await studentProfile.getByText("4 · Øvet", { exact: true }).waitFor();
  await studentProfile.getByText(/Spil jævnt/).first().waitFor();
  await studentProfile.getByText("I gang", { exact: true }).first().waitFor();
  await studentProfile.locator(".goal-item").filter({ hasText: "Lektier" }).getByText("1", { exact: true }).waitFor();
  await studentProfile.locator(".goal-item").filter({ hasText: "Øvesessioner" }).getByText("1", { exact: true }).waitFor();
  await studentProfile.getByText("Øv takt 1–8", { exact: true }).first().waitFor();
  await studentProfile.getByText(/20 min\..*1 af 1 trin gennemført/).first().waitFor();
  await studentProfile.getByText(/Elevens delte refleksion:/).waitFor();
  await studentProfile.getByText("Niveau 2 → 4: Øvet", { exact: true }).waitFor();
  await studentProfile.getByText(/Flot arbejde/).waitFor();
  await studentProfile.getByText("3 hændelser", { exact: true }).waitFor();
  assert.equal(await studentProfile.getByText("Anden relation", { exact: true }).count(), 0);
  assert.equal(await studentProfile.getByText(/Privat gammel refleksion/).count(), 0);
  assert.equal(await studentProfile.getByText(/Anden elev refleksion/).count(), 0);
  assert.equal(await studentProfile.getByText(/Anden relations feedback/).count(), 0);
  console.log("PASS teacher opens a complete student profile with only the selected relationship data");
  const historyList = studentProfile.locator(".activity-list").first();
  await studentProfile.getByRole("button", { name: "Feedback", exact: true }).click();
  await historyList.getByText("Lærerfeedback", { exact: true }).waitFor();
  await studentProfile.getByText("1 hændelse", { exact: true }).waitFor();
  assert.equal(await historyList.getByText("Niveau 2 → 4: Øvet", { exact: true }).count(), 0);
  assert.equal(await historyList.getByText("Øv takt 1–8", { exact: true }).count(), 0);
  await studentProfile.getByRole("button", { name: "Journal", exact: true }).click();
  await studentProfile.getByText("Ingen hændelser matcher filteret.", { exact: true }).waitFor();
  await studentProfile.getByText("0 hændelser", { exact: true }).waitFor();
  assert.equal(await historyList.count(), 0);
  await studentProfile.getByRole("button", { name: "Alle", exact: true }).click();
  await historyList.getByText("Lærerfeedback", { exact: true }).waitFor();
  await studentProfile.getByText("3 hændelser", { exact: true }).waitFor();
  console.log("PASS teacher filters student history and sees an honest empty filter state");
  const feedbackFilter = studentProfile.getByRole("button", { name: "Feedback", exact: true });
  await feedbackFilter.focus();
  await profilePage.keyboard.press("Enter");
  await historyList.getByText("Lærerfeedback", { exact: true }).waitFor();
  assert.equal(await feedbackFilter.getAttribute("aria-pressed"), "true");
  await studentProfile.getByRole("button", { name: "Alle", exact: true }).click();
  await historyList.getByText("Lærerfeedback", { exact: true }).waitFor();
  await studentProfile.getByText("3 hændelser", { exact: true }).waitFor();
  assert.equal(await studentProfile.getByRole("button", { name: "Alle", exact: true }).getAttribute("aria-pressed"), "true");
  console.log("PASS teacher history filters support keyboard operation");
  await assertResponsiveAndKeyboard(profilePage, "Teacher student profile history filters", pageErrors);
  await studentProfile.getByRole("button", { name: "Luk profil" }).click();
  await studentProfile.waitFor({ state: "detached" });
  await profilePage.close();

  const reportsPage = await browser.newPage();
  reportsPage.on("pageerror", (error) => pageErrors.push(`[reportsPage] ${error.message}`));
  let reportRows = [{
    student: { id: "student-1", displayName: "Alma Jensen", email: "alma@example.test" },
    currentLevel: { number: 2, title: "Begynder" },
    targetLevel: { number: 4, title: "Øvet" },
    assignmentCount: 3,
    practiceSessionCount: 5,
    completedPracticeSessionCount: 4,
    feedbackCount: 2,
    lastPracticeAt: "2026-12-20T10:00:00.000Z",
  }];
  let reportLoadFailed = false;
  let reportExportFailed = false;
  await reportsPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "teacher-user", displayName: "Test Lærer", email: "teacher@example.test", role: "TEACHER" },
        memberships: [],
        teacherOf: [{ relationshipId: "relationship-1", student: { id: "student-1", displayName: "Test Elev" } }],
        studentOf: [],
      });
    }
    if (path === "/teacher/reports/progress" && method === "GET") {
      if (reportLoadFailed) return fulfillJson(route, 500, { error: "report unavailable" });
      return fulfillJson(route, 200, { generatedAt: "2026-12-20T12:00:00.000Z", rows: reportRows });
    }
    if (path === "/teacher/reports/progress.csv" && method === "GET") {
      if (reportExportFailed) return fulfillJson(route, 500, { error: "export unavailable" });
      return route.fulfill({
        status: 200,
        contentType: "text/csv; charset=utf-8",
        body: "elev,e-mail\n\"Alma Jensen\",\"alma@example.test\"\n",
      });
    }
    if (["/lessons", "/pieces", "/assignments", "/practice-sessions", "/relationships", "/feedback", "/audio-assets", "/teacher/analysis-jobs"].includes(path) && method === "GET") {
      return fulfillJson(route, 200, []);
    }
    if (path === "/levels" && method === "GET") return fulfillJson(route, 200, { levels: [] });
    if (/^\/teacher\/students\/[^/]+\/progression$/.test(path)) return fulfillJson(route, 404, { error: "No progression" });
    return fulfillJson(route, 404, { error: `Unmocked report request: ${method} ${path}` });
  });
  await reportsPage.goto(`${baseUrl}/teacher`, { waitUntil: "networkidle" });
  const reportsPanel = reportsPage.locator("#rapporter");
  await reportsPanel.locator("summary").click();
  await reportsPanel.getByRole("heading", { name: "Rapporter og eksport" }).waitFor();
  await reportsPanel.getByRole("table", { name: "Elevrapport" }).waitFor();
  await reportsPanel.getByText("Alma Jensen", { exact: true }).waitFor();
  await reportsPanel.getByText("Niveau 2 → 4 · 3 lektier · 5 øvesessioner", { exact: true }).waitFor();
  const reportDownloadEvent = reportsPage.waitForEvent("download");
  await reportsPanel.getByRole("button", { name: "Eksportér CSV" }).click();
  const reportDownload = await reportDownloadEvent;
  assert.equal(reportDownload.suggestedFilename(), "pil-elevrapport.csv");
  console.log("PASS teacher views the progress report and downloads CSV through the GUI");

  reportExportFailed = true;
  await reportsPanel.getByRole("button", { name: "Eksportér CSV" }).click();
  await reportsPage.getByText("Rapporten kunne ikke eksporteres.", { exact: true }).waitFor();
  console.log("PASS teacher sees an honest report export error");

  reportRows = [];
  reportExportFailed = false;
  await reportsPage.reload({ waitUntil: "networkidle" });
  await reportsPanel.locator("summary").click();
  await reportsPage.getByText("Ingen aktive elever at rapportere på.", { exact: true }).waitFor();
  console.log("PASS teacher report shows its empty state");

  reportLoadFailed = true;
  await reportsPage.reload({ waitUntil: "networkidle" });
  await reportsPanel.locator("summary").click();
  await reportsPage.getByText("Kunne ikke hente rapporten.", { exact: true }).waitFor();
  assert.equal(await reportsPage.getByText("Ingen aktive elever at rapportere på.", { exact: true }).count(), 0);
  console.log("PASS teacher report load error does not show a false empty state");
  await reportsPage.close();

  const adminPage = await browser.newPage();
  adminPage.on("pageerror", (error) => pageErrors.push(`[adminPage] ${error.message}`));
  let operationsCalls = 0;
  await adminPage.route("**/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      user: { id: "pil-admin", displayName: "PIL Admin", email: "pil-admin@example.test", role: "PIL_ADMIN" },
      memberships: [], teacherOf: [], studentOf: [],
    }),
  }));
  await adminPage.route("**/admin/audit*", (route) => {
    // Match only the API request; the same path is also the Next.js page URL.
    if (!new URL(route.request().url()).searchParams.has("limit")) return route.continue();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        generatedAt: "2026-12-17T12:05:00.000Z",
        events: [{
          id: "audit-event-1",
          action: "teacher_lesson_record.created",
          resource: "TeacherLessonRecord",
          resourceId: "journal-record-1",
          occurredAt: "2026-12-17T12:00:00.000Z",
          actor: { displayName: "Test Lærer", email: "laerer@example.test" },
        }, {
          id: "audit-event-2",
          action: "admin.user.disabled",
          resource: "User",
          resourceId: "user-1",
          occurredAt: "2026-12-17T11:00:00.000Z",
          actor: null,
        }, {
          id: "audit-event-3",
          action: "platform_profile.updated",
          resource: "PlatformProfile",
          resourceId: "1",
          occurredAt: "2026-12-17T10:00:00.000Z",
          actor: { displayName: "PIL Admin", email: "pil-admin@example.test" },
        }, {
          id: "audit-event-4",
          action: "admin.mail.config.updated",
          resource: "MailServerConfig",
          resourceId: "global",
          occurredAt: "2026-12-17T09:00:00.000Z",
          actor: { displayName: "PIL Admin", email: "pil-admin@example.test" },
        }, {
          id: "audit-event-5",
          action: "admin.mail.server.verified",
          resource: "MailServerConfig",
          resourceId: "global",
          occurredAt: "2026-12-17T08:00:00.000Z",
          actor: { displayName: "PIL Admin", email: "pil-admin@example.test" },
        }, {
          id: "audit-event-6",
          action: "admin.mail.test.sent",
          resource: "MailServerConfig",
          resourceId: "global",
          occurredAt: "2026-12-17T07:00:00.000Z",
          actor: { displayName: "PIL Admin", email: "pil-admin@example.test" },
        }, {
          id: "audit-event-7",
          action: "admin.mail.template.updated",
          resource: "EmailTemplate",
          resourceId: "template-1",
          occurredAt: "2026-12-17T06:00:00.000Z",
          actor: { displayName: "PIL Admin", email: "pil-admin@example.test" },
        }, {
          id: "audit-event-8",
          action: "admin.mail.template.test.sent",
          resource: "EmailTemplate",
          resourceId: "magic_link",
          occurredAt: "2026-12-17T05:00:00.000Z",
          actor: { displayName: "PIL Admin", email: "pil-admin@example.test" },
        }],
      }),
    });
  });
  await adminPage.route("**/admin/operations", (route) => {
    if (route.request().resourceType() === "document") return route.continue();
    operationsCalls += 1;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        generatedAt: "2026-12-17T12:00:00.000Z",
        workers: [
          { service: "muse-worker", status: "healthy" },
          { service: "retention-worker", status: "not-configured" },
          { service: "invitation-mailer", status: "healthy" },
          { service: "organization-invitation-mailer", status: "unhealthy" },
        ],
        analysis: { pending: 3, running: 1, completed: 8, failed: 1, expiredLeases: 0 },
        invitationMail: { pending: 2, processing: 0, sent: 7, failed: 0, deadLetters: 0, expiredLeases: 0 },
        organizationInvitationMail: { pending: 1, processing: 1, sent: 4, failed: 2, deadLetters: 1, expiredLeases: 0 },
      }),
    });
  });
  await adminPage.route("**/admin/users*", (route) => {
    if (!new URL(route.request().url()).searchParams.has("page")) return route.continue();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ users: [], total: 0, page: 1, pageSize: 50 }),
    });
  });
  await adminPage.route("**/admin/organizations*", (route) => {
    if (!new URL(route.request().url()).searchParams.has("page")) return route.continue();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ organizations: [], total: 0, page: 1, pageSize: 50 }),
    });
  });
  await adminPage.route("**/admin/mail", (route) => {
    if (route.request().resourceType() === "document") return route.continue();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ config: null, templates: [] }),
    });
  });
  await adminPage.goto(`${baseUrl}/admin`, { waitUntil: "networkidle" });
  await adminPage.getByRole("heading", { name: "Platformsoverblik" }).waitFor();
  await adminPage.getByRole("button", { name: /Notifikationer/ }).waitFor();
  console.log("PASS PIL admin portal exposes the shared notification center");
  await assertResponsiveAndKeyboard(adminPage, "PIL administrator portal", pageErrors);
  assert.equal(await adminPage.getByRole("link", { name: "Overblik" }).getAttribute("aria-current"), "page");
  await adminPage.getByRole("heading", { name: "Systemstatus" }).waitFor();
  await adminPage.getByText("Kræver opmærksomhed", { exact: true }).waitFor();
  await adminPage.getByText("Fejlede job og mails").waitFor();
  await adminPage.getByRole("link", { name: "Brugere", exact: true }).waitFor();
  await adminPage.getByRole("link", { name: "E-mail", exact: true }).waitFor();
  await adminPage.getByRole("link", { name: "Driftsstatus", exact: true }).waitFor();
  await adminPage.getByRole("link", { name: "Retention", exact: true }).first().waitFor();
  await adminPage.getByRole("link", { name: /Undervisningsrelationer/ }).waitFor();
  const refreshResponse = adminPage.waitForResponse((response) =>
    response.url().includes("/admin/operations") && response.request().method() === "GET",
  );
  await adminPage.getByRole("button", { name: "Opdatér status" }).click();
  await refreshResponse;
  assert.equal(operationsCalls, 2, "The dashboard refresh button must reload the operations snapshot.");
  console.log("PASS PIL administrator landing page shows operational status and links to all admin areas");

  await adminPage.getByRole("link", { name: "Auditlog", exact: true }).first().click();
  await adminPage.getByRole("heading", { name: "Platformens auditlog" }).waitFor();
  await assertNoHorizontalOverflow(adminPage, "Admin audit log");
  await adminPage.getByRole("cell", { name: "Undervisning registreret", exact: true }).waitFor();
  await adminPage.getByRole("row").filter({ hasText: "Test Lærer" }).waitFor();
  await adminPage.getByText("TeacherLessonRecord", { exact: true }).waitFor();
  assert.equal(await adminPage.getByText("privateContent", { exact: true }).count(), 0, "Audit view must not expose event metadata.");
  assert.equal(await adminPage.locator("tbody tr").count(), 8);
  await adminPage.getByLabel("Søg i auditloggen").fill("System");
  await adminPage.getByRole("row").filter({ hasText: "System" }).waitFor();
  assert.equal(await adminPage.locator("tbody tr").count(), 1);
  await adminPage.getByLabel("Søg i auditloggen").fill("no-match");
  await adminPage.getByText("Ingen hændelser matcher søgningen og filtrene.").waitFor();
  await adminPage.getByLabel("Søg i auditloggen").fill("");
  await adminPage.getByLabel("Filtrér efter hændelse").selectOption("admin.user.disabled");
  await adminPage.getByRole("row").filter({ hasText: "Brugerkonto deaktiveret" }).waitFor();
  assert.equal(await adminPage.locator("tbody tr").count(), 1);
  console.log("PASS PIL administrator can inspect, search and filter the redacted platform audit log");

  for (const [action, label] of [
    ["platform_profile.updated", "Virksomhedsprofil opdateret"],
    ["admin.mail.config.updated", "Mailserverindstillinger opdateret"],
    ["admin.mail.server.verified", "Mailserver verificeret"],
    ["admin.mail.test.sent", "Testmail sendt"],
    ["admin.mail.template.updated", "Mailskabelon opdateret"],
    ["admin.mail.template.test.sent", "Skabelontestmail sendt"],
  ]) {
    await adminPage.getByLabel("Filtrér efter hændelse").selectOption(action);
    await adminPage.getByRole("cell", { name: label, exact: true }).waitFor();
    assert.equal(await adminPage.locator("tbody tr").count(), 1);
  }
  await adminPage.getByLabel("Filtrér efter hændelse").selectOption("ALL");
  await adminPage.getByLabel("Søg i auditloggen").fill("Mailserverindstillinger");
  await adminPage.getByRole("cell", { name: "Mailserverindstillinger opdateret", exact: true }).waitFor();
  assert.equal(await adminPage.locator("tbody tr").count(), 1);
  console.log("PASS PIL administrator sees Danish labels for mail and platform profile audit events");

  for (const [path, heading] of [
    ["/admin/users", "Brugeradministration"],
    ["/admin/organizations", "Organisationsadministration"],
    ["/admin/mail", "Mailadministration"],
    ["/admin/operations", "Driftsstatus"],
    ["/admin/audit", "Platformens auditlog"],
  ]) {
    await adminPage.goto(`${baseUrl}${path}`, { waitUntil: "networkidle" });
    await adminPage.getByRole("heading", { name: heading }).waitFor();
    const backLink = adminPage.getByRole("link", { name: "Tilbage til PIL-admin" });
    assert.equal(await backLink.getAttribute("href"), "/admin");
  }
  await adminPage.getByRole("link", { name: "Tilbage til PIL-admin" }).click();
  await adminPage.getByRole("heading", { name: "Platformsoverblik" }).waitFor();
  console.log("PASS PIL admin subpages link back to the admin dashboard");

  const retentionPage = await browser.newPage();
  retentionPage.on("pageerror", (error) => pageErrors.push(`[retentionPage] ${error.message}`));
  let retentionShouldFail = false;
  let retentionJobs = [{
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
    status: "PENDING",
    attempts: 2,
    nextAttemptAt: "2026-12-30T10:00:00.000Z",
    leaseUntil: null,
    completedAt: null,
    createdAt: "2026-12-29T09:00:00.000Z",
    updatedAt: "2026-12-29T09:30:00.000Z",
    storageKey: "private-storage-key",
    lastError: "private error",
  }, {
    id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
    status: "COMPLETED",
    attempts: 1,
    nextAttemptAt: "2026-12-29T09:00:00.000Z",
    leaseUntil: null,
    completedAt: "2026-12-29T09:45:00.000Z",
    createdAt: "2026-12-29T09:00:00.000Z",
    updatedAt: "2026-12-29T09:45:00.000Z",
    storageKey: "another-private-key",
    lastError: null,
  }];
  await retentionPage.route("**/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      user: { id: "pil-admin", displayName: "PIL Admin", email: "pil-admin@example.test", role: "PIL_ADMIN" },
      memberships: [], teacherOf: [], studentOf: [],
    }),
  }));
  await retentionPage.route("**/admin/retention", (route) => {
    if (route.request().resourceType() === "document") return route.continue();
    if (retentionShouldFail) return fulfillJson(route, 500, { error: "Simuleret retentionfejl" });
    return fulfillJson(route, 200, {
      generatedAt: "2026-12-29T10:00:00.000Z",
      jobs: retentionJobs,
    });
  });
  await retentionPage.goto(`${baseUrl}/admin/retention`, { waitUntil: "networkidle" });
  await retentionPage.getByRole("heading", { name: "Retention og sletning" }).waitFor();
  await assertNoHorizontalOverflow(retentionPage, "Admin retention");
  await retentionPage.locator("tbody tr").filter({ hasText: "Planlagt" }).waitFor();
  await retentionPage.locator("tbody tr").filter({ hasText: "Gennemført" }).waitFor();
  assert.equal(await retentionPage.getByText("private-storage-key", { exact: true }).count(), 0);
  assert.equal(await retentionPage.getByText("private error", { exact: true }).count(), 0);
  assert.equal(await retentionPage.getByRole("link", { name: "Tilbage til PIL-admin" }).getAttribute("href"), "/admin");
  console.log("PASS admin sees scheduled and completed retention jobs without storage keys");

  retentionJobs = [];
  await retentionPage.reload({ waitUntil: "networkidle" });
  await retentionPage.getByText("Der er endnu ingen sletningsjob.", { exact: true }).waitFor();
  console.log("PASS retention shows an empty state");

  retentionShouldFail = true;
  await retentionPage.reload({ waitUntil: "networkidle" });
  await retentionPage.getByText("Retentionjobbene kunne ikke hentes. Kontrollér API-forbindelsen.", { exact: true }).waitFor();
  assert.equal(await retentionPage.getByText("Der er endnu ingen sletningsjob.", { exact: true }).count(), 0);
  console.log("PASS retention load error does not show a false empty state");
  await retentionPage.close();

  const operationsPage = await browser.newPage();
  operationsPage.on("pageerror", (error) => pageErrors.push(`[operationsPage] ${error.message}`));
  let operationsShouldFail = false;
  let operationsSnapshot = {
    generatedAt: "2026-12-28T01:00:00.000Z",
    workers: [
      { service: "muse-worker", status: "healthy" },
      { service: "retention-worker", status: "unhealthy" },
      { service: "invitation-mailer", status: "healthy" },
      { service: "organization-invitation-mailer", status: "not-configured" },
    ],
    analysis: {
      pending: 3, running: 2, completed: 8, failed: 1, expiredLeases: 4,
      oldestPendingAgeSeconds: 900,
      latestFailure: { at: "2026-12-27T23:00:00.000Z", attempts: 3 },
    },
    invitationMail: {
      pending: 5, processing: 6, sent: 7, failed: 3, deadLetters: 2,
      retryScheduled: 4, expiredLeases: 1, oldestPendingAgeSeconds: 7200,
    },
    organizationInvitationMail: {
      pending: 8, processing: 9, sent: 10, failed: 11, deadLetters: 12,
      retryScheduled: 13, expiredLeases: 14, oldestPendingAgeSeconds: 60,
    },
    recentAnalysisJobs: [
      {
        id: "11111111-failed", status: "FAILED", engineName: "muse", engineVersion: "1.2.0",
        attempts: 3, leaseUntil: null, createdAt: "2026-12-27T22:00:00.000Z", updatedAt: "2026-12-27T23:00:00.000Z",
        audio: { kind: "REFERENCE", format: "WAV", durationSec: 12, retentionUntil: "2027-01-15T00:00:00.000Z" },
      },
      {
        id: "22222222-running", status: "RUNNING", engineName: null, engineVersion: null,
        attempts: 1, leaseUntil: "2026-12-17T11:00:00.000Z", createdAt: "2026-12-27T21:00:00.000Z", updatedAt: "2026-12-27T21:05:00.000Z",
        audio: null,
      },
      {
        id: "33333333-done", status: "COMPLETED", engineName: "muse", engineVersion: null,
        attempts: 1, leaseUntil: null, createdAt: "2026-12-27T20:00:00.000Z", updatedAt: "2026-12-27T20:10:00.000Z",
        audio: { kind: "STUDENT", format: "MP3", durationSec: null, retentionUntil: null },
      },
    ],
  };
  await operationsPage.route("**/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      user: { id: "pil-admin", displayName: "PIL Admin", email: "pil-admin@example.test", role: "PIL_ADMIN" },
      memberships: [], teacherOf: [], studentOf: [],
    }),
  }));
  await operationsPage.route("**/admin/operations", (route) => {
    if (route.request().resourceType() === "document") return route.continue();
    if (operationsShouldFail) return fulfillJson(route, 500, { error: "Simuleret driftsfejl" });
    return fulfillJson(route, 200, operationsSnapshot);
  });
  await operationsPage.goto(`${baseUrl}/admin/operations`, { waitUntil: "networkidle" });
  await operationsPage.getByRole("heading", { name: "Driftsstatus" }).waitFor();
  await assertNoHorizontalOverflow(operationsPage, "Admin operations");
  assert.equal(await operationsPage.getByText("Sund", { exact: true }).count(), 2);
  assert.equal(await operationsPage.getByText("Ikke tilgængelig", { exact: true }).count(), 1);
  assert.equal(await operationsPage.getByText("Ikke konfigureret", { exact: true }).count(), 1);
  const analysisQueuePanel = operationsPage.locator("section").filter({ hasText: "Muse-analyse" });
  const invitationQueuePanel = operationsPage.locator("section").filter({ hasText: "Undervisningsinvitationer" });
  const organizationQueuePanel = operationsPage.locator("section").filter({ hasText: "Organisationsinvitationer" });
  const analysisText = await analysisQueuePanel.innerText();
  for (const pattern of [/Afventer\s*3/, /Kører\s*2/, /Fuldført\s*8/, /Fejlet\s*1/, /Dead letters\s*0/, /Udløbne leases\s*4/, /Ældste ventende:\s*15 min\./]) {
    assert.match(analysisText, pattern);
  }
  const invitationText = await invitationQueuePanel.innerText();
  for (const pattern of [/Afventer\s*5/, /Behandles\s*6/, /Sendt\s*7/, /Fejlet\s*3/, /Dead letters\s*2/, /Udløbne leases\s*1/, /Ældste ventende:\s*2 timer/, /Retry planlagt:\s*4/]) {
    assert.match(invitationText, pattern);
  }
  const organizationText = await organizationQueuePanel.innerText();
  for (const pattern of [/Afventer\s*8/, /Behandles\s*9/, /Sendt\s*10/, /Fejlet\s*11/, /Dead letters\s*12/, /Udløbne leases\s*14/, /Retry planlagt:\s*13/, /Ældste ventende:\s*1 min\./]) {
    assert.match(organizationText, pattern);
  }
  const failedJobRow = operationsPage.getByRole("row").filter({ hasText: "11111111" });
  await failedJobRow.waitFor();
  assert.match(await failedJobRow.innerText(), /Fejlet/);
  assert.match(await failedJobRow.innerText(), /muse · 1\.2\.0/);
  assert.match(await failedJobRow.innerText(), /REFERENCE · WAV · 12s/);
  assert.match(await failedJobRow.innerText(), /Sletning:/);
  const runningJobRow = operationsPage.getByRole("row").filter({ hasText: "22222222" });
  assert.match(await runningJobRow.innerText(), /Kører · lease udløbet/);
  assert.match(await runningJobRow.innerText(), /Lyd ikke tilgængelig/);
  const doneJobRow = operationsPage.getByRole("row").filter({ hasText: "33333333" });
  assert.match(await doneJobRow.innerText(), /Fuldført/);
  assert.match(await doneJobRow.innerText(), /Ingen aktiv lease/);
  assert.match(await doneJobRow.innerText(), /STUDENT · MP3/);
  await operationsPage.getByText(/Seneste fejlede analysejob:/).waitFor();
  await operationsPage.getByText(/Listen viser tekniske jobmetadata/).waitFor();
  assert.equal(await operationsPage.getByText("pil-admin@example.test", { exact: true }).count(), 0);
  console.log("PASS PIL administrator can inspect read-only operations queues, workers and recent jobs");

  operationsSnapshot = { ...operationsSnapshot, analysis: { ...operationsSnapshot.analysis, pending: 7 } };
  const operationsRefresh = operationsPage.waitForResponse((response) =>
    response.url().includes("/admin/operations") && response.request().method() === "GET",
  );
  await operationsPage.getByRole("button", { name: "Opdatér status" }).click();
  await operationsRefresh;
  await analysisQueuePanel.getByText("7", { exact: true }).waitFor();
  console.log("PASS operations refresh reloads the monitoring snapshot");

  operationsSnapshot = { ...operationsSnapshot, recentAnalysisJobs: [] };
  await operationsPage.reload({ waitUntil: "networkidle" });
  await operationsPage.getByText("Der er endnu ingen analysejob.").waitFor();
  console.log("PASS operations recent jobs empty state");

  operationsShouldFail = true;
  await operationsPage.reload({ waitUntil: "networkidle" });
  await operationsPage.getByText("Driftsstatus kunne ikke hentes. Kontrollér API-forbindelsen.", { exact: true }).waitFor();
  assert.equal(await operationsPage.getByRole("heading", { name: "Workerstatus" }).count(), 0);
  console.log("PASS operations load error does not show false metrics");
  await operationsPage.close();

  const mailPage = await browser.newPage();
  mailPage.on("pageerror", (error) => pageErrors.push(`[mailPage] ${error.message}`));
  let mailShouldFail = false;
  let mailConfigPayload = null;
  let mailTemplatePayload = null;
  const mailConfig = {
    host: "smtp.example.com", port: 587, secure: false, username: "pil-mailer",
    passwordConfigured: true, fromEmail: "no-reply@example.com",
    enabled: true, updatedAt: "2026-12-20T10:00:00.000Z",
  };
  const magicLinkTemplate = {
    id: "tpl-magic-link", key: "magic_link", locale: "da-DK",
    subject: "Dit login-link til PIL", textBody: "Hej!\n\nDit login-link: {{link}}\n",
    htmlBody: null, version: 3, updatedAt: "2026-12-20T10:00:00.000Z",
  };
  const invitationTemplate = {
    id: "tpl-invitation", key: "invitation", locale: "da-DK",
    subject: "Du er inviteret til PIL", textBody: "Hej {{teacherName}}!\n\nLog ind: {{loginUrl}}\n",
    htmlBody: null, version: 2, updatedAt: "2026-12-20T10:00:00.000Z",
  };
  await mailPage.route("**/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      user: { id: "pil-admin", displayName: "PIL Admin", email: "pil-admin@example.test", role: "PIL_ADMIN" },
      memberships: [], teacherOf: [], studentOf: [],
    }),
  }));
  await mailPage.route("**/admin/mail", (route) => {
    if (route.request().resourceType() === "document") return route.continue();
    if (mailShouldFail) return fulfillJson(route, 500, { error: "Simuleret mailfejl" });
    return fulfillJson(route, 200, { config: mailConfig, templates: [magicLinkTemplate, invitationTemplate] });
  });
  await mailPage.route("**/admin/mail/config", async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    mailConfigPayload = route.request().postDataJSON();
    return fulfillJson(route, 200, { ...mailConfig, ...mailConfigPayload, passwordConfigured: true });
  });
  await mailPage.route("**/admin/mail/verify", (route) => fulfillJson(route, 200, { verified: true }));
  await mailPage.route("**/admin/mail/test", (route) => fulfillJson(route, 200, { accepted: true }));
  await mailPage.route("**/admin/mail/templates/*/revisions", (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const key = new URL(route.request().url()).pathname.split("/").slice(-2, -1)[0];
    return fulfillJson(route, 200, {
      revisions: key === "magic_link" ? [{
        id: "revision-1", version: 2, subject: "Gammel emne", textBody: "Gammel tekst {{link}}",
        htmlBody: null, createdAt: "2026-12-01T10:00:00.000Z",
      }] : [],
    });
  });
  await mailPage.route("**/admin/mail/templates/*/test", (route) => fulfillJson(route, 200, { accepted: true }));
  await mailPage.route("**/admin/mail/templates/*", async (route) => {
    const request = route.request();
    if (request.method() !== "PUT") return route.continue();
    mailTemplatePayload = request.postDataJSON();
    const key = new URL(request.url()).pathname.split("/").pop();
    return fulfillJson(route, 200, {
      id: key === "magic_link" ? "tpl-magic-link" : "tpl-invitation", key, locale: "da-DK",
      subject: mailTemplatePayload.subject, textBody: mailTemplatePayload.textBody,
      htmlBody: mailTemplatePayload.htmlBody, version: 4, updatedAt: "2026-12-28T02:00:00.000Z",
    });
  });
  await mailPage.goto(`${baseUrl}/admin/mail`, { waitUntil: "networkidle" });
  await mailPage.getByRole("heading", { name: "Mailadministration" }).waitFor();
  await assertNoHorizontalOverflow(mailPage, "Admin mail");
  assert.equal(await mailPage.getByLabel("SMTP-vært", { exact: true }).inputValue(), "smtp.example.com");
  assert.equal(await mailPage.getByLabel("Port", { exact: true }).inputValue(), "587");
  assert.equal(await mailPage.getByLabel("SMTP-brugernavn", { exact: true }).inputValue(), "pil-mailer");
  assert.equal(await mailPage.getByLabel("Teknisk afsenderadresse", { exact: true }).inputValue(), "no-reply@example.com");
  assert.equal(await mailPage.getByLabel("Afsendernavn", { exact: true }).count(), 0);
  await mailPage.getByText("AKTIVERET", { exact: true }).waitFor();
  await mailPage.getByPlaceholder("Adgangskode gemt – udfyld kun ved ændring").waitFor();
  assert.equal(await mailPage.getByLabel("Emne", { exact: true }).inputValue(), "Dit login-link til PIL");
  await mailPage.locator("pre", { hasText: "https://pil.example/login?preview=1" }).waitFor();
  await mailPage.getByText(/Version 2 .*Gammel emne/).waitFor();
  console.log("PASS PIL administrator sees mail server config, template preview and revisions");

  await mailPage.getByRole("button", { name: "Test forbindelse" }).click();
  await mailPage.getByText("Forbindelsen til mailserveren er verificeret.", { exact: true }).waitFor();
  await mailPage.getByRole("button", { name: "Send testmail til mig" }).click();
  await mailPage.getByText("Mailserveren har accepteret testmailen til din administratoradresse.", { exact: true }).waitFor();
  console.log("PASS PIL administrator can verify the mail server and send a test mail");

  await mailPage.getByLabel("Teknisk afsenderadresse", { exact: true }).fill("system@example.com");
  await mailPage.getByRole("button", { name: "Gem mailserver" }).click();
  await mailPage.getByText("Mailserverindstillingerne er gemt.", { exact: true }).waitFor();
  assert.deepEqual(mailConfigPayload, {
    host: "smtp.example.com", port: 587, secure: false, username: "pil-mailer",
    fromEmail: "system@example.com", enabled: true,
  });
  console.log("PASS PIL administrator saves mail server settings without exposing the password");

  await mailPage.getByRole("button", { name: "Indlæs i editor" }).click();
  assert.equal(await mailPage.getByLabel("Emne", { exact: true }).inputValue(), "Gammel emne");
  await mailPage.getByRole("button", { name: "Gem ny version" }).click();
  await mailPage.getByText("Mailskabelonen er gemt som version 4.", { exact: true }).waitFor();
  assert.deepEqual(mailTemplatePayload, { locale: "da-DK", subject: "Gammel emne", textBody: "Gammel tekst {{link}}", htmlBody: null });
  console.log("PASS PIL administrator loads a template revision and saves a new version");

  await mailPage.getByRole("button", { name: "Elevinvitation", exact: true }).click();
  await mailPage.getByText("Der er endnu ingen tidligere versioner.").waitFor();
  assert.equal(await mailPage.getByLabel("Emne", { exact: true }).inputValue(), "Du er inviteret til PIL");
  await mailPage.getByRole("button", { name: "Send test af aktiv skabelon" }).click();
  await mailPage.getByText("Mailserveren har accepteret testskabelonen til din administratoradresse.", { exact: true }).waitFor();
  console.log("PASS PIL administrator switches template and sends a template test mail");

  mailShouldFail = true;
  await mailPage.reload({ waitUntil: "networkidle" });
  await mailPage.getByText("Kunne ikke hente mailindstillingerne.", { exact: true }).waitFor();
  assert.equal(await mailPage.getByRole("button", { name: "Gem mailserver" }).count(), 0);
  console.log("PASS mail admin load error does not show a false configuration");
  await mailPage.close();

  const platformProfilePage = await browser.newPage();
  platformProfilePage.on("pageerror", (error) => pageErrors.push(`[platformProfilePage] ${error.message}`));
  let platformProfile = null;
  let platformProfileGetShouldFail = false;
  let platformProfilePutShouldFail = false;
  let platformProfilePayload = null;
  await platformProfilePage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") {
      return fulfillJson(route, 200, {
        user: { id: "pil-admin", displayName: "PIL Admin", email: "pil-admin@example.test", role: "PIL_ADMIN" },
        memberships: [], teacherOf: [], studentOf: [],
      });
    }
    if (path === "/admin/platform-profile" && method === "GET") {
      if (platformProfileGetShouldFail) return fulfillJson(route, 500, { error: "Simuleret profilfejl" });
      return fulfillJson(route, 200, { profile: platformProfile });
    }
    if (path === "/admin/platform-profile" && method === "PUT") {
      if (platformProfilePutShouldFail) return fulfillJson(route, 500, { error: "Simuleret gemfejl" });
      platformProfilePayload = request.postDataJSON();
      platformProfile = { id: 1, ...platformProfilePayload, updatedAt: "2026-12-29T06:00:00.000Z" };
      return fulfillJson(route, 200, { profile: platformProfile });
    }
    return fulfillJson(route, 404, { error: `Unmocked platform profile request: ${method} ${path}` });
  });
  await platformProfilePage.goto(`${baseUrl}/admin/platform-profile`, { waitUntil: "networkidle" });
  await platformProfilePage.getByRole("heading", { name: "Virksomhedsprofil" }).waitFor();
  await assertNoHorizontalOverflow(platformProfilePage, "Admin platform profile");
  await platformProfilePage.getByText("Ikke konfigureret", { exact: true }).waitFor();
  await platformProfilePage.getByText("Der er endnu ikke gemt en virksomhedsprofil.", { exact: true }).waitFor();
  assert.equal(await platformProfilePage.getByLabel("Virksomhedsnavn / navn udadtil", { exact: true }).inputValue(), "");
  console.log("PASS admin sees an empty platform profile form");
  await platformProfilePage.getByLabel("Virksomhedsnavn / navn udadtil", { exact: true }).fill("PIL ApS");
  await platformProfilePage.getByLabel("CVR-nummer", { exact: true }).fill("12345678");
  await platformProfilePage.getByLabel("Kontakt-e-mail", { exact: true }).fill("kontakt@pil.example");
  await platformProfilePage.getByRole("button", { name: "Gem virksomhedsoplysninger" }).click();
  await platformProfilePage.getByText("Virksomhedsprofilen er gemt.", { exact: true }).waitFor();
  assert.deepEqual(platformProfilePayload, {
    displayName: "PIL ApS", legalName: "", cvrNumber: "12345678", addressLine1: "", postalCode: "",
    city: "", region: "", country: "", contactName: "", contactEmail: "kontakt@pil.example",
    contactPhone: "", website: "",
  });
  await platformProfilePage.getByText("Oplysninger indtastet", { exact: true }).waitFor();
  console.log("PASS admin saves platform profile details");
  await platformProfilePage.reload({ waitUntil: "networkidle" });
  assert.equal(await platformProfilePage.getByLabel("Virksomhedsnavn / navn udadtil", { exact: true }).inputValue(), "PIL ApS");
  await platformProfilePage.getByText(/Sidst gemt/).waitFor();
  console.log("PASS saved platform profile persists after reload");
  platformProfilePutShouldFail = true;
  await platformProfilePage.getByLabel("Virksomhedsnavn / navn udadtil", { exact: true }).fill("Andet navn");
  await platformProfilePage.getByRole("button", { name: "Gem virksomhedsoplysninger" }).click();
  await platformProfilePage.getByText("Virksomhedsprofilen kunne ikke gemmes. Kontrollér oplysningerne, og prøv igen.", { exact: true }).waitFor();
  console.log("PASS platform profile shows an honest save error");
  platformProfileGetShouldFail = true;
  await platformProfilePage.reload({ waitUntil: "networkidle" });
  await platformProfilePage.getByText("Virksomhedsprofilen kunne ikke hentes.", { exact: true }).waitFor();
  console.log("PASS platform profile shows an honest load error");
  await platformProfilePage.close();

  const platformProfileStudentPage = await browser.newPage();
  platformProfileStudentPage.on("pageerror", (error) => pageErrors.push(`[platformProfileStudentPage] ${error.message}`));
  await platformProfileStudentPage.route(`${apiUrl}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/me") {
      return fulfillJson(route, 200, {
        user: { id: "student-1", displayName: "Test Elev", email: "elev@example.test", role: "STUDENT" },
        memberships: [], teacherOf: [], studentOf: [],
      });
    }
    return route.continue();
  });
  await platformProfileStudentPage.goto(`${baseUrl}/admin/platform-profile`, { waitUntil: "domcontentloaded" });
  await platformProfileStudentPage.waitForURL((url) => url.pathname === "/student", { timeout: 15_000 });
  await platformProfileStudentPage.getByRole("button", { name: /Notifikationer/ }).waitFor();
  console.log("PASS student portal exposes the shared notification center");
  console.log("PASS non-admin is redirected away from the platform profile page");
  await platformProfileStudentPage.close();

  const adminUsersPage = await browser.newPage();
  adminUsersPage.on("pageerror", (error) => pageErrors.push(`[adminUsersPage] ${error.message}`));
  let managedUsers = [
    { id: "student-1", displayName: "Alma Elev", email: "alma@example.test", role: "STUDENT", status: "ACTIVE", memberships: [] },
    {
      id: "teacher-1",
      displayName: "Maria Lærer",
      email: "maria@example.test",
      role: "TEACHER",
      status: "DISABLED",
      memberships: [{ id: "membership-1", role: "TEACHER", active: true, organization: { id: "org-1", name: "Musikskolen Test", kind: "MUSIC_SCHOOL" } }],
    },
  ];
  const adminUserQueries = [];
  const adminUserStatusPayloads = [];
  await adminUsersPage.route("**/me", (route) => fulfillJson(route, 200, {
    user: { id: "pil-admin", displayName: "PIL Admin", email: "pil-admin@example.test", role: "PIL_ADMIN" },
    memberships: [],
    teacherOf: [],
    studentOf: [],
  }));
  await adminUsersPage.route(`${apiUrl}/admin/users/*/status`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const match = url.pathname.match(/^\/admin\/users\/([^/]+)\/status$/);
    if (request.method() !== "PATCH" || !match) return fulfillJson(route, 405, { error: "Method not allowed" });
    const body = request.postDataJSON();
    const userId = match[1];
    adminUserStatusPayloads.push({ id: userId, ...body });
    managedUsers = managedUsers.map((user) => user.id === userId ? { ...user, status: body.status } : user);
    return fulfillJson(route, 200, { user: managedUsers.find((user) => user.id === userId) });
  });
  await adminUsersPage.route(`${apiUrl}/admin/users*`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "GET" || url.pathname !== "/admin/users") return route.continue();
    adminUserQueries.push(url);
    const query = url.searchParams.get("q")?.trim().toLocaleLowerCase("da-DK") ?? "";
    const role = url.searchParams.get("role") ?? "ALL";
    const status = url.searchParams.get("status") ?? "ALL";
    const users = managedUsers.filter((user) => {
      const matchesQuery = !query || [user.displayName, user.email].some((value) => value?.toLocaleLowerCase("da-DK").includes(query));
      return matchesQuery && (role === "ALL" || user.role === role) && (status === "ALL" || user.status === status);
    });
    return fulfillJson(route, 200, { users, total: users.length, page: 1, pageSize: 50 });
  });
  await adminUsersPage.goto(`${baseUrl}/admin/users`, { waitUntil: "networkidle" });
  await adminUsersPage.getByRole("heading", { name: "Brugeradministration" }).waitFor();
  await assertNoHorizontalOverflow(adminUsersPage, "Admin users");
  const userRows = adminUsersPage.locator("tbody tr");
  const waitForUserRows = (count) => adminUsersPage.waitForFunction(
    (expected) => document.querySelectorAll("tbody tr").length === expected,
    count,
  );
  await waitForUserRows(2);
  const userSearch = adminUsersPage.getByPlaceholder("Navn eller e-mailadresse");
  const searchUsers = adminUsersPage.getByRole("button", { name: "Søg", exact: true });
  await userSearch.fill("alma@example.test");
  await searchUsers.click();
  await waitForUserRows(1);
  await userRows.filter({ hasText: "Alma Elev" }).waitFor();
  assert.ok(adminUserQueries.some((url) => url.searchParams.get("q") === "alma@example.test"));
  await userSearch.fill("no-such-user");
  await searchUsers.click();
  await adminUsersPage.getByText("Ingen brugere matcher søgningen.", { exact: true }).waitFor();
  await userSearch.fill("");
  await searchUsers.click();
  await waitForUserRows(2);
  const adminUserRoleFilter = adminUsersPage.locator("select").nth(0);
  await adminUserRoleFilter.selectOption("STUDENT");
  await waitForUserRows(1);
  await userRows.filter({ hasText: "Alma Elev" }).waitFor();
  assert.ok(adminUserQueries.some((url) => url.searchParams.get("role") === "STUDENT"));
  await adminUserRoleFilter.selectOption("ALL");
  await waitForUserRows(2);
  const adminUserStatusFilter = adminUsersPage.locator("select").nth(1);
  await adminUserStatusFilter.selectOption("DISABLED");
  await waitForUserRows(1);
  await userRows.filter({ hasText: "Maria Lærer" }).waitFor();
  assert.ok(adminUserQueries.some((url) => url.searchParams.get("status") === "DISABLED"));
  await adminUserStatusFilter.selectOption("ALL");
  await waitForUserRows(2);
  console.log("PASS PIL administrator searches and filters users by query, role and account status");

  adminUsersPage.on("dialog", (dialog) => dialog.accept());
  const almaRow = userRows.filter({ hasText: "Alma Elev" });
  await almaRow.getByRole("button", { name: "Deaktivér", exact: true }).click();
  await adminUsersPage.getByText("Brugerkontoen er deaktiveret.", { exact: true }).waitFor();
  assert.deepEqual(adminUserStatusPayloads[0], { id: "student-1", status: "DISABLED" });
  await almaRow.getByRole("button", { name: "Genaktivér", exact: true }).waitFor();
  await almaRow.getByText("Deaktiveret", { exact: true }).waitFor();
  console.log("PASS PIL administrator deactivates a user through the confirmed status flow");
  await almaRow.getByRole("button", { name: "Genaktivér", exact: true }).click();
  await adminUsersPage.getByText("Brugerkontoen er genaktiveret.", { exact: true }).waitFor();
  assert.deepEqual(adminUserStatusPayloads[1], { id: "student-1", status: "ACTIVE" });
  await almaRow.getByRole("button", { name: "Deaktivér", exact: true }).waitFor();
  await almaRow.getByText("Aktiv", { exact: true }).waitFor();
  console.log("PASS PIL administrator reactivates a user through the confirmed status flow");
  await adminUsersPage.close();

  const adminOrganizationsPage = await browser.newPage();
  adminOrganizationsPage.on("pageerror", (error) => pageErrors.push(`[adminOrganizationsPage] ${error.message}`));
  let managedOrganizations = [{
    id: "org-existing", name: "Musikskolen Test", kind: "MUSIC_SCHOOL", createdAt: "2026-12-01T10:00:00.000Z",
    counts: { members: 0, teachers: 0, students: 0, activeRelationships: 0, pendingInvitations: 0 },
  }];
  let createOrganizationPayload = null;
  let createOrganizationShouldFail = false;
  await adminOrganizationsPage.route("**/me", (route) => fulfillJson(route, 200, {
    user: { id: "pil-admin", displayName: "PIL Admin", email: "pil-admin@example.test", role: "PIL_ADMIN" },
    memberships: [], teacherOf: [], studentOf: [],
  }));
  await adminOrganizationsPage.route(`${apiUrl}/admin/organizations*`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname !== "/admin/organizations") return route.continue();
    if (request.method() === "GET") {
      return fulfillJson(route, 200, { organizations: managedOrganizations, total: managedOrganizations.length, page: 1, pageSize: 50 });
    }
    if (request.method() === "POST") {
      const body = request.postDataJSON();
      createOrganizationPayload = body;
      if (createOrganizationShouldFail) return fulfillJson(route, 500, { error: "Simuleret oprettelsesfejl" });
      const organization = {
        id: "org-new", name: body.name.trim(), kind: body.kind, createdAt: "2026-12-23T10:00:00.000Z",
        counts: { members: 0, teachers: 0, students: 0, activeRelationships: 0, pendingInvitations: 0 },
      };
      managedOrganizations = [...managedOrganizations, organization];
      return fulfillJson(route, 201, { organization: { id: organization.id, name: organization.name, kind: organization.kind, createdAt: organization.createdAt } });
    }
    return fulfillJson(route, 405, { error: "Method not allowed" });
  });
  await adminOrganizationsPage.goto(`${baseUrl}/admin/organizations`, { waitUntil: "networkidle" });
  await adminOrganizationsPage.getByRole("heading", { name: "Organisationsadministration" }).waitFor();
  await assertNoHorizontalOverflow(adminOrganizationsPage, "Admin organizations");
  const createOrganizationForm = adminOrganizationsPage.locator('form[aria-label="Opret organisation"]');
  await createOrganizationForm.getByLabel("Organisationsnavn").fill("  Musikskolen Ny  ");
  await createOrganizationForm.getByRole("button", { name: "Opret organisation" }).click();
  await adminOrganizationsPage.getByText("Organisationen Musikskolen Ny er oprettet.", { exact: true }).waitFor();
  assert.deepEqual(createOrganizationPayload, { name: "Musikskolen Ny", kind: "MUSIC_SCHOOL" });
  await adminOrganizationsPage.getByRole("row").filter({ hasText: "Musikskolen Ny" }).waitFor();
  assert.equal(managedOrganizations.length, 2);
  console.log("PASS PIL administrator creates an organization and refreshes the list");

  await createOrganizationForm.getByLabel("Organisationsnavn").fill("Fejl");
  createOrganizationShouldFail = true;
  await createOrganizationForm.getByRole("button", { name: "Opret organisation" }).click();
  await adminOrganizationsPage.getByText("Organisationen kunne ikke oprettes. Kontrollér navnet, og prøv igen.", { exact: true }).waitFor();
  assert.equal(managedOrganizations.length, 2);
  console.log("PASS PIL administrator sees an organization creation error without adding a row");
  await adminOrganizationsPage.close();

  const adminRelationshipsPage = await browser.newPage();
  adminRelationshipsPage.on("pageerror", (error) => pageErrors.push(`[adminRelationshipsPage] ${error.message}`));
  const relationshipRows = [
    {
      id: "rel-active", teacherId: "teacher-1", studentId: "student-1", organizationId: "org-1", status: "ACTIVE",
      startsAt: null, endsAt: null, invitationEmailStatus: "SENT", invitationEmailAttempts: 1,
      invitationEmailSentAt: "2026-12-17T10:00:00.000Z", createdAt: "2026-12-17T09:00:00.000Z",
      teacher: { id: "teacher-1", displayName: "Maria Lærer", email: "maria@example.test" },
      student: { id: "student-1", displayName: "Alma Elev", email: "alma@example.test" },
    },
    {
      id: "rel-pending", teacherId: "teacher-2", studentId: "student-2", organizationId: "org-1", status: "PENDING",
      startsAt: null, endsAt: null, invitationEmailStatus: "FAILED", invitationEmailAttempts: 2,
      invitationEmailSentAt: null, createdAt: "2026-12-17T10:00:00.000Z", invitationEmailLastError: "private-error",
      teacher: { id: "teacher-2", displayName: "Kaj Lærer", email: "kaj@example.test" },
      student: { id: "student-2", displayName: "Inviteret Elev", email: "invited@example.test" },
    },
  ];
  const relationshipStatusQueries = [];
  await adminRelationshipsPage.route("**/me", (route) => fulfillJson(route, 200, {
    user: { id: "pil-admin", displayName: "PIL Admin", email: "pil-admin@example.test", role: "PIL_ADMIN" },
    memberships: [], teacherOf: [], studentOf: [],
  }));
  await adminRelationshipsPage.route(`${apiUrl}/admin/relationships*`, async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() !== "GET" || url.pathname !== "/admin/relationships") return fulfillJson(route, 405, { error: "Method not allowed" });
    const status = url.searchParams.get("status");
    relationshipStatusQueries.push(status);
    const rows = status ? relationshipRows.filter((row) => row.status === status) : relationshipRows;
    return fulfillJson(route, 200, { total: rows.length, relationships: rows });
  });
  await adminRelationshipsPage.goto(`${baseUrl}/admin/relationships`, { waitUntil: "networkidle" });
  await adminRelationshipsPage.getByRole("heading", { name: "Undervisningsrelationer" }).waitFor();
  await assertNoHorizontalOverflow(adminRelationshipsPage, "Admin relationships");
  const relationshipRowLocator = adminRelationshipsPage.locator("tbody tr[data-relationship-id]");
  assert.equal(await relationshipRowLocator.count(), 2);
  await adminRelationshipsPage.getByLabel("Søg relation").fill("Kaj");
  assert.equal(await relationshipRowLocator.count(), 1);
  await relationshipRowLocator.filter({ hasText: "Kaj Lærer" }).waitFor();
  await adminRelationshipsPage.getByLabel("Søg relation").fill("");
  const pendingResponse = adminRelationshipsPage.waitForResponse((response) =>
    new URL(response.url()).pathname === "/admin/relationships" && new URL(response.url()).searchParams.get("status") === "PENDING",
  );
  await adminRelationshipsPage.getByLabel("Filtrér relationer efter status").selectOption("PENDING");
  await pendingResponse;
  await adminRelationshipsPage.locator('tr[data-relationship-id="rel-pending"]').waitFor();
  assert.equal(await relationshipRowLocator.count(), 1);
  assert.ok(relationshipStatusQueries.includes("PENDING"));
  assert.equal(await adminRelationshipsPage.getByText("maria@example.test", { exact: true }).count(), 0);
  assert.equal(await adminRelationshipsPage.getByText("private-error", { exact: true }).count(), 0);
  console.log("PASS PIL administrator searches and filters relationships without exposing private data");
  await adminRelationshipsPage.close();

  assert.deepEqual(pageErrors, [], "Browser pages should not throw uncaught JavaScript errors.");
  console.log("PASS no uncaught browser JavaScript errors");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
