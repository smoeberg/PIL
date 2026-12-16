import { describe, expect, it } from "vitest";
import { filterOrganizationMembers } from "../lib/organization-members";

const members = [
  { id: "1", role: "TEACHER", user: { displayName: "Åse Hansen", email: "ase@example.test", status: "ACTIVE" } },
  { id: "2", role: "STUDENT", user: { displayName: "Mikkel", email: "mikkel@example.test", status: "ACTIVE" } },
  { id: "3", role: "ORGANIZATION_ADMIN", user: { displayName: "Nina", email: "nina@example.test", status: "SUSPENDED" } },
  { id: "4", role: "TEACHER", user: { displayName: null, email: "inactive@example.test", status: "DISABLED" } },
];

describe("filterOrganizationMembers", () => {
  it("searches case-insensitively across display name and email", () => {
    expect(filterOrganizationMembers(members, "MIKKEL", "ALL", "ALL").map((member) => member.id)).toEqual(["2"]);
    expect(filterOrganizationMembers(members, "inactive@", "ALL", "ALL").map((member) => member.id)).toEqual(["4"]);
  });

  it("filters by organization membership role", () => {
    expect(filterOrganizationMembers(members, "", "TEACHER", "ALL").map((member) => member.id)).toEqual(["1", "4"]);
  });

  it("filters active and inactive account states without changing membership roles", () => {
    expect(filterOrganizationMembers(members, "", "ALL", "ACTIVE").map((member) => member.id)).toEqual(["1", "2"]);
    expect(filterOrganizationMembers(members, "", "ALL", "INACTIVE").map((member) => member.id)).toEqual(["3", "4"]);
  });

  it("combines search, role, and account-status filters", () => {
    expect(filterOrganizationMembers(members, "example.test", "TEACHER", "ACTIVE").map((member) => member.id)).toEqual(["1"]);
  });

  it("returns no rows when nothing matches", () => {
    expect(filterOrganizationMembers(members, "missing", "ALL", "ALL")).toEqual([]);
  });
});
