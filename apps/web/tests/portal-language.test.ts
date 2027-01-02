import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const studentPage = readFileSync("app/student/page.tsx", "utf8");
const teacherPage = readFileSync("app/teacher/page.tsx", "utf8");

describe("plain Danish in student and teacher portals", () => {
  it("keeps internal architecture references out of student-facing copy", () => {
    expect(studentPage).not.toMatch(/ADR\s*0007/i);
  });

  it("keeps API, database and provenance terminology out of teacher-facing copy", () => {
    expect(teacherPage).not.toMatch(/API'et|gemt i databasen|proveniens|ADR\s*0007/i);
  });
});
