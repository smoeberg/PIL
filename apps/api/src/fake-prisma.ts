import { pianoLevelCatalog, type PrismaClient } from "@pil/database";

type LevelAreaRow = { id: string; levelId: string; code: string; position: number; title: string };
type LevelRow = { id: string; number: number; title: string; description: string; areas: LevelAreaRow[] };
type UserRow = { id: string; displayName: string; email: string };
type RelationshipRow = { id: string; status: string; teacherId: string; studentId: string };
type PieceRow = { id: string; title: string; composer: string; versions: { id: string; pieceId: string; version: number }[] };
type AssignmentRow = {
  id: string;
  relationshipId: string;
  pieceVersionId: string;
  createdById: string;
  title: string;
  instructions: string | null;
  dueAt: Date | null;
  createdAt: Date;
  passages: { id: string; assignmentId: string; anchor: unknown; hand: string | null; tempoBpm: number | null; instruction: string | null }[];
  steps: { id: string; assignmentId: string; position: number; title: string; instruction: string | null; anchor: unknown }[];
};
type SessionRow = {
  id: string;
  assignmentId: string;
  studentId: string;
  startedAt: Date;
  endedAt: Date | null;
  reflection: string | null;
};

export function createFakePrisma() {
  const areaCodeByName: Record<string, string> = {
    "Skalaer & teknik": "SCALES_TECHNIQUE",
    Etuder: "ETUDES",
    Repertoire: "REPERTOIRE",
    Bladspil: "SIGHT_READING",
    Sammenspil: "ENSEMBLE",
    "Hørelære & teori": "AURAL_THEORY",
  };

  const levels: LevelRow[] = pianoLevelCatalog.map((level) => ({
    id: `00000000-0000-4000-8000-00000000000${level.number}`,
    number: level.number,
    title: level.title,
    description: level.summary,
    areas: level.focusAreas.map((name, index) => ({
      id: `00000000-0000-4000-8000-000000000${level.number}${String(index + 1).padStart(2, "0")}`,
      levelId: `00000000-0000-4000-8000-00000000000${level.number}`,
      code: areaCodeByName[name],
      position: index + 1,
      title: name,
    })),
  }));

  const users: Record<string, UserRow> = {};
  const relationships: Record<string, RelationshipRow> = {};
  const pieces: Record<string, PieceRow> = {};
  const pieceVersions: Record<string, { id: string; pieceId: string; version: number }> = {};
  const assignments: AssignmentRow[] = [];
  const steps: AssignmentRow["steps"] = [];
  const sessions: SessionRow[] = [];
  const stepProgress: { id: string; sessionId: string; stepId: string; completed: boolean; updatedAt: Date }[] = [];
  const auditEvents: { actorId: string | null; action: string; resource: string; resourceId: string | null }[] = [];

  const assignmentIncludes = (row: AssignmentRow) => ({
    ...row,
    passages: [...row.passages],
    steps: [...row.steps].sort((a, b) => a.position - b.position),
    relationship: relationships[row.relationshipId],
    pieceVersion: {
      ...pieceVersions[row.pieceVersionId],
      piece: pieces[pieceVersions[row.pieceVersionId]?.pieceId ?? ""] ?? { title: "Menuet i G", composer: "Christian Petzold" },
    },
  });

  const prisma = {
    $disconnect: async () => {},

    pianoLevel: {
      findMany: async () => levels.map((level) => ({ ...level, areas: [...level.areas] })),
      findUnique: async ({ where }: { where: { number: number } }) => {
        const level = levels.find((item) => item.number === where.number);
        return level ? { ...level, areas: [...level.areas] } : null;
      },
    },

    user: {
      findFirst: async ({ where }: { where: { email: string } }) =>
        Object.values(users).find((user) => user.email === where.email) ?? null,
      findUnique: async ({ where }: { where: { id: string } }) => users[where.id] ?? null,
    },

    teachingRelationship: {
      findUnique: async ({ where }: { where: { id: string } }) => relationships[where.id] ?? null,
      findMany: async ({ where }: { where: { status: string; OR: { teacherId?: string; studentId?: string }[] } }) => {
        const teacherFilter = where.OR.find((clause) => "teacherId" in clause)?.teacherId;
        const studentFilter = where.OR.find((clause) => "studentId" in clause)?.studentId;
        return Object.values(relationships)
          .filter((link) => link.status === where.status)
          .filter((link) => link.teacherId === teacherFilter || link.studentId === studentFilter)
          .map((link) => ({
            ...link,
            teacher: users[link.teacherId] ? { id: link.teacherId, displayName: users[link.teacherId].displayName } : null,
            student: users[link.studentId] ? { id: link.studentId, displayName: users[link.studentId].displayName } : null,
          }));
      },
    },

    piece: {
      findMany: async () => Object.values(pieces).map((piece) => ({ ...piece, versions: [...piece.versions] })),
    },

    pieceVersion: {
      findUnique: async ({ where }: { where: { id: string } }) => pieceVersions[where.id] ?? null,
    },

    assignment: {
      create: async ({ data }: { data: Record<string, any> }) => {
        const id = crypto.randomUUID();
        const createdSteps = (data.steps?.create ?? []).map((step: any, index: number) => ({
          id: crypto.randomUUID(),
          assignmentId: id,
          position: step.position ?? index + 1,
          title: step.title,
          instruction: step.instruction ?? null,
          anchor: step.anchor ?? null,
        }));
        steps.push(...createdSteps);
        const row: AssignmentRow = {
          id,
          relationshipId: data.relationshipId,
          pieceVersionId: data.pieceVersionId,
          createdById: data.createdById,
          title: data.title,
          instructions: data.instructions ?? null,
          dueAt: data.dueAt ?? null,
          createdAt: new Date(),
          passages: (data.passages?.create ?? []).map((passage: any) => ({
            id: crypto.randomUUID(),
            assignmentId: id,
            anchor: passage.anchor,
            hand: passage.hand ?? null,
            tempoBpm: passage.tempoBpm ?? null,
            instruction: passage.instruction ?? null,
          })),
          steps: createdSteps,
        };
        assignments.push(row);
        return { ...row, passages: [...row.passages], steps: [...row.steps] };
      },
      findMany: async ({ where }: { where?: { OR?: { relationship?: { teacherId?: string; studentId?: string } }[] } } = {}) => {
        const teacherFilter = where?.OR?.find((clause) => clause.relationship?.teacherId)?.relationship?.teacherId;
        const studentFilter = where?.OR?.find((clause) => clause.relationship?.studentId)?.relationship?.studentId;
        return assignments
          .filter((row) => {
            if (!teacherFilter && !studentFilter) return true;
            const link = relationships[row.relationshipId];
            return link && (link.teacherId === teacherFilter || link.studentId === studentFilter);
          })
          .map(assignmentIncludes);
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = assignments.find((item) => item.id === where.id);
        return row ? assignmentIncludes(row) : null;
      },
    },

    practiceStep: {
      findUnique: async ({ where }: { where: { id: string } }) => steps.find((step) => step.id === where.id) ?? null,
    },

    practiceSession: {
      create: async ({ data }: { data: { assignmentId: string; studentId: string } }) => {
        const row: SessionRow = {
          id: crypto.randomUUID(),
          assignmentId: data.assignmentId,
          studentId: data.studentId,
          startedAt: new Date(),
          endedAt: null,
          reflection: null,
        };
        sessions.push(row);
        return { ...row };
      },
      findMany: async ({ where }: { where?: { OR?: { studentId?: string; assignment?: { relationship?: { teacherId?: string } } }[] } } = {}) => {
        const studentFilter = where?.OR?.find((clause) => clause.studentId)?.studentId;
        const teacherFilter = where?.OR?.find((clause) => clause.assignment?.relationship?.teacherId)?.assignment?.relationship
          ?.teacherId;
        return sessions
          .filter((session) => {
            if (!studentFilter && !teacherFilter) return true;
            if (session.studentId === studentFilter) return true;
            const assignment = assignments.find((item) => item.id === session.assignmentId);
            const link = assignment ? relationships[assignment.relationshipId] : undefined;
            return link?.teacherId === teacherFilter;
          })
          .map((session) => ({
            ...session,
            progress: stepProgress.filter((item) => item.sessionId === session.id),
            assignment: {
              steps: steps.filter((step) => step.assignmentId === session.assignmentId),
            },
          }));
      },
      findUnique: async ({ where }: { where: { id: string } }) => sessions.find((session) => session.id === where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { endedAt?: Date; reflection?: string } }) => {
        const row = sessions.find((session) => session.id === where.id);
        if (!row) throw new Error("Record not found");
        if (data.endedAt !== undefined) row.endedAt = data.endedAt;
        if (data.reflection !== undefined) row.reflection = data.reflection;
        return { ...row };
      },
    },

    stepProgress: {
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: { sessionId_stepId: { sessionId: string; stepId: string } };
        update: { completed: boolean };
        create: { sessionId: string; stepId: string; completed: boolean };
      }) => {
        const existing = stepProgress.find(
          (item) => item.sessionId === where.sessionId_stepId.sessionId && item.stepId === where.sessionId_stepId.stepId,
        );
        if (existing) {
          existing.completed = update.completed;
          existing.updatedAt = new Date();
          return { ...existing };
        }
        const row = {
          id: crypto.randomUUID(),
          sessionId: create.sessionId,
          stepId: create.stepId,
          completed: create.completed,
          updatedAt: new Date(),
        };
        stepProgress.push(row);
        return { ...row };
      },
    },

    auditEvent: {
      create: async ({ data }: { data: { actorId: string; action: string; resource: string; resourceId: string | null } }) => {
        auditEvents.push({ ...data });
        return { id: crypto.randomUUID(), ...data, occurredAt: new Date(), metadata: null };
      },
    },
  };

  return {
    prisma: prisma as unknown as PrismaClient,
    state: { users, relationships, pieces, pieceVersions, assignments, steps, sessions, stepProgress, auditEvents },
  };
}
