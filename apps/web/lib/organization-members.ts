export type OrganizationMemberFilterRecord = {
  role: string;
  user: { displayName: string | null; email: string | null; status: string };
};

export function filterOrganizationMembers<T extends OrganizationMemberFilterRecord>(
  members: T[],
  search: string,
  role: string,
  status: "ALL" | "ACTIVE" | "INACTIVE",
): T[] {
  const query = search.trim().toLocaleLowerCase("da-DK");
  return members.filter((member) => {
    const matchesSearch = !query || [member.user.displayName, member.user.email].some(
      (value) => value?.toLocaleLowerCase("da-DK").includes(query),
    );
    const matchesRole = role === "ALL" || member.role === role;
    const matchesStatus = status === "ALL" || (status === "ACTIVE"
      ? member.user.status === "ACTIVE"
      : member.user.status !== "ACTIVE");
    return matchesSearch && matchesRole && matchesStatus;
  });
}
