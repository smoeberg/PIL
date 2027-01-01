import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const studentPage = readFileSync(new URL("../app/student/page.tsx", import.meta.url), "utf8");
const teacherPage = readFileSync(new URL("../app/teacher/page.tsx", import.meta.url), "utf8");

describe("plain Danish in student and teacher portals", () => {
  it("keeps internal architecture references out of student-facing copy", () => {
    expect(studentPage).not.toMatch(/ADR\s*0007/i);
  });

  it("keeps API, database and provenance terminology out of teacher-facing copy", () => {
    expect(teacherPage).not.toMatch(/API'et|gemt i databasen|proveniens|ADR\s*0007/i);
  });
});
