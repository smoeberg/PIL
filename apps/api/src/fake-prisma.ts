import { pianoLevelCatalog, type PrismaClient } from "@pil/database";

type LevelAreaRow = { id: string; levelId: number; position: number; name: string };
type LevelRow = { id: number; title: string; summary: string; areas: LevelAreaRow[] };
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
  const levels: LevelRow[] = pianoLevelCatalog.map((level) => ({
    id: level.number,
    title: level.title,
    summary: level.summary,
    areas: level.focusAreas.map((name, index) => ({
      id: `${level.number}-${index + 1}`,
      levelId: level.number,
      position: index + 1,
      name,
    })),
  }));

  const relationships: Record<string, { id: string; status: string; studentId: string }> = {};
  const pieceVersions: Record<string, { id: string; pieceId: string; version: number }> = {};
  const users: Record<string, { id: string }> = {};
  const assignments: AssignmentRow[] = [];
  const steps: AssignmentRow["steps"] = [];
  const sessions: SessionRow[] = [];
  const stepProgress: { id: string; sessionId: string; stepId: string; completed: boolean; updatedAt: Date }[] = [];
  const auditEvents: { actorId: string | null; action: string; resource: string; resourceId: string | null }[] = [];

  const prisma = {
    $disconnect: async () => {},

    pianoLevel: {
      findMany: async () => levels.map((level) => ({ ...level, areas: [...level.areas] })),
      findUnique: async ({ where }: { where: { id: number } }) => {
        const level = levels.find((item) => item.id === where.id);
        return level ? { ...level, areas: [...level.areas] } : null;
      },
    },

    teachingRelationship: {
      findUnique: async ({ where }: { where: { id: string } }) => relationships[where.id] ?? null,
    },

    pieceVersion: {
      findUnique: async ({ where }: { where: { id: string } }) => pieceVersions[where.id] ?? null,
    },

    user: {
      findUnique: async ({ where }: { where: { id: string } }) => users[where.id] ?? null,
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
      findMany: async () =>
        assignments.map((row) => ({
          ...row,
          passages: [...row.passages],
          steps: [...row.steps].sort((a, b) => a.position - b.position),
          pieceVersion: { ...pieceVersions[row.pieceVersionId], piece: { title: "Menuet i G", composer: "Christian Petzold" } },
        })),
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = assignments.find((item) => item.id === where.id);
        if (!row) return null;
        return {
          ...row,
          passages: [...row.passages],
          steps: [...row.steps].sort((a, b) => a.position - b.position),
          relationship: relationships[row.relationshipId],
          pieceVersion: { ...pieceVersions[row.pieceVersionId], piece: { title: "Menuet i G", composer: "Christian Petzold" } },
        };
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
      findMany: async ({ where }: { where?: { studentId?: string } }) =>
        sessions
          .filter((session) => !where?.studentId || session.studentId === where.studentId)
          .map((session) => ({
            ...session,
            progress: stepProgress.filter((item) => item.sessionId === session.id),
            assignment: {
              steps: steps.filter((step) => step.assignmentId === session.assignmentId),
            },
          })),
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
    prisma: prisma as unknown as PrismaClient & {
      assignment: { findUnique: any; findMany: any };
    },
    state: { relationships, pieceVersions, users, assignments, steps, sessions, stepProgress, auditEvents },
  };
}
