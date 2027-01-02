import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const studentPage = readFileSync("app/student/page.tsx", "utf8");
const teacherPage = readFileSync("app/teacher/page.tsx", "utf8");
const globalsCss = readFileSync("app/globals.css", "utf8");
const portalShellCss = readFileSync("app/design-system/portal-shell.css", "utf8");

describe("design system in student and teacher portals", () => {
  it("keeps inline style attributes out of both portals", () => {
    expect(studentPage).not.toContain("style={{");
    expect(teacherPage).not.toContain("style={{");
  });

  it("renders progress with native progress elements and CSS-driven widths", () => {
    expect(studentPage).toMatch(/<progress[^>]*className="progress-track portal-progress"[^>]*value=\{planDone\}/);
    expect(teacherPage).toMatch(/<progress[^>]*className="progress-track"[^>]*value=\{pct\}/);
    expect(globalsCss).toContain("progress.progress-track::-webkit-progress-value");
    expect(globalsCss).toContain("progress.progress-track::-moz-progress-bar");
    expect(globalsCss).not.toContain(".progress-fill");
    expect(portalShellCss).toContain("progress.portal-progress::-webkit-progress-value");
    expect(portalShellCss).not.toContain(".portal-progress-fill");
  });
});
