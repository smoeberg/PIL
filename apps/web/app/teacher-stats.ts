export type TeacherLink = {
  relationshipId: string;
  student: { id: string; displayName: string | null };
};

export type AssignmentLike = { relationship: { id: string } };

export type SessionLike = { id: string; studentId: string; startedAt: string };

export type ProgressionLike = { areaProgress: { updatedAt: string }[] } | null | undefined;

export function activeStudentIds(teacherOf: TeacherLink[]): string[] {
  return teacherOf.map((link) => link.student.id);
}

export function activeRelationshipIds(teacherOf: TeacherLink[]): string[] {
  return teacherOf.map((link) => link.relationshipId);
}

export function mondayOfWeek(now: Date): Date {
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

export function sessionsOfStudents<T extends SessionLike>(sessions: T[] | undefined | null, studentIds: string[]): T[] {
  const ids = new Set(studentIds);
  return (sessions ?? []).filter((session) => ids.has(session.studentId));
}

export function recentPracticeSessions<T extends SessionLike>(sessions: T[] | undefined | null, studentIds: string[], limit = 3): T[] {
  return sessionsOfStudents(sessions, studentIds)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .slice(0, limit);
}

export function teacherStats(args: {
  now: Date;
  teacherOf: TeacherLink[];
  assignments: AssignmentLike[] | null;
  sessions: SessionLike[] | undefined | null;
  progressions: Record<string, ProgressionLike>;
}): { students: number; assignments: number; sessionsThisWeek: number; standingStill: number } {
  const { now, teacherOf, assignments, sessions, progressions } = args;
  const relationshipIdSet = new Set(activeRelationshipIds(teacherOf));
  const studentIds = activeStudentIds(teacherOf);
  const activeAssignments = (assignments ?? []).filter((assignment) => relationshipIdSet.has(assignment.relationship.id));
  const activeSessions = sessionsOfStudents(sessions, studentIds);
  const monday = mondayOfWeek(now);
  const fourteenDaysAgo = now.getTime() - 14 * 24 * 60 * 60 * 1000;
  const sessionsThisWeek = activeSessions.filter((session) => new Date(session.startedAt) >= monday).length;
  const standingStill = teacherOf.filter((link) => {
    const progression = progressions[link.student.id];
    if (!progression) return true;
    const latest = progression.areaProgress.reduce<string | null>(
      (acc, item) => (acc && acc > item.updatedAt ? acc : item.updatedAt),
      null,
    );
    return !latest || new Date(latest).getTime() < fourteenDaysAgo;
  }).length;
  return {
    students: teacherOf.length,
    assignments: activeAssignments.length,
    sessionsThisWeek,
    standingStill,
  };
}
