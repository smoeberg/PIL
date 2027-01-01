/* global process, fetch, AbortSignal, console, URL */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { createRequire } from "node:module";
import { assertAutomatedAccessibility } from "./accessibility.mjs";

const modulePath = process.env.PLAYWRIGHT_MODULE_PATH;
if (!modulePath) throw new Error("PLAYWRIGHT_MODULE_PATH must point to the installed Playwright package.");
const require = createRequire(import.meta.url);
const { chromium } = require(modulePath);
const baseUrl = process.env.PIL_P2_BROWSER_BASE_URL ?? "http://127.0.0.1:3101";
const apiUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
const server = spawn("pnpm", ["exec", "next", "start", "--hostname", "127.0.0.1", "--port", "3101"], {
  cwd: process.cwd(),
  stdio: "inherit",
  env: process.env,
});

function json(route, status, body) {
  return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
}

const studentMe = {
  user: { id: "student-1", displayName: "Test Elev", email: "elev@example.test", role: "STUDENT" },
  memberships: [], teacherOf: [], studentOf: [],
};
const adminMe = {
  user: { id: "pil-admin", displayName: "PIL Admin", email: "admin@example.test", role: "PIL_ADMIN" },
  memberships: [], teacherOf: [], studentOf: [],
};
const emptyNotifications = { notifications: [], unreadCount: 0 };

let browser;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Next.js server exited early with code ${server.exitCode}.`);
    try {
      const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(1_000);
  }
  assert.equal(ready, true, "Next.js production server did not become ready.");
  browser = await chromium.launch({ headless: true });
  const pageErrors = [];
  const watch = (page, name) => page.on("pageerror", (error) => pageErrors.push(`[${name}] ${error.message}`));

  const accountPage = await browser.newPage();
  watch(accountPage, "account");
  let goals = [];
  let preference = null;
  let goalPayload = null;
  let preferencePayload = null;
  await accountPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();
    if (path === "/me" && method === "GET") return json(route, 200, studentMe);
    if (path === "/notifications" && method === "GET") return json(route, 200, emptyNotifications);
    if (path === "/auth/child-picture-login/status" && method === "GET") return json(route, 200, { enabled: false, configured: false });
    if (path === "/me/personal-goals" && method === "GET") return json(route, 200, { goals });
    if (path === "/me/personal-goals" && method === "POST") {
      goalPayload = request.postDataJSON();
      const goal = {
        id: "goal-1", title: goalPayload.title, description: goalPayload.description ?? null,
        targetDate: goalPayload.targetDate ?? null, status: "ACTIVE", createdAt: "2027-01-02T10:00:00.000Z",
      };
      goals = [goal];
      return json(route, 201, { goal });
    }
    const goalMatch = path.match(/^\/me\/personal-goals\/([^/]+)$/);
    if (goalMatch && method === "PATCH") {
      const body = request.postDataJSON();
      goals = goals.map((goal) => goal.id === goalMatch[1] ? { ...goal, status: body.status } : goal);
      return json(route, 200, { goal: goals.find((goal) => goal.id === goalMatch[1]) });
    }
    if (path === "/me/practice-preference" && method === "GET") return json(route, 200, { preference });
    if (path === "/me/practice-preference" && method === "PUT") {
      preferencePayload = request.postDataJSON();
      preference = preferencePayload;
      return json(route, 200, { preference });
    }
    return json(route, 404, { error: `Unmocked account request: ${method} ${path}` });
  });
  await accountPage.goto(`${baseUrl}/account`, { waitUntil: "networkidle" });
  await accountPage.getByRole("heading", { name: "Mine mål og øvevaner" }).waitFor();
  await accountPage.getByLabel("Hvad vil du øve?").fill("Øv jævnt tempo");
  await accountPage.getByRole("button", { name: "Tilføj mål", exact: true }).click();
  await accountPage.getByText("Øv jævnt tempo", { exact: true }).waitFor();
  assert.deepEqual(goalPayload, { title: "Øv jævnt tempo", description: null, targetDate: null });
  const goalItem = accountPage.locator(".personal-goal-item").filter({ hasText: "Øv jævnt tempo" });
  await goalItem.getByRole("button", { name: "Markér gennemført" }).click();
  await goalItem.getByText("Gennemført", { exact: false }).waitFor();
  await accountPage.getByLabel("Hvor mange minutter vil du øve om ugen?").fill("35");
  await accountPage.getByRole("checkbox", { name: "Mandag" }).check();
  await accountPage.getByRole("button", { name: "Gem øvevaner", exact: true }).click();
  await accountPage.getByText("Din øvepræference er gemt.", { exact: true }).waitFor();
  assert.deepEqual(preferencePayload, { minutesPerWeek: 35, preferredDays: ["MONDAY"] });
  await assertAutomatedAccessibility(accountPage, "Student personal settings");
  console.log("PASS student creates a personal goal and saves private practice preferences");
  await accountPage.close();

  const organizationPage = await browser.newPage();
  watch(organizationPage, "organization");
  let reportQuery = null;
  const organizationMe = {
    user: { id: "teacher-1", displayName: "Test Lærer", email: "laerer@example.test", role: "TEACHER" },
    memberships: [{ organizationId: "org-1", role: "ORGANIZATION_ADMIN", active: true }], teacherOf: [], studentOf: [],
  };
  await organizationPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/me") return json(route, 200, organizationMe);
    if (path === "/notifications") return json(route, 200, emptyNotifications);
    if (path === "/organization-admin/overview") return json(route, 200, { organizations: [{
      id: "org-1", name: "Musikskolen Test", kind: "MUSIC_SCHOOL", contactPerson: null, contactEmail: null, contactPhone: null,
      counts: { members: 2, teachers: 1, students: 1, activeTeachingRelationships: 1, pendingInvitations: 0 }, members: [],
    }] });
    if (path === "/organization-admin/audit") return json(route, 200, { events: [] });
    if (path === "/organization-admin/reports") {
      reportQuery = url;
      return json(route, 200, {
        generatedAt: "2027-01-02T10:00:00.000Z", organization: { id: "org-1", name: "Musikskolen Test" },
        period: { from: null, to: null },
        metrics: { members: 2, teachers: 1, students: 1, activeRelationships: 1, pendingInvitations: 0, completedPracticeSessions: 4, sharedFeedback: 2 },
      });
    }
    return json(route, 404, { error: `Unmocked organization request: ${request.method()} ${path}` });
  });
  await organizationPage.goto(`${baseUrl}/organization-admin`, { waitUntil: "networkidle" });
  await organizationPage.getByRole("heading", { name: "Organisationsoversigt" }).waitFor();
  await organizationPage.getByRole("button", { name: "Hent rapport", exact: true }).click();
  const reportMetrics = organizationPage.locator(".organization-report-metrics");
  await reportMetrics.getByText("Gennemførte øvesessioner", { exact: true }).waitFor();
  assert.equal(await reportMetrics.getByText("4", { exact: true }).count(), 1);
  assert.equal(reportQuery.searchParams.get("organizationId"), "org-1");
  await assertAutomatedAccessibility(organizationPage, "Organization aggregate report");
  console.log("PASS organization administrator loads an aggregate-only report on demand");
  await organizationPage.close();

  const storagePage = await browser.newPage();
  watch(storagePage, "storage");
  let storageCalls = 0;
  await storagePage.route(`${apiUrl}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/me") return json(route, 200, adminMe);
    if (path === "/notifications") return json(route, 200, emptyNotifications);
    if (path === "/admin/storage") {
      storageCalls += 1;
      return json(route, 200, {
        generatedAt: "2027-01-02T10:00:00.000Z",
        storage: { assets: 8, uploadedAssets: 6, studentRecordings: 4, referenceAssets: 2, privateAssets: 5, sharedAssets: 3, missingStorageKeys: 1, retentionExpiringSoon: 2, pendingDeletions: 1, processingDeletions: 0, failedDeletions: 1 },
        backup: { storageMode: "s3", configurationStatus: "ready", restoreAcceptance: "requires-installation-specific-verification" },
      });
    }
    return json(route, 404, { error: `Unmocked storage request: ${path}` });
  });
  await storagePage.goto(`${baseUrl}/admin/storage`, { waitUntil: "networkidle" });
  await storagePage.getByRole("heading", { name: "Fillager og backup" }).waitFor();
  await storagePage.getByText("Lydassets", { exact: true }).waitFor();
  assert.equal(await storagePage.getByText("private-storage-key", { exact: true }).count(), 0);
  const storageRefresh = storagePage.waitForResponse((response) =>
    new URL(response.url()).pathname === "/admin/storage" && response.request().method() === "GET",
  );
  await storagePage.getByRole("button", { name: "Opdatér status", exact: true }).click();
  await storageRefresh;
  assert.equal(storageCalls, 2);
  await assertAutomatedAccessibility(storagePage, "PIL admin storage status");
  console.log("PASS PIL admin sees read-only aggregate storage and backup status");
  await storagePage.close();

  const usersPage = await browser.newPage();
  watch(usersPage, "users");
  let managedUsers = [
    { id: "student-1", displayName: "Alma Elev", email: "alma@example.test", role: "STUDENT", status: "ACTIVE", memberships: [] },
    { id: "teacher-1", displayName: "Maria Lærer", email: "maria@example.test", role: "TEACHER", status: "ACTIVE", memberships: [] },
  ];
  let rolePayload = null;
  let dialogDecision = "dismiss";
  await usersPage.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path === "/me") return json(route, 200, adminMe);
    if (path === "/notifications") return json(route, 200, emptyNotifications);
    if (path === "/admin/users" && request.method() === "GET") return json(route, 200, { users: managedUsers, total: managedUsers.length, page: 1, pageSize: 50 });
    const roleMatch = path.match(/^\/admin\/users\/([^/]+)\/role$/);
    if (roleMatch && request.method() === "PATCH") {
      rolePayload = request.postDataJSON();
      managedUsers = managedUsers.map((user) => user.id === roleMatch[1] ? { ...user, role: rolePayload.role } : user);
      return json(route, 200, { user: managedUsers.find((user) => user.id === roleMatch[1]) });
    }
    return json(route, 404, { error: `Unmocked user request: ${request.method()} ${path}` });
  });
  await usersPage.on("dialog", (dialog) => dialogDecision === "accept" ? dialog.accept() : dialog.dismiss());
  await usersPage.goto(`${baseUrl}/admin/users`, { waitUntil: "networkidle" });
  await usersPage.getByRole("heading", { name: "Brugeradministration" }).waitFor();
  const almaRow = usersPage.locator("tbody tr").filter({ hasText: "Alma Elev" });
  const roleSelect = almaRow.getByRole("combobox", { name: "Skift global rolle for Alma Elev" });
  await roleSelect.selectOption("TEACHER");
  assert.equal(rolePayload, null);
  assert.equal(await roleSelect.inputValue(), "STUDENT");
  dialogDecision = "accept";
  await roleSelect.selectOption("TEACHER");
  await usersPage.getByText("Den globale rolle for Alma Elev er ændret til Underviser.", { exact: true }).waitFor();
  assert.deepEqual(rolePayload, { role: "TEACHER" });
  await assertAutomatedAccessibility(usersPage, "PIL admin global role administration");
  console.log("PASS PIL admin confirms global role changes and preserves membership data");
  await usersPage.close();

  assert.deepEqual(pageErrors, [], "P2 browser pages should not throw uncaught JavaScript errors.");
  console.log("PASS no uncaught browser JavaScript errors in P2 flows");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
