import { Prisma, pianoLevelCatalog, type PrismaClient } from "@pil/database";

type LevelAreaRow = { id: string; levelId: string; code: string; position: number; title: string };
type LevelRow = { id: string; number: number; title: string; description: string; areas: LevelAreaRow[] };
type UserRow = { id: string; displayName: string | null; email: string | null; status?: string; role?: string };
type ExternalIdentityRow = { id: string; userId: string; issuer: string; subject: string; createdAt: Date };
type ProfileRow = {
  id: string;
  studentId: string;
  currentLevelId: string;
  targetLevelId: string;
  createdAt: Date;
  updatedAt: Date;
};
type PlatformOperationsConfigRow = {
  id: number;
  hostingProvider: string | null;
  hostingRegion: string | null;
  databaseProvider: string | null;
  databaseRegion: string | null;
  storageProvider: string | null;
  storageRegion: string | null;
  backupProvider: string | null;
  backupRegion: string | null;
  emailProvider: string | null;
  emailRegion: string | null;
  rpoHours: number | null;
  rtoHours: number | null;
  retentionDays: number | null;
  updatedAt: Date;
};
type ProgressEvidenceRow = { id: string; profileId: string; studentId: string };
type AiProgressAssessmentRow = { id: string; profileId: string; actorId: string | null };
type TeacherProgressDecisionRow = { id: string; profileId: string; teacherId: string };
type InvitationOutboxRow = { id: string; relationshipId: string; status: string; templateVersion: number | null; attempts: number; nextAttemptAt: Date | null; leaseUntil: Date | null; lockedBy: string | null; lastError: string | null; sentAt: Date | null; createdAt: Date; updatedAt: Date };
type OrganizationInvitationRow = {
  id: string; organizationId: string; inviterId: string; email: string; role: string; tokenHash: string;
  status: string; expiresAt: Date; acceptedAt: Date | null; createdAt: Date; updatedAt: Date;
};
type OrganizationInvitationOutboxRow = {
  id: string; invitationId: string; tokenCiphertext: string; status: string; attempts: number;
  nextAttemptAt: Date | null; leaseUntil: Date | null; lockedBy: string | null; lastError: string | null;
  sentAt: Date | null; createdAt: Date; updatedAt: Date;
};
type OrganizationInvitationWhere = {
  id?: string; organizationId?: string; email?: string; status?: string; tokenHash?: string;
  expiresAt?: { gt: Date };
};
type OrganizationInvitationOutboxWhere = {
  id?: string; invitationId?: string; status?: string | { in: string[] }; lockedBy?: string;
  leaseUntil?: { lt: Date }; nextAttemptAt?: { lte: Date };
  OR?: [
    { status: string; nextAttemptAt: { lte: Date } },
    { status: string; nextAttemptAt: { lte: Date } },
    { status: string; leaseUntil: { lt: Date } },
  ];
};

type RelationshipRow = {
  id: string;
  status: string;
  teacherId: string;
  studentId: string;
  organizationId: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  invitationEmailStatus: string;
  invitationEmailAttempts: number;
  invitationEmailLastError: string | null;
  invitationEmailSentAt: Date | null;
  createdAt?: Date;
};
type PieceRow = { id: string; title: string; composer: string | null; createdById: string | null; createdAt: Date; versions: { id: string; pieceId: string; version: number; sourceKind: string }[] };
type AssignmentRow = {
  id: string;
  relationshipId: string;
  pieceVersionId: string;
  levelGoalId: string | null;
  createdById: string;
  title: string;
  instructions: string | null;
  dueAt: Date | null;
  lessonId?: string | null;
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
  reflectionSharedWithRelationshipId: string | null;
};
type TeacherNoteRow = { id: string; relationshipId: string; content: string; createdAt: Date; updatedAt: Date };
type ScheduledLessonRow = { id: string; relationshipId: string; startsAt: Date; endsAt: Date; timeZone: string; status: string; title: string | null; createdAt: Date; updatedAt: Date };
type TeacherLessonRecordRow = { id: string; relationshipId: string; lessonDate: Date; scheduledLessonId?: string | null; summary: string; observations: string; agreements: string; nextSteps: string; createdAt: Date };
type NoteRow = {
  id: string;
  studentId: string;
  assignmentId: string | null;
  anchor: unknown;
  content: string;
  createdAt: Date;
  updatedAt: Date;
};
type AudioAssetRow = {
  id: string;
  kind: string;
  uploaderId: string;
  assignmentId: string | null;
  pieceVersionId: string | null;
  anchor: unknown;
  format: string;
  durationSec: number | null;
  checksum: string | null;
  storageKey: string | null;
  provenance: string | null;
  rightsStatus: string;
  sharingScope: string;
  status: "DRAFT" | "UPLOADED";
  retentionUntil: Date | null;
  createdAt: Date;
};
type AnalysisJobRow = {
  id: string;
  audioAssetId: string;
  basePieceVersionId: string | null;
  studentScoreLayerRevisionId: string | null;
  engineName: string | null;
  engineVersion: string | null;
  status: string;
  phase: string;
  error: string | null;
  attempts: number;
  leaseUntil: Date | null;
  nextAttemptAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
type ObservationRow = {
  id: string;
  jobId: string;
  kind: string;
  anchor: unknown;
  confidence: number | null;
  payload: unknown;
  createdAt: Date;
};
type ObservationRequestRow = {
  id: string;
  jobId: string;
  key: string;
  payloadHash: string | null;
  observationIds: string[];
  createdAt: Date;
};
type InterpretationRow = {
  id: string;
  jobId: string;
  modelVersion: string | null;
  promptVersion: string | null;
  suggestion: string;
  adjustedSuggestion: string | null;
  status: string;
  decisionVersion: number;
  confidence: number | null;
  createdAt: Date;
  observationIds: string[];
};
type EmpiricalEventRow = {
  id: string;
  studentRef: string;
  action: string;
  context: unknown;
  sourceRef: string | null;
  occurredAt: Date;
  interpretationId: string | null;
  createdAt: Date;
};
type FeedbackRow = {
  id: string;
  studentId: string;
  assignmentId: string | null;
  createdById: string;
  source: string;
  content: string;
  status: string;
  audioAssetId: string | null;
  positionSec: number | null;
  anchor: unknown;
  createdAt: Date;
};
type PersonalGoalRow = {
  id: string;
  studentId: string;
  title: string;
  description: string | null;
  targetDate: Date | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
};
type PracticePreferenceRow = {
  studentId: string;
  minutesPerWeek: number;
  preferredDays: unknown;
  updatedAt: Date;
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
  const externalIdentities: ExternalIdentityRow[] = [];
  const organizations: { id: string; name: string; kind: string; contactPerson?: string | null; contactEmail?: string | null; contactPhone?: string | null; createdAt: Date }[] = [];
  const platformProfiles: { id: number; displayName: string | null; legalName: string | null; cvrNumber: string | null; addressLine1: string | null; postalCode: string | null; city: string | null; region: string | null; country: string | null; contactName: string | null; contactEmail: string | null; contactPhone: string | null; website: string | null; updatedAt: Date }[] = [];
  const platformOperationsConfigs: PlatformOperationsConfigRow[] = [];
  const memberships: { id: string; userId: string; organizationId: string; role: string; active: boolean; createdAt: Date }[] = [];
  const relationships: Record<string, RelationshipRow> = {};
  const notifications: { id: string; userId: string; type: string; title: string; body: string | null; href: string | null; createdAt: Date; readAt: Date | null }[] = [];
  const personalGoals: PersonalGoalRow[] = [];
  const practicePreferences: PracticePreferenceRow[] = [];
  const invitationEmailOutbox: InvitationOutboxRow[] = [];
  const organizationInvitations: any[] = [];
  const organizationInvitationEmailOutbox: any[] = [];
  const profiles: Record<string, ProfileRow> = {};
  const progressEvidence: ProgressEvidenceRow[] = [];
  const aiProgressAssessments: AiProgressAssessmentRow[] = [];
  const teacherProgressDecisions: TeacherProgressDecisionRow[] = [];
  const levelGoals: Record<string, { id: string; code: string; title: string; areaId: string; area: { id: string; code: string; title: string; levelId: string } }> = {};
  const pieces: Record<string, PieceRow> = {};
  const pieceVersions: Record<string, { id: string; pieceId: string; version: number; sourceKind: string; sourceRef?: string | null; checksum?: string | null }> = {};
  const sourceAssets: { id: string; pieceVersionId: string; kind: string; storageKey: string | null; sourceRef: string | null; checksum: string | null; createdAt: Date }[] = [];
  const musicStructures: Record<string, { id: string; pieceVersionId: string; version: number; measures: unknown; events: unknown }> = {};
  const assignments: AssignmentRow[] = [];
  const scoreLayers: { id: string; assignmentId: string; kind: "TEACHER" | "STUDENT"; basePieceVersionId: string; currentRevision: number; createdById: string; createdAt: Date }[] = [];
  const scoreLayerRevisions: { id: string; layerId: string; revision: number; content: unknown; createdById: string; parentRevisionId: string | null; createdAt: Date }[] = [];
  const scoreLayerProposals: { id: string; layerId: string; targetRevisionId: string; changes: unknown; reason: string | null; status: string; createdById: string; decidedById: string | null; decidedAt: Date | null; acceptedRevisionId: string | null; createdAt: Date }[] = [];
  const steps: AssignmentRow["steps"] = [];
  const sessions: SessionRow[] = [];
  const stepProgress: { id: string; sessionId: string; stepId: string; completed: boolean; updatedAt: Date }[] = [];
  const auditEvents: { id: string; actorId: string | null; action: string; resource: string; resourceId: string | null; occurredAt: Date; metadata: unknown }[] = [];
  const notes: NoteRow[] = [];
  const teacherNotes: TeacherNoteRow[] = [];
  const teacherLessonRecords: TeacherLessonRecordRow[] = [];
  const scheduledLessons: ScheduledLessonRow[] = [];
  const audioAssets: AudioAssetRow[] = [];
  const storageDeletionJobs: {
    id: string;
    storageKey: string;
    status: string;
    attempts: number;
    nextAttemptAt: Date;
    leaseUntil: Date | null;
    lockedBy: string | null;
    lastError: string | null;
    completedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }[] = [];
  const analysisJobs: AnalysisJobRow[] = [];
  const observations: ObservationRow[] = [];
  const observationRequests: ObservationRequestRow[] = [];
  const interpretations: InterpretationRow[] = [];
  const empiricalEvents: EmpiricalEventRow[] = [];
  const feedback: FeedbackRow[] = [];
  const loginTokens: { id: string; userId: string; tokenHash: string; expiresAt: Date; usedAt: Date | null; createdAt: Date }[] = [];
  const accessGrants: { id: string; studentId: string; teacherId: string; status: string; createdAt: Date; updatedAt: Date }[] = [];
  const messageThreads: { id:string; teacherId:string; studentId:string; createdAt:Date; updatedAt:Date }[]=[];
  const messages: { id:string; threadId:string; senderId:string; body:string; readAt:Date|null; createdAt:Date }[]=[];

  const feedbackAudioAssetView = (assetId: string | null) => {
    if (!assetId) return null;
    const asset = audioAssets.find((item) => item.id === assetId);
    return asset ? { id: asset.id, format: asset.format, durationSec: asset.durationSec } : null;
  };

  const grantView = (row: { id: string; studentId: string; teacherId: string; status: string; createdAt: Date; updatedAt: Date }) => ({
    ...row,
    student: users[row.studentId] ?? null,
    teacher: users[row.teacherId] ?? null,
  });

  const assertSingleActiveTeacher = (studentId: string, exceptId: string) => {
    const clash = Object.values(relationships).some(
      (link) => link.studentId === studentId && link.status === "ACTIVE" && link.id !== exceptId,
    );
    if (clash) {
      const error = new Error("Unique constraint failed on the fields: (`TeachingRelationship_one_active_per_student`)") as Error & { code: string };
      error.code = "P2002";
      throw error;
    }
  };

  const assignmentIncludes = (row: AssignmentRow) => ({
    ...row,
    levelGoal: row.levelGoalId ? levelGoals[row.levelGoalId] ?? null : null,
    passages: [...row.passages],
    steps: [...row.steps].sort((a, b) => a.position - b.position),
    relationship: relationships[row.relationshipId],
    pieceVersion: {
      ...pieceVersions[row.pieceVersionId],
      piece: pieces[pieceVersions[row.pieceVersionId]?.pieceId ?? ""] ?? { title: "Menuet i G", composer: "Christian Petzold" },
    },
  });

  const withLevels = (row: ProfileRow) => ({
    ...row,
    currentLevel: levels.find((level) => level.id === row.currentLevelId) ?? null,
    targetLevel: levels.find((level) => level.id === row.targetLevelId) ?? null,
  });

  const prisma = {
    $disconnect: async () => {},
    $queryRaw: async (query: TemplateStringsArray, ...values: unknown[]) => {
      const sql = query.join("?");
      if (sql.includes('FROM "TeachingRelationship"')) {
        // Session routes lock the relationship through its assignment. Resolve
        // the assignment UUID first; direct relationship locks still use values[0].
        const assignmentRelationshipId = sql.includes('SELECT "relationshipId"')
          ? assignments.find((item) => item.id === String(values[0]))?.relationshipId
          : undefined;
        const relationshipId = assignmentRelationshipId ?? String(values[0]);
        const relationship = relationships[relationshipId];
        return relationship
          ? [{
              id: relationship.id,
              teacherId: relationship.teacherId,
              studentId: relationship.studentId,
              status: relationship.status,
            }]
          : [];
      }
      if (sql.includes('FROM "ScoreLayer"')) {
        if (sql.includes('WHERE "id" =')) {
          const layer = scoreLayers.find((item) => item.id === String(values[0]));
          return layer ? [{ id: layer.id, currentRevision: layer.currentRevision }] : [];
        }
        const assignmentId = values[0] as string;
        const layer = scoreLayers.find((item) => item.assignmentId === assignmentId && item.kind === "STUDENT");
        return layer ? [{ id: layer.id }] : [];
      }
      return [{ id: values[0] as string }];
    },

    pianoLevel: {
      findMany: async () => levels.map((level) => ({ ...level, areas: [...level.areas] })),
      findUnique: async ({ where }: { where: { number: number } }) => {
        const level = levels.find((item) => item.number === where.number);
        return level ? { ...level, areas: [...level.areas] } : null;
      },
    },

    studentLevelProfile: {
      upsert: async ({ where, create, update }: { where: { studentId: string }; create: { studentId: string; currentLevelId: string; targetLevelId: string }; update?: { currentLevelId?: string; targetLevelId?: string } }) => {
        const existing = Object.values(profiles).find((row) => row.studentId === where.studentId);
        if (existing) {
          if (update?.currentLevelId !== undefined) existing.currentLevelId = update.currentLevelId;
          if (update?.targetLevelId !== undefined) existing.targetLevelId = update.targetLevelId;
          existing.updatedAt = new Date();
          return withLevels(existing);
        }
        const row: ProfileRow = {
          id: crypto.randomUUID(),
          studentId: create.studentId,
          currentLevelId: create.currentLevelId,
          targetLevelId: create.targetLevelId,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        profiles[row.id] = row;
        return withLevels(row);
      },
      findUnique: async ({ where }: { where: { studentId: string } }) => {
        const row = Object.values(profiles).find((item) => item.studentId === where.studentId);
        return row ? withLevels(row) : null;
      },
      findFirst: async ({ where }: { where: { studentId?: string } }) => {
        const row = Object.values(profiles).find((item) => !where.studentId || item.studentId === where.studentId);
        return row ? withLevels(row) : null;
      },
      deleteMany: async ({ where }: { where: { studentId: string } }) => {
        const ids = new Set(Object.values(profiles).filter((row) => row.studentId === where.studentId).map((row) => row.id));
        for (const id of ids) delete profiles[id];
        for (let index = progressEvidence.length - 1; index >= 0; index -= 1) {
          if (ids.has(progressEvidence[index].profileId)) progressEvidence.splice(index, 1);
        }
        for (let index = aiProgressAssessments.length - 1; index >= 0; index -= 1) {
          if (ids.has(aiProgressAssessments[index].profileId)) aiProgressAssessments.splice(index, 1);
        }
        for (let index = teacherProgressDecisions.length - 1; index >= 0; index -= 1) {
          if (ids.has(teacherProgressDecisions[index].profileId)) teacherProgressDecisions.splice(index, 1);
        }
        return { count: ids.size };
      },
    },
    teacherProgressDecision: {
      deleteMany: async ({ where }: { where: { teacherId: string } }) => {
        const before = teacherProgressDecisions.length;
        for (let index = teacherProgressDecisions.length - 1; index >= 0; index -= 1) {
          if (teacherProgressDecisions[index].teacherId === where.teacherId) teacherProgressDecisions.splice(index, 1);
        }
        return { count: before - teacherProgressDecisions.length };
      },
    },
    aiProgressAssessment: {
      deleteMany: async ({ where }: { where: { actorId: string } }) => {
        const before = aiProgressAssessments.length;
        for (let index = aiProgressAssessments.length - 1; index >= 0; index -= 1) {
          if (aiProgressAssessments[index].actorId === where.actorId) aiProgressAssessments.splice(index, 1);
        }
        return { count: before - aiProgressAssessments.length };
      },
    },

    membership: {
      findMany: async ({ where, orderBy }: { where: { userId?: string; organizationId?: string; role?: string; active?: boolean }; select?: Record<string, unknown>; orderBy?: unknown }) => {
        const rows = memberships.filter((item) =>
          (!where.userId || item.userId === where.userId) &&
          (!where.organizationId || item.organizationId === where.organizationId) &&
          (!where.role || item.role === where.role) &&
          (where.active === undefined || item.active === where.active),
        );
        if (orderBy) rows.sort((a, b) => a.role.localeCompare(b.role) || a.createdAt.getTime() - b.createdAt.getTime());
        return rows.map((item) => ({
          ...item,
          organization: organizations.find((org) => org.id === item.organizationId) ?? null,
          user: users[item.userId] ? { ...users[item.userId], status: users[item.userId].status ?? "ACTIVE" } : null,
        }));
      },
      findFirst: async ({ where }: { where: { id?: string; userId?: string; organizationId?: string; role?: string; active?: boolean } }) => {
        const row = memberships.find((item) =>
          (!where.id || item.id === where.id) &&
          (!where.userId || item.userId === where.userId) &&
          (!where.organizationId || item.organizationId === where.organizationId) &&
          (!where.role || item.role === where.role) &&
          (where.active === undefined || item.active === where.active));
        return row ? { ...row } : null;
      },
      upsert: async ({ where, create, update }: { where: { userId_organizationId_role: { userId: string; organizationId: string; role: string } }; create: { userId: string; organizationId: string; role: string; active: boolean }; update: { active?: boolean } }) => {
        const key = where.userId_organizationId_role;
        let row = memberships.find((item) => item.userId === key.userId && item.organizationId === key.organizationId && item.role === key.role);
        if (row) Object.assign(row, update);
        else {
          row = { id: crypto.randomUUID(), ...create, createdAt: new Date() };
          memberships.push(row);
        }
        return { ...row };
      },
      updateMany: async ({ where, data }: { where: { id?: string; userId?: string; organizationId?: string; active?: boolean; role?: string }; data: { active?: boolean; role?: string } }) => {
        const matches = memberships.filter((item) =>
          (!where.id || item.id === where.id) &&
          (!where.userId || item.userId === where.userId) &&
          (!where.organizationId || item.organizationId === where.organizationId) &&
          (where.active === undefined || item.active === where.active) &&
          (!where.role || item.role === where.role));
        for (const item of matches) Object.assign(item, data);
        return { count: matches.length };
      },
      count: async ({ where }: { where: { organizationId: string; active?: boolean; role?: string } }) =>
        memberships.filter((item) => item.organizationId === where.organizationId &&
          (where.active === undefined || item.active === where.active) &&
          (!where.role || item.role === where.role)).length,
    },

    externalIdentity: {
      deleteMany: async ({ where }: { where: { userId: string } }) => {
        const before = externalIdentities.length;
        for (let index = externalIdentities.length - 1; index >= 0; index -= 1) {
          if (externalIdentities[index].userId === where.userId) externalIdentities.splice(index, 1);
        }
        return { count: before - externalIdentities.length };
      },
    },

    user: {
      findFirst: async ({ where }: { where: { email: string; status?: string } }) => {
        const row = Object.values(users).find((user) => user.email === where.email && (user.status ?? "ACTIVE") === "ACTIVE");
        return row ? { ...row, status: row.status ?? "ACTIVE", role: row.role ?? "STUDENT" } : null;
      },
      findUnique: async ({ where }: { where: { id?: string; email?: string } }) => {
        const row = where.id ? users[where.id] : Object.values(users).find((user) => user.email === where.email);
        return row ? { ...row, status: row.status ?? "ACTIVE", role: row.role ?? "STUDENT" } : null;
      },
      findMany: async ({ where = {}, skip = 0, take }: {
        where?: {
          role?: string; status?: string;
          OR?: { displayName?: { contains: string; mode?: string }; email?: { contains: string; mode?: string } }[];
        };
        skip?: number; take?: number;
      } = {}) => {
        const contains = (value: string | null | undefined, needle: string) =>
          value?.toLocaleLowerCase().includes(needle.toLocaleLowerCase()) ?? false;
        const rows = Object.values(users).filter((user) =>
          (!where.role || user.role === where.role) &&
          (!where.status || (user.status ?? "ACTIVE") === where.status) &&
          (!where.OR || where.OR.some((condition) =>
            condition.displayName ? contains(user.displayName, condition.displayName.contains)
              : condition.email ? contains(user.email, condition.email.contains) : false,
          )),
        ).sort((a, b) => (a.displayName ?? "").localeCompare(b.displayName ?? "") ||
          (a.email ?? "").localeCompare(b.email ?? ""));
        return rows.slice(skip, take === undefined ? undefined : skip + take)
          .map((user) => ({ ...user, status: user.status ?? "ACTIVE", role: user.role ?? "STUDENT" }));
      },
      count: async ({ where = {} }: {
        where?: {
          role?: string; status?: string;
          OR?: { displayName?: { contains: string; mode?: string }; email?: { contains: string; mode?: string } }[];
        };
      } = {}) => {
        const contains = (value: string | null | undefined, needle: string) =>
          value?.toLocaleLowerCase().includes(needle.toLocaleLowerCase()) ?? false;
        return Object.values(users).filter((user) =>
          (!where.role || user.role === where.role) &&
          (!where.status || (user.status ?? "ACTIVE") === where.status) &&
          (!where.OR || where.OR.some((condition) =>
            condition.displayName ? contains(user.displayName, condition.displayName.contains)
              : condition.email ? contains(user.email, condition.email.contains) : false,
          )),
        ).length;
      },
      update: async ({ where, data }: { where: { id: string }; data: { status?: string; displayName?: string | null; email?: string | null; role?: string } }) => {
        const row = users[where.id];
        if (!row) return null;
        if (data.status !== undefined) row.status = data.status;
        if (data.displayName !== undefined) row.displayName = data.displayName;
        if (data.email !== undefined) row.email = data.email;
        if (data.role !== undefined) row.role = data.role;
        return { ...row, status: row.status ?? "ACTIVE", role: row.role ?? "STUDENT" };
      },
      create: async ({ data }: { data: { displayName?: string | null; email: string; role?: string } }) => {
        const row: UserRow = {
          id: crypto.randomUUID(),
          displayName: data.displayName ?? data.email.split("@")[0],
          email: data.email,
          status: "ACTIVE",
          role: data.role ?? "STUDENT",
        };
        users[row.id] = row;
        return { ...row, status: row.status, role: row.role };
      },
    },

    emailTemplate: {
      findUnique: async () => null,
    },

    invitationEmailOutbox: {
      create: async ({ data }: { data: { relationshipId: string; status?: string; nextAttemptAt?: Date; templateVersion?: number | null } }) => {
        const row: InvitationOutboxRow = {
          id: crypto.randomUUID(),
          relationshipId: data.relationshipId,
          status: data.status ?? "PENDING",
          templateVersion: data.templateVersion ?? null,
          attempts: 0,
          nextAttemptAt: data.nextAttemptAt ?? new Date(),
          leaseUntil: null,
          lockedBy: null,
          lastError: null,
          sentAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        invitationEmailOutbox.push(row);
        return { ...row };
      },
      findUnique: async ({ where }: { where: { id?: string; relationshipId?: string } }) => {
        const row = invitationEmailOutbox.find((item) =>
          (where.id !== undefined && item.id === where.id) ||
          (where.relationshipId !== undefined && item.relationshipId === where.relationshipId),
        );
        return row ? { ...row } : null;
      },
      updateMany: async ({ where, data }: { where: { id: string; status?: string }; data: Partial<InvitationOutboxRow> }) => {
        const row = invitationEmailOutbox.find((item) => item.id === where.id && (!where.status || item.status === where.status));
        if (!row) return { count: 0 };
        Object.assign(row, data, { updatedAt: new Date() });
        return { count: 1 };
      },
    },

    organizationInvitation: {
      create: async ({ data }: { data: Omit<OrganizationInvitationRow, "id" | "status" | "acceptedAt" | "createdAt" | "updatedAt"> }) => {
        const row: OrganizationInvitationRow = {
          id: crypto.randomUUID(), status: "PENDING", acceptedAt: null, createdAt: new Date(), updatedAt: new Date(), ...data,
        };
        organizationInvitations.push(row);
        return { ...row };
      },
      findFirst: async ({ where }: { where: OrganizationInvitationWhere }) => {
        const row = organizationInvitations.find((item) =>
          (!where.id || item.id === where.id) &&
          (!where.organizationId || item.organizationId === where.organizationId) &&
          (!where.email || item.email === where.email) &&
          (!where.status || item.status === where.status) &&
          (!where.expiresAt?.gt || item.expiresAt > where.expiresAt.gt));
        return row ? { ...row } : null;
      },
      findUnique: async ({ where, include }: { where: { id?: string; tokenHash?: string }; include?: { organization?: unknown; inviter?: unknown } }) => {
        const row = organizationInvitations.find((item) =>
          (where.id !== undefined && item.id === where.id) ||
          (where.tokenHash !== undefined && item.tokenHash === where.tokenHash));
        if (!row) return null;
        const organization = organizations.find((item) => item.id === row.organizationId) ?? null;
        const inviter = users[row.inviterId] ?? null;
        return { ...row, ...(include?.organization ? { organization } : {}), ...(include?.inviter ? { inviter } : {}) };
      },
      count: async ({ where }: { where: OrganizationInvitationWhere }) => organizationInvitations.filter((item) =>
        item.organizationId === where.organizationId &&
        (!where.status || item.status === where.status) &&
        (!where.expiresAt?.gt || item.expiresAt > where.expiresAt.gt)).length,
      findMany: async ({ where, include, orderBy }: { where: OrganizationInvitationWhere; include?: { outbox?: unknown }; orderBy?: unknown }) => {
        const rows = organizationInvitations.filter((item) => item.organizationId === where.organizationId);
        if (orderBy) rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return rows.map((row) => ({
          ...row,
          ...(include?.outbox ? { outbox: organizationInvitationEmailOutbox.find((item) => item.invitationId === row.id) ?? null } : {}),
        }));
      },
      updateMany: async ({ where, data }: { where: OrganizationInvitationWhere; data: Partial<OrganizationInvitationRow> }) => {
        const row = organizationInvitations.find((item) =>
          item.id === where.id &&
          (!where.status || item.status === where.status) &&
          (!where.expiresAt?.gt || item.expiresAt > where.expiresAt.gt));
        if (!row) return { count: 0 };
        Object.assign(row, data, { updatedAt: new Date() });
        return { count: 1 };
      },
      deleteMany: async ({ where }: { where: { inviterId?: string; email?: string } }) => {
        const ids = new Set(organizationInvitations
          .filter((item) =>
            (where.inviterId === undefined || item.inviterId === where.inviterId) &&
            (where.email === undefined || item.email === where.email))
          .map((item) => item.id));
        for (let index = organizationInvitations.length - 1; index >= 0; index -= 1) {
          if (ids.has(organizationInvitations[index].id)) organizationInvitations.splice(index, 1);
        }
        for (let index = organizationInvitationEmailOutbox.length - 1; index >= 0; index -= 1) {
          if (ids.has(organizationInvitationEmailOutbox[index].invitationId)) organizationInvitationEmailOutbox.splice(index, 1);
        }
        return { count: ids.size };
      },
    },

    organizationInvitationEmailOutbox: {
      create: async ({ data }: { data: Pick<OrganizationInvitationOutboxRow, "invitationId" | "tokenCiphertext"> & Partial<Pick<OrganizationInvitationOutboxRow, "status" | "nextAttemptAt">> }) => {
        const row: OrganizationInvitationOutboxRow = {
          id: crypto.randomUUID(), status: "PENDING", attempts: 0, nextAttemptAt: new Date(), leaseUntil: null,
          lockedBy: null, lastError: null, sentAt: null, createdAt: new Date(), updatedAt: new Date(), ...data,
        };
        organizationInvitationEmailOutbox.push(row);
        return { ...row };
      },
      findFirst: async ({ where }: { where: { OR: NonNullable<OrganizationInvitationOutboxWhere["OR"]> } }) => {
        const row = organizationInvitationEmailOutbox.find((item) =>
          (item.status === "PENDING" && item.nextAttemptAt !== null && item.nextAttemptAt <= where.OR[0].nextAttemptAt.lte) ||
          (item.status === "FAILED" && item.nextAttemptAt !== null && item.nextAttemptAt <= where.OR[1].nextAttemptAt.lte) ||
          (item.status === "PROCESSING" && item.leaseUntil !== null && item.leaseUntil < where.OR[2].leaseUntil.lt));
        return row ? { ...row } : null;
      },
      findUnique: async ({ where, include }: { where: { id: string }; include?: { invitation?: unknown } }) => {
        const row = organizationInvitationEmailOutbox.find((item) => item.id === where.id);
        if (!row) return null;
        const invitation = organizationInvitations.find((item) => item.id === row.invitationId);
        if (!invitation) return null;
        const organization = organizations.find((item) => item.id === invitation.organizationId) ?? null;
        const inviter = users[invitation.inviterId] ?? null;
        return { ...row, ...(include?.invitation ? { invitation: { ...invitation, organization, inviter } } : {}) };
      },
      updateMany: async ({ where, data }: { where: OrganizationInvitationOutboxWhere; data: Omit<Partial<OrganizationInvitationOutboxRow>, "attempts"> & { attempts?: number | { increment: number } } }) => {
        const row = organizationInvitationEmailOutbox.find((item) =>
          (!where.id || item.id === where.id) &&
          (!where.invitationId || item.invitationId === where.invitationId) &&
          (!where.status || (typeof where.status === "string" ? item.status === where.status : where.status.in.includes(item.status))) &&
          (!where.leaseUntil?.lt || (item.leaseUntil !== null && item.leaseUntil < where.leaseUntil.lt)) &&
          (!where.nextAttemptAt?.lte || (item.nextAttemptAt !== null && item.nextAttemptAt <= where.nextAttemptAt.lte)) &&
          (!where.lockedBy || item.lockedBy === where.lockedBy));
        if (!row) return { count: 0 };
        const attemptUpdate = data.attempts;
        const updates = {
          ...data,
          attempts: typeof attemptUpdate === "object" && attemptUpdate !== null
            ? row.attempts + attemptUpdate.increment
            : attemptUpdate ?? row.attempts,
        };
        Object.assign(row, updates, { updatedAt: new Date() });
        return { count: 1 };
      },
    },

    platformProfile: {
      findUnique: async ({ where }: { where: { id: number } }) => platformProfiles.find((item) => item.id === where.id) ?? null,
      upsert: async ({ where, create, update }: { where: { id: number }; create: Omit<(typeof platformProfiles)[number], "updatedAt">; update: Partial<Omit<(typeof platformProfiles)[number], "id" | "updatedAt">> }) => {
        let row = platformProfiles.find((item) => item.id === where.id);
        if (row) Object.assign(row, update, { updatedAt: new Date() });
        else { row = { ...create, updatedAt: new Date() }; platformProfiles.push(row); }
        return { ...row };
      },
    },

    platformOperationsConfig: {
      findUnique: async ({ where }: { where: { id: number } }) => platformOperationsConfigs.find((item) => item.id === where.id) ?? null,
      upsert: async ({ where, create, update }: { where: { id: number }; create: Omit<PlatformOperationsConfigRow, "updatedAt">; update: Partial<Omit<PlatformOperationsConfigRow, "id" | "updatedAt">> }) => {
        let row = platformOperationsConfigs.find((item) => item.id === where.id);
        if (row) Object.assign(row, update, { updatedAt: new Date() });
        else { row = { ...create, updatedAt: new Date() }; platformOperationsConfigs.push(row); }
        return { ...row };
      },
    },

    organization: {
      create: async ({ data }: { data: { id?: string; name: string; kind: string } }) => {
        const row = { id: data.id ?? crypto.randomUUID(), name: data.name, kind: data.kind, contactPerson: null, contactEmail: null, contactPhone: null, createdAt: new Date() };
        organizations.push(row);
        return { ...row };
      },
      findMany: async ({ where, orderBy, skip = 0, take = 50, select }: { where?: { name?: { contains?: string; mode?: string } }; orderBy?: unknown; skip?: number; take?: number; select?: Record<string, boolean> }) => {
        const search = where?.name?.contains?.toLocaleLowerCase();
        let rows = organizations.filter((item) => !search || item.name.toLocaleLowerCase().includes(search));
        if (orderBy) rows = [...rows].sort((a, b) => a.name.localeCompare(b.name));
        return rows.slice(skip, skip + take).map((row) => select
          ? Object.fromEntries(Object.keys(select).filter((key) => select[key]).map((key) => [key, row[key as keyof typeof row]]))
          : { ...row });
      },
      count: async ({ where }: { where?: { name?: { contains?: string; mode?: string } } }) => {
        const search = where?.name?.contains?.toLocaleLowerCase();
        return organizations.filter((item) => !search || item.name.toLocaleLowerCase().includes(search)).length;
      },
      update: async ({ where, data, select }: { where: { id: string }; data: { name?: string; contactPerson?: string | null; contactEmail?: string | null; contactPhone?: string | null }; select?: Record<string, boolean> }) => {
        const row = organizations.find((item) => item.id === where.id);
        if (!row) throw new Error("Record not found");
        Object.assign(row, data);
        return select ? Object.fromEntries(Object.keys(select).filter((key) => select[key]).map((key) => [key, row[key as keyof typeof row]])) : { ...row };
      },
    },

    teachingRelationship: {
      count: async ({ where }: { where?: { organizationId?: string | null; status?: string } }) =>
        Object.values(relationships).filter((item) =>
          (where?.organizationId === undefined || item.organizationId === where.organizationId) &&
          (where?.status === undefined || item.status === where.status)).length,
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = relationships[where.id];
        return row ? { ...row, teacher: users[row.teacherId] ?? null, student: users[row.studentId] ?? null } : null;
      },
      create: async ({ data }: { data: { teacherId: string; studentId: string; status?: string; organizationId?: string | null } }) => {
        const row: RelationshipRow = {
          id: crypto.randomUUID(),
          teacherId: data.teacherId,
          studentId: data.studentId,
          organizationId: data.organizationId ?? null,
          status: data.status ?? "PENDING",
          startsAt: null,
          endsAt: null,
          invitationEmailStatus: data.status === "PENDING" ? "QUEUED" : "NOT_SENT",
          invitationEmailAttempts: 0,
          invitationEmailLastError: null,
          invitationEmailSentAt: null,
        };
        if (row.status === "ACTIVE") assertSingleActiveTeacher(row.studentId, row.id);
        relationships[row.id] = row;
        return {
          ...row,
          teacher: users[row.teacherId] ?? null,
          student: users[row.studentId] ?? null,
        };
      },
      update: async ({ where, data }: { where: { id: string }; data: { status?: string; startsAt?: Date; endsAt?: Date; invitationEmailStatus?: string; invitationEmailAttempts?: number | { increment: number }; invitationEmailLastError?: string | null; invitationEmailSentAt?: Date | null } }) => {
        const row = relationships[where.id];
        if (!row) throw new Error("Record not found");
        if (data.status !== undefined) row.status = data.status;
        if (row.status === "ACTIVE") assertSingleActiveTeacher(row.studentId, row.id);
        if (data.startsAt !== undefined) row.startsAt = data.startsAt;
        if (data.endsAt !== undefined) row.endsAt = data.endsAt;
        if (data.invitationEmailStatus !== undefined) row.invitationEmailStatus = data.invitationEmailStatus;
        if (data.invitationEmailAttempts !== undefined) row.invitationEmailAttempts = typeof data.invitationEmailAttempts === "object" ? row.invitationEmailAttempts + data.invitationEmailAttempts.increment : data.invitationEmailAttempts;
        if (data.invitationEmailLastError !== undefined) row.invitationEmailLastError = data.invitationEmailLastError;
        if (data.invitationEmailSentAt !== undefined) row.invitationEmailSentAt = data.invitationEmailSentAt;
        return {
          ...row,
          teacher: users[row.teacherId] ?? null,
          student: users[row.studentId] ?? null,
        };
      },
      findFirst: async ({ where }: { where: { id?: string; status?: string | { in: string[] }; teacherId?: string; studentId?: string; organizationId?: string | null; OR?: { teacherId?: string; studentId?: string }[] } }) => {
        const statuses = typeof where.status === "string" ? [where.status] : (where.status?.in ?? []);
        return (
          Object.values(relationships).find((link) => {
            if (where.id !== undefined && link.id !== where.id) return false;
            if (statuses.length > 0 && !statuses.includes(link.status)) return false;
            if (where.organizationId !== undefined && link.organizationId !== where.organizationId) return false;
            if (where.teacherId !== undefined && link.teacherId !== where.teacherId) return false;
            if (where.studentId !== undefined && link.studentId !== where.studentId) return false;
            if (where.OR?.length) {
              return where.OR.some((clause) =>
                (clause.teacherId === undefined || link.teacherId === clause.teacherId) &&
                (clause.studentId === undefined || link.studentId === clause.studentId),
              );
            }
            return true;
          }) ?? null
        );
      },
      updateMany: async ({ where, data }: { where: { id?: string; teacherId?: string; studentId?: string; status?: string; OR?: { teacherId?: string; studentId?: string }[] }; data: { status?: string; endsAt?: Date } }) => {
        const teacherFilter = where.OR?.find((clause) => "teacherId" in clause)?.teacherId;
        const studentFilter = where.OR?.find((clause) => "studentId" in clause)?.studentId;
        let count = 0;
        for (const row of Object.values(relationships)) {
          if (where.id !== undefined && row.id !== where.id) continue;
          if (where.studentId !== undefined && row.studentId !== where.studentId) continue;
          if (where.teacherId !== undefined && row.teacherId !== where.teacherId) continue;
          if (where.status && row.status !== where.status) continue;
          if (teacherFilter !== undefined && row.teacherId !== teacherFilter && row.studentId !== studentFilter) continue;
          if (data.status !== undefined) row.status = data.status;
          if (data.endsAt !== undefined) row.endsAt = data.endsAt;
          count += 1;
        }
        return { count };
      },
      findMany: async ({ where, select }: { where: { status?: string; organizationId?: string; OR?: { teacherId?: string; studentId?: string }[] }; select?: Record<string, unknown> }) => {
        const teacherFilter = where.OR?.find((clause) => "teacherId" in clause)?.teacherId;
        const studentFilter = where.OR?.find((clause) => "studentId" in clause)?.studentId;
        return Object.values(relationships)
          .filter((link) => !where.status || link.status === where.status)
          .filter((link) => !where.organizationId || link.organizationId === where.organizationId)
          .filter((link) => !where.OR || link.teacherId === teacherFilter || link.studentId === studentFilter)
          .map((link) => select ? { id: link.id } : ({
            ...link,
            teacher: users[link.teacherId] ?? null,
            student: users[link.studentId] ?? null,
          }));
      },
    },

    piece: {
      findMany: async ({ where, orderBy }: { where?: Record<string, any>; orderBy?: Record<string, string> } = {}) => {
        let list = Object.values(pieces);
        const orClauses: Record<string, any>[] = where?.OR ?? [];
        if (orClauses.length > 0) {
          const createdById = orClauses.find((clause) => "createdById" in clause)?.createdById;
          const relationshipClause = orClauses.find(
            (clause) => clause.versions?.some?.assignments?.some?.relationship,
          )?.versions.some.assignments.some.relationship;
          const relationshipSubClauses: Record<string, any>[] = relationshipClause?.OR ?? [];
          const relationshipMatches = (relationshipId: string) => {
            if (relationshipSubClauses.length === 0) return true;
            const link = relationships[relationshipId];
            if (!link) return false;
            return relationshipSubClauses.some((sub) => {
              if (sub.teacherId !== undefined) {
                if (link.teacherId !== sub.teacherId) return false;
                if (sub.status !== undefined && link.status !== sub.status) return false;
                return true;
              }
              if (sub.studentId !== undefined) {
                if (typeof sub.studentId === "string") return link.studentId === sub.studentId;
                return sub.studentId.in.includes(link.studentId);
              }
              return false;
            });
          };
          const allowed = new Set<string>();
          if (createdById !== undefined) {
            for (const piece of list) {
              if (piece.createdById === createdById) allowed.add(piece.id);
            }
          }
          if (relationshipSubClauses.length > 0) {
            const relationshipIds = new Set(
              Object.values(relationships)
                .filter((link) => relationshipMatches(link.id))
                .map((link) => link.id),
            );
            for (const assignment of Object.values(assignments)) {
              if (!relationshipIds.has(assignment.relationshipId)) continue;
              const pieceId = pieceVersions[assignment.pieceVersionId]?.pieceId;
              if (pieceId) allowed.add(pieceId);
            }
          }
          list = list.filter((piece) => allowed.has(piece.id));
        }
        if (orderBy?.createdAt === "asc") {
          list = [...list].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        }
        return list.map((piece) => ({ ...piece, versions: [...piece.versions] }));
      },
      create: async ({ data }: { data: { title: string; composer?: string | null; createdById?: string | null } }) => {
        const row: PieceRow = {
          id: crypto.randomUUID(),
          title: data.title,
          composer: data.composer ?? null,
          createdById: data.createdById ?? null,
          createdAt: new Date(),
          versions: [],
        };
        pieces[row.id] = row;
        return { ...row, versions: [] };
      },
    },

    pieceVersion: {
      findUnique: async ({ where, include }: { where: { id: string }; include?: { piece?: unknown } }) => {
        const row = pieceVersions[where.id];
        if (!row) return null;
        if (include?.piece) {
          const piece = pieces[row.pieceId];
          return { ...row, piece: piece ? { createdById: piece.createdById } : null };
        }
        return { ...row };
      },
      update: async ({ where, data }: { where: { id: string }; data: { sourceKind?: string; sourceRef?: string | null; checksum?: string | null } }) => {
        const row = pieceVersions[where.id];
        if (!row) return null;
        if (data.sourceKind !== undefined) row.sourceKind = data.sourceKind;
        if (data.sourceRef !== undefined) row.sourceRef = data.sourceRef;
        if (data.checksum !== undefined) row.checksum = data.checksum;
        return { ...row };
      },
      create: async ({ data, include }: { data: { pieceId: string; version?: number; sourceKind: string }; include?: Record<string, any> }) => {
        const row = {
          id: crypto.randomUUID(),
          pieceId: data.pieceId,
          version: data.version ?? 1,
          sourceKind: data.sourceKind,
        };
        pieceVersions[row.id] = row;
        pieces[row.pieceId]?.versions.push(row);
        if (include?.piece) {
          const piece = pieces[row.pieceId];
          if (piece) {
            return { ...row, piece: { ...piece, versions: [...piece.versions] } };
          }
        }
        return { ...row };
      },
    },

    assignment: {
      count: async ({ where }: { where?: { pieceVersionId?: string } } = {}) =>
        assignments.filter((row) => !where?.pieceVersionId || row.pieceVersionId === where.pieceVersionId).length,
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
        for (const layerData of data.scoreLayers?.create ?? []) {
          const layer = {
            id: crypto.randomUUID(),
            assignmentId: id,
            kind: layerData.kind as "TEACHER" | "STUDENT",
            basePieceVersionId: layerData.basePieceVersionId,
            currentRevision: layerData.currentRevision ?? 1,
            createdById: layerData.createdById,
            createdAt: new Date(),
          };
          scoreLayers.push(layer);
          const revisionData = layerData.revisions?.create;
          if (revisionData) {
            scoreLayerRevisions.push({
              id: crypto.randomUUID(),
              layerId: layer.id,
              revision: revisionData.revision,
              content: revisionData.content,
              createdById: revisionData.createdById,
              parentRevisionId: null,
              createdAt: new Date(),
            });
          }
        }
        const row: AssignmentRow = {
          id,
          relationshipId: data.relationshipId,
          pieceVersionId: data.pieceVersionId,
          levelGoalId: data.levelGoalId ?? null,
          createdById: data.createdById,
          title: data.title,
          instructions: data.instructions ?? null,
          dueAt: data.dueAt ?? null,
          lessonId: data.lessonId ?? null,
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
        return assignmentIncludes(row);
      },
      findFirst: async ({
        where,
      }: {
        where: { pieceVersionId: string; relationship?: { OR?: { teacherId?: string; status?: string; studentId?: string }[] } };
      }) => {
        const subClauses = where.relationship?.OR;
        const row = assignments.find((item) => {
          if (item.pieceVersionId !== where.pieceVersionId) return false;
          const link = relationships[item.relationshipId];
          if (!link) return false;
          if (!subClauses) return true;
          return subClauses.some((clause) => {
            if (clause.teacherId !== undefined) {
              if (link.teacherId !== clause.teacherId) return false;
              if (clause.status !== undefined && link.status !== clause.status) return false;
              return true;
            }
            if (clause.studentId !== undefined) return link.studentId === clause.studentId;
            return false;
          });
        });
        return row ? { ...row, relationship: relationships[row.relationshipId] } : null;
      },
      findMany: async ({ where }: { where?: { OR?: { relationship?: { teacherId?: string; studentId?: string | { in: string[] }; status?: string } }[] } } = {}) => {
        const orClauses = where?.OR ?? [];
        return assignments
          .filter((row) => {
            if (orClauses.length === 0) return true;
            const link = relationships[row.relationshipId];
            return orClauses.some((clause) => {
              const rel = clause.relationship;
              if (!rel) return true;
              if (!link) return false;
              if (rel.status !== undefined && link.status !== rel.status) return false;
              if (rel.teacherId !== undefined && link.teacherId !== rel.teacherId) return false;
              if (rel.studentId !== undefined) {
                if (typeof rel.studentId === "string") {
                  if (link.studentId !== rel.studentId) return false;
                } else if (!rel.studentId.in.includes(link.studentId)) return false;
              }
              return true;
            });
          })
          .map(assignmentIncludes);
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = assignments.find((item) => item.id === where.id);
        return row ? assignmentIncludes(row) : null;
      },
      update: async ({ where, data }: { where: { id: string }; data: { title?: string; instructions?: string | null; dueAt?: Date | null; levelGoalId?: string | null; lessonId?: string | null } }) => {
        const row = assignments.find((item) => item.id === where.id);
        if (!row) return null;
        if (data.title !== undefined) row.title = data.title;
        if (data.instructions !== undefined) row.instructions = data.instructions;
        if (data.dueAt !== undefined) row.dueAt = data.dueAt;
        if (data.levelGoalId !== undefined) row.levelGoalId = data.levelGoalId;
        if (data.lessonId !== undefined) row.lessonId = data.lessonId;
        return assignmentIncludes(row);
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const index = assignments.findIndex((item) => item.id === where.id);
        if (index === -1) return null;
        const [row] = assignments.splice(index, 1);
        for (let i = stepProgress.length - 1; i >= 0; i -= 1) {
          const stepId = stepProgress[i].stepId;
          if (steps.some((step) => step.id === stepId && step.assignmentId === row.id)) stepProgress.splice(i, 1);
        }
        for (let i = steps.length - 1; i >= 0; i -= 1) {
          if (steps[i].assignmentId === row.id) steps.splice(i, 1);
        }
        for (let i = sessions.length - 1; i >= 0; i -= 1) {
          if (sessions[i].assignmentId === row.id) sessions.splice(i, 1);
        }
        return assignmentIncludes(row);
      },
    },

    practiceStep: {
      findUnique: async ({ where }: { where: { id: string } }) => steps.find((step) => step.id === where.id) ?? null,
    },

    levelGoal: {
      findUnique: async ({ where, include }: { where: { id: string }; include?: Record<string, any> }) => {
        const goal = levelGoals[where.id];
        if (!goal) return null;
        if (include?.area) {
          return { ...goal, area: { ...goal.area } };
        }
        return { ...goal, area: { ...goal.area } };
      },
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
          reflectionSharedWithRelationshipId: null,
        };
        sessions.push(row);
        return { ...row };
      },
      findMany: async ({ where }: { where?: { OR?: { studentId?: string | { in: string[] }; reflectionSharedWithRelationshipId?: { in: string[] }; assignment?: { relationship?: { teacherId?: string; status?: string } } }[] } } = {}) => {
        const orClauses = where?.OR ?? [];
        return sessions
          .filter((session) => {
            if (orClauses.length === 0) return true;
            const assignment = assignments.find((item) => item.id === session.assignmentId);
            const link = assignment ? relationships[assignment.relationshipId] : undefined;
            return orClauses.some((clause) => {
              if (clause.studentId !== undefined) {
                if (typeof clause.studentId === "string") {
                  if (session.studentId !== clause.studentId) return false;
                } else if (!clause.studentId.in.includes(session.studentId)) return false;
              }
              if (clause.reflectionSharedWithRelationshipId !== undefined && !clause.reflectionSharedWithRelationshipId.in.includes(session.reflectionSharedWithRelationshipId ?? "")) return false;
              const rel = clause.assignment?.relationship;
              if (rel) {
                if (!link) return false;
                if (rel.status !== undefined && link.status !== rel.status) return false;
                if (rel.teacherId !== undefined && link.teacherId !== rel.teacherId) return false;
              }
              return true;
            });
          })
          .map((session) => {
            const assignment = assignments.find((item) => item.id === session.assignmentId);
            const link = assignment ? relationships[assignment.relationshipId] : undefined;
            return {
              ...session,
              progress: stepProgress.filter((item) => item.sessionId === session.id),
              assignment: {
                steps: steps.filter((step) => step.assignmentId === session.assignmentId),
                relationship: link,
              },
            };
          });
      },
      findUnique: async ({ where }: { where: { id: string } }) => sessions.find((session) => session.id === where.id) ?? null,
      findFirst: async ({ where }: { where: { assignmentId: string; studentId: string; endedAt: null } }) =>
        sessions.find((session) =>
          session.assignmentId === where.assignmentId && session.studentId === where.studentId && session.endedAt === null,
        ) ?? null,
      deleteMany: async ({ where }: { where: { studentId: string } }) => {
        const before = sessions.length;
        for (let index = sessions.length - 1; index >= 0; index -= 1) {
          if (sessions[index].studentId === where.studentId) {
            const sessionId = sessions[index].id;
            sessions.splice(index, 1);
            for (let progressIndex = stepProgress.length - 1; progressIndex >= 0; progressIndex -= 1) {
              if (stepProgress[progressIndex].sessionId === sessionId) stepProgress.splice(progressIndex, 1);
            }
          }
        }
        return { count: before - sessions.length };
      },
      count: async ({ where }: { where?: any } = {}) =>
        sessions.filter((session) => {
          const assignment = assignments.find((item) => item.id === session.assignmentId);
          const relationship = assignment ? relationships[assignment.relationshipId] : undefined;
          return (!where?.assignmentId || session.assignmentId === where.assignmentId) &&
            (!where?.studentId || session.studentId === where.studentId) &&
            (where?.endedAt === undefined || (where.endedAt.not === null ? session.endedAt !== null : session.endedAt === null)) &&
            (!where?.startedAt?.gte || (session.startedAt >= where.startedAt.gte)) &&
            (!where?.startedAt?.lte || (session.startedAt <= where.startedAt.lte)) &&
            (!where?.assignment?.relationship?.organizationId || relationship?.organizationId === where.assignment.relationship.organizationId);
        }).length,
      update: async ({ where, data }: { where: { id: string }; data: { endedAt?: Date; reflection?: string; reflectionSharedWithRelationshipId?: string | null } }) => {
        const row = sessions.find((session) => session.id === where.id);
        if (!row) throw new Error("Record not found");
        if (data.endedAt !== undefined) row.endedAt = data.endedAt;
        if (data.reflection !== undefined) row.reflection = data.reflection;
        if (data.reflectionSharedWithRelationshipId !== undefined) row.reflectionSharedWithRelationshipId = data.reflectionSharedWithRelationshipId;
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

    notification: {
      create: async ({ data }: { data: { userId: string; type: string; title: string; body?: string | null; href?: string | null } }) => {
        const row = { id: crypto.randomUUID(), userId: data.userId, type: data.type, title: data.title, body: data.body ?? null, href: data.href ?? null, createdAt: new Date(), readAt: null };
        notifications.push(row);
        return { ...row };
      },
    },

    studentPersonalGoal: {
      findMany: async ({ where = {}, orderBy }: { where?: { studentId?: string; status?: string }; orderBy?: { status?: string; createdAt?: string }[] } = {}) => {
        const rows = personalGoals.filter((row) =>
          (!where.studentId || row.studentId === where.studentId) &&
          (!where.status || row.status === where.status),
        );
        if (orderBy?.some((item) => item.createdAt)) rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        if (orderBy?.some((item) => item.status)) rows.sort((a, b) => a.status.localeCompare(b.status));
        return rows.map((row) => ({ ...row }));
      },
      create: async ({ data }: { data: Record<string, any> }) => {
        const now = new Date();
        const row: PersonalGoalRow = {
          id: crypto.randomUUID(),
          studentId: data.studentId,
          title: data.title,
          description: data.description ?? null,
          targetDate: data.targetDate ?? null,
          status: data.status ?? "ACTIVE",
          createdAt: now,
          updatedAt: now,
        };
        personalGoals.push(row);
        return { ...row };
      },
      findFirst: async ({ where }: { where: { id?: string; studentId?: string } }) => {
        const row = personalGoals.find((item) =>
          (!where.id || item.id === where.id) && (!where.studentId || item.studentId === where.studentId),
        );
        return row ? { ...row } : null;
      },
      update: async ({ where, data }: { where: { id: string }; data: Record<string, any> }) => {
        const row = personalGoals.find((item) => item.id === where.id);
        if (!row) throw new Error("Record not found");
        Object.assign(row, data, { updatedAt: new Date() });
        return { ...row };
      },
      deleteMany: async ({ where = {} }: { where?: { id?: string; studentId?: string } } = {}) => {
        const before = personalGoals.length;
        for (let index = personalGoals.length - 1; index >= 0; index -= 1) {
          const row = personalGoals[index];
          if ((!where.id || row.id === where.id) && (!where.studentId || row.studentId === where.studentId)) personalGoals.splice(index, 1);
        }
        return { count: before - personalGoals.length };
      },
    },

    studentPracticePreference: {
      findUnique: async ({ where }: { where: { studentId: string } }) => {
        const row = practicePreferences.find((item) => item.studentId === where.studentId);
        return row ? { ...row } : null;
      },
      upsert: async ({ where, create, update }: { where: { studentId: string }; create: Record<string, any>; update: Record<string, any> }) => {
        const existing = practicePreferences.find((item) => item.studentId === where.studentId);
        if (existing) {
          Object.assign(existing, update, { updatedAt: new Date() });
          return { ...existing };
        }
        const row: PracticePreferenceRow = {
          studentId: create.studentId,
          minutesPerWeek: create.minutesPerWeek,
          preferredDays: create.preferredDays,
          updatedAt: new Date(),
        };
        practicePreferences.push(row);
        return { ...row };
      },
      deleteMany: async ({ where }: { where: { studentId: string } }) => {
        const before = practicePreferences.length;
        for (let index = practicePreferences.length - 1; index >= 0; index -= 1) {
          if (practicePreferences[index].studentId === where.studentId) practicePreferences.splice(index, 1);
        }
        return { count: before - practicePreferences.length };
      },
    },

    auditEvent: {
      create: async ({ data }: { data: { actorId: string | null; action: string; resource: string; resourceId: string | null; metadata?: unknown } }) => {
        const row = { id: crypto.randomUUID(), ...data, occurredAt: new Date(), metadata: data.metadata ?? null };
        auditEvents.push(row);
        return row;
      },
      findMany: async ({ where = {}, orderBy, take, skip = 0 }: {
        where?: { resource?: string; resourceId?: { in?: string[] } };
        orderBy?: { occurredAt: "desc" | "asc" };
        take?: number;
        skip?: number;
      } = {}) =>
        auditEvents
          .filter((event) =>
            (!where.resource || event.resource === where.resource) &&
            (!where.resourceId?.in || where.resourceId.in.includes(event.resourceId ?? "")),
          )
          .sort((a, b) => orderBy?.occurredAt === "desc" ? b.occurredAt.getTime() - a.occurredAt.getTime() : a.occurredAt.getTime() - b.occurredAt.getTime())
          .slice(skip, skip + (take ?? auditEvents.length))
          .map((event) => ({ ...event })),
    },

    loginToken: {
      create: async ({ data }: { data: { userId: string; tokenHash: string; expiresAt: Date } }) => {
        const row = {
          id: crypto.randomUUID(),
          userId: data.userId,
          tokenHash: data.tokenHash,
          expiresAt: data.expiresAt,
          usedAt: null as Date | null,
          createdAt: new Date(),
        };
        loginTokens.push(row);
        return { ...row };
      },
      deleteMany: async ({ where }: { where: { userId: string; usedAt?: null; expiresAt?: { lte?: Date } } }) => {
        let removed = 0;
        for (let index = loginTokens.length - 1; index >= 0; index -= 1) {
          const token = loginTokens[index];
          if (token.userId !== where.userId) continue;
          if (where.usedAt === null && token.usedAt !== null) continue;
          if (where.expiresAt?.lte !== undefined && token.expiresAt > where.expiresAt.lte) continue;
          loginTokens.splice(index, 1);
          removed += 1;
        }
        return { count: removed };
      },
      findUnique: async ({ where }: { where: { tokenHash: string } }) =>
        loginTokens.find((token) => token.tokenHash === where.tokenHash) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { usedAt: Date } }) => {
        const row = loginTokens.find((token) => token.id === where.id);
        if (!row) throw new Error("Record not found");
        row.usedAt = data.usedAt;
        return { ...row };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; usedAt?: null; expiresAt?: { gt: Date } };
        data: { usedAt: Date };
      }) => {
        let count = 0;
        for (const token of loginTokens) {
          if (token.id !== where.id) continue;
          if (where.usedAt === null && token.usedAt !== null) continue;
          if (where.expiresAt && token.expiresAt <= where.expiresAt.gt) continue;
          token.usedAt = data.usedAt;
          count += 1;
        }
        return { count };
      },
    },

    accessGrant: {
      upsert: async ({
        where,
        create,
      }: {
        where: { studentId_teacherId: { studentId: string; teacherId: string } };
        create: { studentId: string; teacherId: string };
        update?: Record<string, never>;
      }) => {
        const existing = accessGrants.find(
          (grant) => grant.studentId === where.studentId_teacherId.studentId && grant.teacherId === where.studentId_teacherId.teacherId,
        );
        if (existing) return grantView(existing);
        const row = {
          id: crypto.randomUUID(),
          studentId: create.studentId,
          teacherId: create.teacherId,
          status: "PENDING",
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        accessGrants.push(row);
        return grantView(row);
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = accessGrants.find((grant) => grant.id === where.id);
        return row ? grantView(row) : null;
      },
      findFirst: async ({ where }: { where: { studentId?: string; teacherId?: string; status?: string } }) => {
        const row = accessGrants.find(
          (grant) =>
            (!where.studentId || grant.studentId === where.studentId) &&
            (!where.teacherId || grant.teacherId === where.teacherId) &&
            (!where.status || grant.status === where.status),
        );
        return row ? grantView(row) : null;
      },
      findMany: async ({
        where,
        orderBy,
      }: {
        where?: {
          studentId?: string;
          teacherId?: string;
          status?: string;
          OR?: { studentId?: string; teacherId?: string }[];
        };
        orderBy?: { updatedAt?: string };
      } = {}) => {
        return accessGrants
          .filter(
            (grant) =>
              (!where?.studentId || grant.studentId === where.studentId) &&
              (!where?.teacherId || grant.teacherId === where.teacherId) &&
              (!where?.status || grant.status === where.status) &&
              (!where?.OR ||
                where.OR.some(
                  (clause) =>
                    (!clause.studentId || grant.studentId === clause.studentId) &&
                    (!clause.teacherId || grant.teacherId === clause.teacherId),
                )),
          )
          .sort((a, b) =>
            orderBy?.updatedAt === "desc" ? b.updatedAt.getTime() - a.updatedAt.getTime() : a.updatedAt.getTime() - b.updatedAt.getTime(),
          )
          .map(grantView);
      },
      update: async ({ where, data }: { where: { id: string }; data: { status: string } }) => {
        const row = accessGrants.find((grant) => grant.id === where.id);
        if (!row) throw new Error("Record not found");
        row.status = data.status;
        row.updatedAt = new Date();
        return grantView(row);
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id?: string; studentId?: string; status?: string };
        data: { status: string };
      }) => {
        const matches = accessGrants.filter(
          (grant) =>
            (!where.id || grant.id === where.id) &&
            (!where.studentId || grant.studentId === where.studentId) &&
            (!where.status || grant.status === where.status),
        );
        for (const grant of matches) {
          grant.status = data.status;
          grant.updatedAt = new Date();
        }
        return { count: matches.length };
      },
      deleteMany: async ({ where }: { where: { OR: { studentId?: string; teacherId?: string }[] } }) => {
        let removed = 0;
        for (let index = accessGrants.length - 1; index >= 0; index -= 1) {
          const grant = accessGrants[index];
          const matches = where.OR.some(
            (clause) =>
              (!clause.studentId || grant.studentId === clause.studentId) &&
              (!clause.teacherId || grant.teacherId === clause.teacherId),
          );
          if (matches) {
            accessGrants.splice(index, 1);
            removed += 1;
          }
        }
        return { count: removed };
      },
    },

    scheduledLesson: {
      findUnique: async ({ where, include }: { where: { id: string }; include?: { relationship?: unknown; assignments?: unknown } }) => {
        const row = scheduledLessons.find((lesson) => lesson.id === where.id);
        if (!row) return null;
        const relationship = relationships[row.relationshipId];
        const linkedAssignments = assignments.filter((assignment) => assignment.lessonId === row.id);
        return {
          ...row,
          ...(include?.relationship ? { relationship: relationship ? { ...relationship, teacher: users[relationship.teacherId] ?? null, student: users[relationship.studentId] ?? null } : null } : {}),
          ...(include?.assignments ? { assignments: linkedAssignments.map((assignment) => ({ id: assignment.id, title: assignment.title, instructions: assignment.instructions, dueAt: assignment.dueAt })) } : {}),
        };
      },
      findMany: async ({ where, include, orderBy }: { where?: any; include?: any; orderBy?: any }) => {
        const rows = scheduledLessons.filter((lesson) => {
          const relationship = relationships[lesson.relationshipId];
          if (!relationship) return false;
          if (where?.relationship?.teacherId && relationship.teacherId !== where.relationship.teacherId) return false;
          if (where?.relationship?.studentId && relationship.studentId !== where.relationship.studentId) return false;
          if (where?.relationship?.status && relationship.status !== where.relationship.status) return false;
          return true;
        }).sort((a, b) => orderBy?.startsAt === "desc" ? b.startsAt.getTime() - a.startsAt.getTime() : a.startsAt.getTime() - b.startsAt.getTime());
        return rows.map((row) => {
          const relationship = relationships[row.relationshipId];
          return {
            ...row,
            ...(include?.relationship ? { relationship: relationship ? {
              id: relationship.id, teacherId: relationship.teacherId, studentId: relationship.studentId,
              teacher: { id: relationship.teacherId, displayName: users[relationship.teacherId]?.displayName ?? null },
              student: { id: relationship.studentId, displayName: users[relationship.studentId]?.displayName ?? null },
            } : null } : {}),
            ...(include?.assignments ? { assignments: assignments.filter((a) => a.lessonId === row.id).map((a) => ({ id: a.id, title: a.title, instructions: a.instructions, dueAt: a.dueAt })) } : {}),
          };
        });
      },
      create: async ({ data, include }: { data: Omit<ScheduledLessonRow, "id" | "createdAt" | "updatedAt">; include?: any }) => {
        const now = new Date();
        const row: ScheduledLessonRow = {
          id: crypto.randomUUID(),
          ...data,
          status: data.status ?? "SCHEDULED",
          title: data.title ?? null,
          createdAt: now,
          updatedAt: now,
        };
        scheduledLessons.push(row);
        const relationship = relationships[row.relationshipId];
        return { ...row, ...(include?.relationship ? { relationship: relationship ? { id: relationship.id, teacherId: relationship.teacherId, studentId: relationship.studentId } : null } : {}), ...(include?.assignments ? { assignments: [] } : {}) };
      },
      update: async ({ where, data, include }: { where: { id: string }; data: Partial<ScheduledLessonRow>; include?: any }) => {
        const row = scheduledLessons.find((lesson) => lesson.id === where.id);
        if (!row) throw new Error("Record not found");
        Object.assign(row, data, { updatedAt: new Date() });
        const relationship = relationships[row.relationshipId];
        return { ...row, ...(include?.relationship ? { relationship: relationship ? { id: relationship.id, teacherId: relationship.teacherId, studentId: relationship.studentId } : null } : {}), ...(include?.assignments ? { assignments: assignments.filter((a) => a.lessonId === row.id).map((a) => ({ id: a.id, title: a.title, instructions: a.instructions, dueAt: a.dueAt })) } : {}) };
      },
      updateMany: async ({ where, data }: { where: any; data: Partial<ScheduledLessonRow> }) => {
        let count = 0;
        for (const row of scheduledLessons) {
          if (row.relationshipId !== where.relationshipId || row.status !== where.status) continue;
          if (where.startsAt?.gt && row.startsAt <= where.startsAt.gt) continue;
          Object.assign(row, data, { updatedAt: new Date() });
          count += 1;
        }
        return { count };
      },
    },

    teacherLessonRecord: {
      findFirst: async ({ where }: { where: { scheduledLessonId?: string } }) => {
        const row = teacherLessonRecords.find((entry) => entry.scheduledLessonId === where.scheduledLessonId);
        return row ? { ...row } : null;
      },
      create: async ({ data }: { data: Omit<TeacherLessonRecordRow, "id" | "createdAt"> }) => {
        const row: TeacherLessonRecordRow = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        teacherLessonRecords.push(row);
        return { ...row };
      },
      findMany: async ({ where, orderBy }: { where: { relationshipId: string }; orderBy?: { lessonDate: "desc" | "asc" }[] }) =>
        teacherLessonRecords.filter((entry) => entry.relationshipId === where.relationshipId)
          .sort((a, b) => {
            const dateOrder = orderBy?.[0]?.lessonDate === "asc" ? 1 : -1;
            return dateOrder * (a.lessonDate.getTime() - b.lessonDate.getTime()) || b.createdAt.getTime() - a.createdAt.getTime();
          }).map((entry) => ({ ...entry })),
    },
    teacherNote: {
      create: async ({ data }: { data: { relationshipId: string; content: string } }) => {
        const row: TeacherNoteRow = { id: crypto.randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() };
        teacherNotes.push(row);
        return { ...row };
      },
      deleteMany: async ({ where }: { where: { relationship: { OR: { teacherId?: string; studentId?: string }[] } } }) => {
        const before = teacherNotes.length;
        for (let index = teacherNotes.length - 1; index >= 0; index -= 1) {
          const note = teacherNotes[index];
          const relationship = relationships[note.relationshipId];
          const matches = relationship && where.relationship.OR.some(
            (clause) =>
              (clause.teacherId !== undefined && relationship.teacherId === clause.teacherId) ||
              (clause.studentId !== undefined && relationship.studentId === clause.studentId),
          );
          if (matches) teacherNotes.splice(index, 1);
        }
        return { count: before - teacherNotes.length };
      },
      findMany: async ({ where, orderBy }: { where: { relationshipId: string }; orderBy?: { updatedAt: "desc" | "asc" } }) =>
        teacherNotes.filter((note) => note.relationshipId === where.relationshipId)
          .sort((a, b) => orderBy?.updatedAt === "desc" ? b.updatedAt.getTime() - a.updatedAt.getTime() : a.updatedAt.getTime() - b.updatedAt.getTime())
          .map((note) => ({ ...note })),
      findUnique: async ({ where, include }: { where: { id: string }; include?: { relationship?: { select?: { teacherId?: boolean } } } }) => {
        const row = teacherNotes.find((note) => note.id === where.id);
        if (!row) return null;
        const relationship = relationships[row.relationshipId];
        return { ...row, ...(include?.relationship ? { relationship: relationship ? { teacherId: relationship.teacherId } : null } : {}) };
      },
      update: async ({ where, data }: { where: { id: string }; data: { content: string } }) => {
        const row = teacherNotes.find((note) => note.id === where.id);
        if (!row) throw new Error("Record not found");
        row.content = data.content;
        row.updatedAt = new Date();
        return { ...row };
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const index = teacherNotes.findIndex((note) => note.id === where.id);
        if (index < 0) throw new Error("Record not found");
        const [row] = teacherNotes.splice(index, 1);
        return { ...row };
      },
    },
    studentNote: {
      create: async ({ data }: { data: { studentId: string; assignmentId?: string; anchor?: unknown; content: string } }) => {
        const row: NoteRow = {
          id: crypto.randomUUID(),
          studentId: data.studentId,
          assignmentId: data.assignmentId ?? null,
          anchor: data.anchor === Prisma.JsonNull || data.anchor === Prisma.DbNull || data.anchor === Prisma.AnyNull ? null : (data.anchor ?? null),
          content: data.content,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        notes.push(row);
        return { ...row };
      },
      findMany: async ({ where }: { where: { studentId: string } }) =>
        notes
          .filter((note) => note.studentId === where.studentId)
          .map((note) => ({
            ...note,
            assignment: note.assignmentId
              ? ((assignment) => assignment && { id: assignment.id, title: assignment.title })(
                  assignments.find((item) => item.id === note.assignmentId),
                )
              : null,
          })),
      findUnique: async ({ where }: { where: { id: string } }) => notes.find((note) => note.id === where.id) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: { content?: string; anchor?: unknown } }) => {
        const row = notes.find((note) => note.id === where.id);
        if (!row) return null;
        if (data.content !== undefined) row.content = data.content;
        if (data.anchor !== undefined) {
          row.anchor = data.anchor === Prisma.JsonNull || data.anchor === Prisma.DbNull || data.anchor === Prisma.AnyNull ? null : data.anchor;
        }
        row.updatedAt = new Date();
        return {
          ...row,
          assignment: row.assignmentId
            ? ((assignment) => assignment && { id: assignment.id, title: assignment.title })(
                assignments.find((item) => item.id === row.assignmentId),
              )
            : null,
        };
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const index = notes.findIndex((note) => note.id === where.id);
        if (index === -1) return null;
        const [row] = notes.splice(index, 1);
        return { ...row };
      },
      deleteMany: async ({ where }: { where: { studentId: string } }) => {
        const before = notes.length;
        for (let i = notes.length - 1; i >= 0; i -= 1) {
          if (notes[i].studentId === where.studentId) notes.splice(i, 1);
        }
        return { count: before - notes.length };
      },
    },

    storageDeletionJob: {
      count: async ({ where }: { where?: { status?: string } } = {}) =>
        storageDeletionJobs.filter((job) => !where?.status || job.status === where.status).length,
      createMany: async ({ data, skipDuplicates }: { data: { storageKey: string }[]; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const item of data) {
          if (storageDeletionJobs.some((job) => job.storageKey === item.storageKey)) {
            if (skipDuplicates) continue;
            throw new Error("Unique constraint failed on StorageDeletionJob.storageKey");
          }
          const now = new Date();
          storageDeletionJobs.push({
            id: crypto.randomUUID(),
            storageKey: item.storageKey,
            status: "PENDING",
            attempts: 0,
            nextAttemptAt: now,
            leaseUntil: null,
            lockedBy: null,
            lastError: null,
            completedAt: null,
            createdAt: now,
            updatedAt: now,
          });
          count += 1;
        }
        return { count };
      },
      updateMany: async ({ where, data }: { where: { storageKey: { in: string[] } }; data: { status?: string; nextAttemptAt?: Date; lockedBy?: string | null; leaseUntil?: Date | null; completedAt?: Date | null } }) => {
        let count = 0;
        for (const job of storageDeletionJobs) {
          if (!where.storageKey.in.includes(job.storageKey)) continue;
          Object.assign(job, data, { updatedAt: new Date() });
          count += 1;
        }
        return { count };
      },
    },

    audioAsset: {
      count: async ({ where }: { where?: any } = {}) =>
        audioAssets.filter((asset) =>
          (!where?.kind || asset.kind === where.kind) &&
          (!where?.status || asset.status === where.status) &&
          (!where?.sharingScope || asset.sharingScope === where.sharingScope) &&
          (where?.storageKey === undefined || (where.storageKey === null ? asset.storageKey === null : asset.storageKey !== null)) &&
          (!where?.retentionUntil?.lte || (asset.retentionUntil !== null && asset.retentionUntil <= where.retentionUntil.lte)),
        ).length,
      create: async ({ data }: { data: Record<string, any> }) => {
        const row: AudioAssetRow = {
          id: crypto.randomUUID(),
          kind: data.kind,
          uploaderId: data.uploaderId,
          assignmentId: data.assignmentId ?? null,
          pieceVersionId: data.pieceVersionId ?? null,
          anchor: data.anchor === Prisma.JsonNull || data.anchor === Prisma.DbNull || data.anchor === Prisma.AnyNull ? null : (data.anchor ?? null),
          format: data.format,
          durationSec: data.durationSec ?? null,
          checksum: data.checksum ?? null,
          storageKey: data.storageKey ?? null,
          provenance: data.provenance ?? null,
          rightsStatus: data.rightsStatus ?? "UNKNOWN",
          sharingScope: data.sharingScope ?? "PRIVATE",
          status: data.status ?? (data.storageKey ? "UPLOADED" : "DRAFT"),
          retentionUntil: data.retentionUntil ?? null,
          createdAt: new Date(),
        };
        audioAssets.push(row);
        return { ...row };
      },
      findMany: async ({
        where,
      }: {
        where?: { uploaderId?: string; OR?: { uploaderId?: string; assignment?: { relationship?: { teacherId?: string; studentId?: string } } }[] };
      } = {}) =>
        audioAssets
          .filter((asset) => {
            if (where?.uploaderId !== undefined && asset.uploaderId !== where.uploaderId) return false;
            if (!where?.OR) return true;
            const uploaderFilter = where.OR.find((clause) => clause.uploaderId)?.uploaderId;
            const teacherFilter = where.OR.find((clause) => clause.assignment?.relationship?.teacherId)?.assignment
              ?.relationship?.teacherId;
            const studentFilter = where.OR.find((clause) => clause.assignment?.relationship?.studentId)?.assignment
              ?.relationship?.studentId;
            if (asset.uploaderId === uploaderFilter) return true;
            const assignment = asset.assignmentId
              ? assignments.find((item) => item.id === asset.assignmentId)
              : undefined;
            const link = assignment ? relationships[assignment.relationshipId] : undefined;
            if (!link || link.status !== "ACTIVE") return false;
            const assignmentScope = where?.OR?.some((clause) => "sharingScope" in clause && clause.sharingScope === "ASSIGNMENT") ?? false;
            const teacherScope = where?.OR?.some((clause) => "sharingScope" in clause && clause.sharingScope === "TEACHER") ?? false;
            if (asset.sharingScope === "ASSIGNMENT" && assignmentScope &&
              (link.teacherId === teacherFilter || link.studentId === studentFilter)) return true;
            if (asset.sharingScope === "TEACHER" && teacherScope && link.teacherId === teacherFilter) return true;
            return false;
          })
          .map((asset) => ({
            ...asset,
            assignment: asset.assignmentId
              ? ((assignment) => assignment && { id: assignment.id, title: assignment.title })(
                  assignments.find((item) => item.id === asset.assignmentId),
                )
              : null,
            pieceVersion: asset.pieceVersionId
              ? {
                  ...pieceVersions[asset.pieceVersionId],
                  piece: pieces[pieceVersions[asset.pieceVersionId]?.pieceId ?? ""] ?? null,
                }
              : null,
          })),
      findUnique: async ({ where }: { where: { id: string } }) => {
        const asset = audioAssets.find((item) => item.id === where.id);
        if (!asset) return null;
        const assignment = asset.assignmentId ? assignments.find((item) => item.id === asset.assignmentId) : undefined;
        return {
          ...asset,
          assignment: assignment ? { ...assignment, relationship: relationships[assignment.relationshipId] } : null,
        };
      },
      update: async ({ where, data }: { where: { id: string }; data: { storageKey?: string; checksum?: string; sharingScope?: string; status?: "DRAFT" | "UPLOADED" } }) => {
        const asset = audioAssets.find((item) => item.id === where.id);
        if (!asset) throw new Error("Record not found");
        if (data.storageKey !== undefined) asset.storageKey = data.storageKey;
        if (data.checksum !== undefined) asset.checksum = data.checksum;
        if (data.sharingScope !== undefined) asset.sharingScope = data.sharingScope;
        if (data.status !== undefined) asset.status = data.status;
        return { ...asset };
      },
      updateMany: async ({ where, data }: {
        where: { id?: string; uploaderId?: string; storageKey?: string; status?: "DRAFT" | "UPLOADED" };
        data: { storageKey?: string | null; checksum?: string | null; status?: "DRAFT" | "UPLOADED" };
      }) => {
        const matches = audioAssets.filter((item) =>
          (where.id === undefined || item.id === where.id) &&
          (where.uploaderId === undefined || item.uploaderId === where.uploaderId) &&
          (where.storageKey === undefined || item.storageKey === where.storageKey) &&
          (where.status === undefined || item.status === where.status),
        );
        for (const asset of matches) {
          if (data.storageKey !== undefined) asset.storageKey = data.storageKey;
          if (data.checksum !== undefined) asset.checksum = data.checksum;
          if (data.status !== undefined) asset.status = data.status;
        }
        return { count: matches.length };
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const index = audioAssets.findIndex((item) => item.id === where.id);
        if (index === -1) throw new Error("Record not found");
        const [asset] = audioAssets.splice(index, 1);
        const jobIds = analysisJobs.filter((job) => job.audioAssetId === asset.id).map((job) => job.id);
        const interpretationIds = interpretations.filter((item) => jobIds.includes(item.jobId)).map((item) => item.id);
        for (let i = observations.length - 1; i >= 0; i -= 1) {
          if (jobIds.includes(observations[i].jobId)) observations.splice(i, 1);
        }
        for (let i = interpretations.length - 1; i >= 0; i -= 1) {
          if (jobIds.includes(interpretations[i].jobId)) interpretations.splice(i, 1);
        }
        for (let i = analysisJobs.length - 1; i >= 0; i -= 1) {
          if (jobIds.includes(analysisJobs[i].id)) analysisJobs.splice(i, 1);
        }
        for (const item of feedback) {
          if (item.audioAssetId === asset.id) item.audioAssetId = null;
        }
        for (const item of empiricalEvents) {
          if (item.interpretationId && interpretationIds.includes(item.interpretationId)) item.interpretationId = null;
        }
        return { ...asset };
      },
      deleteMany: async ({ where }: { where: { uploaderId: string } }) => {
        const before = audioAssets.length;
        for (let i = audioAssets.length - 1; i >= 0; i -= 1) {
          if (audioAssets[i].uploaderId === where.uploaderId) audioAssets.splice(i, 1);
        }
        return { count: before - audioAssets.length };
      },
    },

    audioAnalysisJob: {
      create: async ({ data }: { data: { audioAssetId: string; basePieceVersionId?: string | null; studentScoreLayerRevisionId?: string | null; engineName?: string; engineVersion?: string } }) => {
        const row: AnalysisJobRow = {
          id: crypto.randomUUID(),
          audioAssetId: data.audioAssetId,
          basePieceVersionId: data.basePieceVersionId ?? null,
          studentScoreLayerRevisionId: data.studentScoreLayerRevisionId ?? null,
          engineName: data.engineName ?? null,
          engineVersion: data.engineVersion ?? null,
          status: "PENDING",
          phase: "QUEUED",
          error: null,
          attempts: 0,
          leaseUntil: null,
          nextAttemptAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        analysisJobs.push(row);
        return { ...row };
      },
      findMany: async ({
        where,
        orderBy,
        take,
        select,
      }: {
        where?: {
          status?: string | { in: string[] };
          leaseUntil?: { lt?: Date };
          audioAsset?: {
            uploaderId?: string;
            kind?: string;
            sharingScope?: { in: string[] };
            assignment?: { relationship?: { status: string; teacherId: string } };
          };
        };
        orderBy?: { createdAt: string };
        take?: number;
        select?: {
          interpretations?: {
            where?: {
              OR?: Array<{ status?: string; adjustedSuggestion?: { not?: null } }>;
            };
          };
        };
      } = {}) => {
        const rows = analysisJobs.filter((job) => {
          const status = where?.status;
          if (status && (typeof status === "string" ? job.status !== status : !status.in.includes(job.status))) return false;
          if (where?.leaseUntil?.lt && (job.leaseUntil === null || job.leaseUntil >= where.leaseUntil.lt)) return false;
          const filter = where?.audioAsset;
          if (!filter) return true;
          const asset = audioAssets.find((item) => item.id === job.audioAssetId);
          if (!asset || (filter.uploaderId && asset.uploaderId !== filter.uploaderId) || (filter.kind && asset.kind !== filter.kind)) return false;
          if (filter.sharingScope && !filter.sharingScope.in.includes(asset.sharingScope)) return false;
          const assignment = asset.assignmentId ? assignments.find((item) => item.id === asset.assignmentId) : undefined;
          const relationship = assignment ? relationships[assignment.relationshipId] : undefined;
          const relationFilter = filter.assignment?.relationship;
          if (relationFilter && (!relationship || relationship.status !== relationFilter.status || relationship.teacherId !== relationFilter.teacherId)) return false;
          return true;
        });
        const sorted = orderBy?.createdAt === "asc" ? [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()) : [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return (take === undefined ? sorted : sorted.slice(0, take)).map((job) => {
          const asset = audioAssets.find((item) => item.id === job.audioAssetId);
          const assignment = asset?.assignmentId ? assignments.find((item) => item.id === asset.assignmentId) : undefined;
          const relationship = assignment ? relationships[assignment.relationshipId] : undefined;
          return {
            ...job,
            audioAsset: asset ? {
              id: asset.id,
              uploaderId: asset.uploaderId,
              kind: asset.kind,
              assignmentId: asset.assignmentId,
              format: asset.format,
              durationSec: asset.durationSec,
              retentionUntil: asset.retentionUntil,
              createdAt: asset.createdAt,
              assignment: assignment ? {
                id: assignment.id,
                title: assignment.title,
                relationship: relationship ? { studentId: relationship.studentId, student: users[relationship.studentId] ? { id: relationship.studentId, displayName: users[relationship.studentId].displayName } : null } : null,
              } : null,
            } : null,
            observations: observations.filter((item) => item.jobId === job.id).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map((item) => ({ ...item })),
            interpretations: interpretations
            .filter((item) => item.jobId === job.id)
            .filter((item) => {
              const interpretationFilter = (select as { interpretations?: { where?: { OR?: Array<{ status?: string; adjustedSuggestion?: { not?: null } }> } } } | undefined)?.interpretations?.where;
              if (!interpretationFilter?.OR) return true;
              return interpretationFilter.OR.some((condition) => {
                if (condition.status === "ACCEPTED") return item.status === "ACCEPTED";
                if (condition.status === "ADJUSTED") {
                  return item.status === "ADJUSTED" && (condition.adjustedSuggestion?.not === null ? item.adjustedSuggestion !== null : true);
                }
                return false;
              });
            })
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
            .map((item) => ({
              ...item,
              observations: observations.filter((observation) => item.observationIds.includes(observation.id)).map((observation) => ({ ...observation })),
            })),
          };
        });
      },
      count: async ({ where }: { where?: { status?: string; leaseUntil?: { lt?: Date } } } = {}) =>
        analysisJobs.filter((job) =>
          (!where?.status || job.status === where.status) &&
          (!where?.leaseUntil?.lt || (job.leaseUntil !== null && job.leaseUntil < where.leaseUntil.lt)),
        ).length,
      findFirst: async ({ where, orderBy }: {
        where?: { status?: string | { in: string[] }; audioAssetId?: string; audioAsset?: unknown };
        orderBy?: { createdAt?: "asc" | "desc"; updatedAt?: "asc" | "desc" };
      }) => {
        const rows = analysisJobs.filter((job) => {
          if (where?.status && (typeof where.status === "string" ? job.status !== where.status : !where.status.in.includes(job.status))) return false;
          if (where?.audioAssetId && job.audioAssetId !== where.audioAssetId) return false;
          if (where?.audioAsset && typeof where.audioAsset === "object") return true;
          return true;
        });
        if (orderBy?.updatedAt) rows.sort((a, b) => orderBy.updatedAt === "asc"
          ? a.updatedAt.getTime() - b.updatedAt.getTime()
          : b.updatedAt.getTime() - a.updatedAt.getTime());
        else rows.sort((a, b) => orderBy?.createdAt === "asc"
          ? a.createdAt.getTime() - b.createdAt.getTime()
          : b.createdAt.getTime() - a.createdAt.getTime());
        return rows[0] ? { ...rows[0] } : null;
      },
      findUnique: async ({
        where,
      }: {
        where: { id: string };
      }) => {
        const job = analysisJobs.find((item) => item.id === where.id);
        if (!job) return null;
        const asset = audioAssets.find((item) => item.id === job.audioAssetId);
        const assignment = asset?.assignmentId
          ? assignments.find((item) => item.id === asset.assignmentId)
          : undefined;
        return {
          ...job,
          audioAsset: asset
            ? {
                ...asset,
                assignment: assignment
                  ? { ...assignment, relationship: relationships[assignment.relationshipId] }
                  : null,
              }
            : null,
          observations: observations
            .filter((item) => item.jobId === job.id)
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
            .map((item) => ({ ...item })),
          interpretations: interpretations
            .filter((item) => item.jobId === job.id)
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
            .map((item) => ({ ...item, observations: [] })),
        };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { status?: string; phase?: string; error?: string | null; leaseUntil?: Date | null; nextAttemptAt?: Date | null; attempts?: number | { increment: number } };
      }) => {
        const job = analysisJobs.find((item) => item.id === where.id);
        if (!job) throw new Error("Record not found");
        if (data.status !== undefined) job.status = data.status;
        if (data.phase !== undefined) job.phase = data.phase;
        if (data.error !== undefined) job.error = data.error;
        if (data.leaseUntil !== undefined) job.leaseUntil = data.leaseUntil;
        if (data.nextAttemptAt !== undefined) job.nextAttemptAt = data.nextAttemptAt;
        if (data.attempts !== undefined) {
          job.attempts = typeof data.attempts === "object" ? job.attempts + data.attempts.increment : data.attempts;
        }
        job.updatedAt = new Date();
        return { ...job };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: {
          id?: string;
          status?: string;
          attempts?: { lt?: number; gte?: number };
          leaseUntil?: { lt?: Date };
          OR?: { nextAttemptAt?: { lte?: Date } | null }[];
        };
        data: { status?: string; phase?: string; error?: string | null; leaseUntil?: Date | null; nextAttemptAt?: Date | null; attempts?: number | { increment: number } };
      }) => {
        const matches = analysisJobs.filter(
          (item) =>
            (!where.id || item.id === where.id) &&
            (!where.status || item.status === where.status) &&
            (!where.attempts?.lt || item.attempts < where.attempts.lt) &&
            (!where.attempts?.gte || item.attempts >= where.attempts.gte) &&
            (!where.leaseUntil?.lt || (item.leaseUntil !== null && item.leaseUntil < where.leaseUntil.lt)) &&
            (!where.OR || where.OR.some((condition) =>
              (condition.nextAttemptAt === null && item.nextAttemptAt === null) ||
              (condition.nextAttemptAt?.lte !== undefined && item.nextAttemptAt !== null && item.nextAttemptAt <= condition.nextAttemptAt.lte),
            )),
        );
        for (const job of matches) {
          if (data.status !== undefined) job.status = data.status;
          if (data.phase !== undefined) job.phase = data.phase;
          if (data.error !== undefined) job.error = data.error;
          if (data.leaseUntil !== undefined) job.leaseUntil = data.leaseUntil;
          if (data.nextAttemptAt !== undefined) job.nextAttemptAt = data.nextAttemptAt;
          if (data.attempts !== undefined) {
            job.attempts = typeof data.attempts === "object" ? job.attempts + data.attempts.increment : data.attempts;
          }
          job.updatedAt = new Date();
        }
        return { count: matches.length };
      },
    },

    analysisObservationRequest: {
      createMany: async ({ data, skipDuplicates }: { data: { jobId: string; key: string; payloadHash: string; observationIds: string[] }[]; skipDuplicates?: boolean }) => {
        let count = 0;
        for (const item of data) {
          if (observationRequests.some((row) => row.jobId === item.jobId && row.key === item.key)) {
            if (skipDuplicates) continue;
            throw new Error("Unique constraint failed on AnalysisObservationRequest(jobId, key)");
          }
          observationRequests.push({ id: crypto.randomUUID(), ...item, createdAt: new Date() });
          count += 1;
        }
        return { count };
      },
      findFirst: async ({ where }: { where: { jobId: string; key: string } }) => {
        const row = observationRequests.find((item) => item.jobId === where.jobId && item.key === where.key);
        return row ? { ...row, observationIds: [...row.observationIds] } : null;
      },
      deleteMany: async ({ where }: { where: { jobId: string } }) => {
        const before = observationRequests.length;
        for (let index = observationRequests.length - 1; index >= 0; index -= 1) {
          if (observationRequests[index].jobId === where.jobId) observationRequests.splice(index, 1);
        }
        return { count: before - observationRequests.length };
      },
    },

    analysisObservation: {
      createMany: async ({ data }: { data: Omit<ObservationRow, "createdAt">[] }) => {
        for (const item of data) {
          observations.push({ ...item, createdAt: new Date() });
        }
        return { count: data.length };
      },
      findMany: async ({ where, orderBy }: { where: { jobId: string; id?: { in: string[] } }; orderBy?: { createdAt: string } }) =>
        observations
          .filter((item) => item.jobId === where.jobId && (!where.id || where.id.in.includes(item.id)))
          .sort((a, b) =>
            orderBy?.createdAt === "asc" ? a.createdAt.getTime() - b.createdAt.getTime() : b.createdAt.getTime() - a.createdAt.getTime(),
          )
          .map((item) => ({ ...item })),
      deleteMany: async ({ where }: { where: { jobId: string } }) => {
        const before = observations.length;
        for (let index = observations.length - 1; index >= 0; index -= 1) {
          if (observations[index].jobId === where.jobId) observations.splice(index, 1);
        }
        return { count: before - observations.length };
      },
    },

    aIInterpretation: {
      create: async ({
        data,
      }: {
        data: {
          jobId: string;
          modelVersion?: string;
          promptVersion?: string;
          suggestion: string;
          confidence?: number;
          observations?: { connect: { id: string }[] };
        };
      }) => {
        const row: InterpretationRow = {
          id: crypto.randomUUID(),
          jobId: data.jobId,
          modelVersion: data.modelVersion ?? null,
          promptVersion: data.promptVersion ?? null,
          suggestion: data.suggestion,
          adjustedSuggestion: null,
          status: "SUGGESTED",
          decisionVersion: 0,
          confidence: data.confidence ?? null,
          createdAt: new Date(),
          observationIds: data.observations?.connect.map((item) => item.id) ?? [],
        };
        interpretations.push(row);
        return { ...row, observations: [] };
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = interpretations.find((item) => item.id === where.id);
        if (!row) return null;
        const job = analysisJobs.find((item) => item.id === row.jobId);
        const asset = job ? audioAssets.find((item) => item.id === job.audioAssetId) : undefined;
        const assignment = asset?.assignmentId ? assignments.find((item) => item.id === asset.assignmentId) : undefined;
        return {
          ...row,
          observations: observations.filter((item) => row.observationIds.includes(item.id)).map((item) => ({ ...item })),
          job: job
            ? {
                ...job,
                audioAsset: asset
                  ? {
                      ...asset,
                      assignment: assignment
                        ? { ...assignment, relationship: relationships[assignment.relationshipId] }
                        : null,
                    }
                  : null,
              }
            : null,
        };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { status: string; adjustedSuggestion?: string };
      }) => {
        const row = interpretations.find((item) => item.id === where.id);
        if (!row) throw new Error("Record not found");
        row.status = data.status;
        if (data.adjustedSuggestion !== undefined) row.adjustedSuggestion = data.adjustedSuggestion;
        return { ...row, observations: [] };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; decisionVersion: number };
        data: { status: string; adjustedSuggestion?: string; decisionVersion: { increment: number } };
      }) => {
        const row = interpretations.find((item) => item.id === where.id && item.decisionVersion === where.decisionVersion);
        if (!row) return { count: 0 };
        row.status = data.status;
        row.decisionVersion += data.decisionVersion.increment;
        if (data.adjustedSuggestion !== undefined) row.adjustedSuggestion = data.adjustedSuggestion;
        return { count: 1 };
      },
      deleteMany: async ({ where }: { where: { jobId: string; status: string } }) => {
        const before = interpretations.length;
        for (let index = interpretations.length - 1; index >= 0; index -= 1) {
          const row = interpretations[index];
          if (row.jobId === where.jobId && row.status === where.status) interpretations.splice(index, 1);
        }
        return { count: before - interpretations.length };
      },
    },

    empiricalEvent: {
      create: async ({
        data,
      }: {
        data: { studentRef: string; action: string; context?: unknown; sourceRef?: string; occurredAt: Date; interpretationId?: string };
      }) => {
        const row: EmpiricalEventRow = {
          id: crypto.randomUUID(),
          studentRef: data.studentRef,
          action: data.action,
          context: data.context ?? null,
          sourceRef: data.sourceRef ?? null,
          occurredAt: data.occurredAt,
          interpretationId: data.interpretationId ?? null,
          createdAt: new Date(),
        };
        empiricalEvents.push(row);
        return { ...row };
      },
      deleteMany: async ({ where }: { where: { studentRef: string } }) => {
        const before = empiricalEvents.length;
        for (let i = empiricalEvents.length - 1; i >= 0; i -= 1) {
          if (empiricalEvents[i].studentRef === where.studentRef) empiricalEvents.splice(i, 1);
        }
        return { count: before - empiricalEvents.length };
      },
    },

    feedback: {
      count: async ({ where }: { where?: any } = {}) =>
        feedback.filter((item) => {
          const assignment = assignments.find((row) => row.id === item.assignmentId);
          const relationship = assignment ? relationships[assignment.relationshipId] : undefined;
          const statusMatches = !where?.status || (typeof where.status === "string" ? item.status === where.status : where.status.in.includes(item.status));
          return statusMatches &&
            (!where?.assignment?.relationship?.organizationId || relationship?.organizationId === where.assignment.relationship.organizationId) &&
            (!where?.createdAt?.gte || item.createdAt >= where.createdAt.gte) &&
            (!where?.createdAt?.lte || item.createdAt <= where.createdAt.lte);
        }).length,
      create: async ({
        data,
      }: {
        data: { studentId: string; assignmentId?: string; createdById: string; content: string; status?: string; source?: string; interpretationId?: string; audioAssetId?: string | null; positionSec?: number | null; anchor?: unknown };
      }) => {
        const row: FeedbackRow = {
          id: crypto.randomUUID(),
          studentId: data.studentId,
          assignmentId: data.assignmentId ?? null,
          createdById: data.createdById,
          source: data.source ?? "TEACHER",
          content: data.content,
          status: data.status ?? "SHARED",
          audioAssetId: data.audioAssetId ?? null,
          positionSec: data.positionSec ?? null,
          anchor: data.anchor ?? null,
          createdAt: new Date(),
        };
        feedback.push(row);
        return {
          ...row,
          interpretationId: data.interpretationId ?? null,
          audioAsset: feedbackAudioAssetView(row.audioAssetId),
        };
      },
      deleteMany: async ({ where }: { where: { OR: { studentId?: string; createdById?: string }[] } }) => {
        const before = feedback.length;
        for (let index = feedback.length - 1; index >= 0; index -= 1) {
          const item = feedback[index];
          const matches = where.OR.some((clause) =>
            (clause.studentId !== undefined && item.studentId === clause.studentId) ||
            (clause.createdById !== undefined && item.createdById === clause.createdById),
          );
          if (matches) feedback.splice(index, 1);
        }
        return { count: before - feedback.length };
      },
      findMany: async ({ where }: { where: { OR?: { studentId?: string; createdById?: string; status?: { in: string[] } }[]; studentId?: string; assignment?: { relationshipId?: string }; status?: { in: string[] } } }) => {
        if (where.studentId !== undefined) {
          return feedback
            .filter((item) => {
              if (item.studentId !== where.studentId) return false;
              if (where.status && !where.status.in.includes(item.status)) return false;
              if (where.assignment?.relationshipId) {
                const assignment = assignments.find((row) => row.id === item.assignmentId);
                if (assignment?.relationshipId !== where.assignment.relationshipId) return false;
              }
              return true;
            })
            .map((item) => ({
              ...item,
              assignment: item.assignmentId
                ? ((assignment) => assignment && { id: assignment.id, title: assignment.title })(
                    assignments.find((row) => row.id === item.assignmentId),
                  )
                : null,
              createdBy: users[item.createdById]
                ? { id: item.createdById, displayName: users[item.createdById].displayName }
                : null,
              audioAsset: feedbackAudioAssetView(item.audioAssetId),
            }));
        }
        const clauses = where.OR ?? [];
        const studentClause = clauses.find((clause) => clause.studentId);
        const creatorFilter = clauses.find((clause) => clause.createdById)?.createdById;
        return feedback
          .filter((item) => {
            const visibleToStudent = studentClause?.studentId === item.studentId &&
              (!studentClause.status || studentClause.status.in.includes(item.status));
            return visibleToStudent || item.createdById === creatorFilter;
          })
          .map((item) => ({
            ...item,
            assignment: item.assignmentId
              ? ((assignment) => assignment && { id: assignment.id, title: assignment.title })(
                  assignments.find((row) => row.id === item.assignmentId),
                )
              : null,
            createdBy: users[item.createdById]
              ? { id: item.createdById, displayName: users[item.createdById].displayName }
              : null,
            audioAsset: feedbackAudioAssetView(item.audioAssetId),
          }));
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = feedback.find((item) => item.id === where.id);
        if (!row) return null;
        const assignment = row.assignmentId ? assignments.find((item) => item.id === row.assignmentId) : undefined;
        return {
          ...row,
          interpretationId: null,
          assignment: assignment
            ? { ...assignment, relationship: relationships[assignment.relationshipId] }
            : null,
          createdBy: users[row.createdById]
            ? { id: row.createdById, displayName: users[row.createdById].displayName }
            : null,
          audioAsset: feedbackAudioAssetView(row.audioAssetId),
        };
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { content?: string; status?: string; positionSec?: number | null };
      }) => {
        const row = feedback.find((item) => item.id === where.id);
        if (!row) return null;
        if (data.content !== undefined) row.content = data.content;
        if (data.status !== undefined) row.status = data.status;
        if (data.positionSec !== undefined) row.positionSec = data.positionSec;
        const assignment = row.assignmentId ? assignments.find((item) => item.id === row.assignmentId) : undefined;
        return {
          ...row,
          interpretationId: null,
          assignment: assignment ? { id: assignment.id, title: assignment.title } : null,
          createdBy: users[row.createdById]
            ? { id: row.createdById, displayName: users[row.createdById].displayName }
            : null,
          audioAsset: feedbackAudioAssetView(row.audioAssetId),
        };
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; createdById?: string; status?: string };
        data: { content?: string; status?: string; positionSec?: number | null };
      }) => {
        const row = feedback.find(
          (item) =>
            item.id === where.id &&
            (!where.createdById || item.createdById === where.createdById) &&
            (!where.status || item.status === where.status),
        );
        if (!row) return { count: 0 };
        if (data.content !== undefined) row.content = data.content;
        if (data.status !== undefined) row.status = data.status;
        if (data.positionSec !== undefined) row.positionSec = data.positionSec;
        return { count: 1 };
      },
      delete: async ({ where }: { where: { id: string } }) => {
        const index = feedback.findIndex((item) => item.id === where.id);
        if (index === -1) return null;
        const [row] = feedback.splice(index, 1);
        return { ...row };
      },
    },

    messageThread: {
      findMany: async ({where,include,orderBy}:{where:{OR:{teacherId?:string;studentId?:string}[]};include?:any;orderBy?:{updatedAt:"asc"|"desc"}}) => {
        const ids=where.OR.flatMap(c=>[c.teacherId,c.studentId].filter(Boolean) as string[]);
        return messageThreads
          .filter(t=>ids.includes(t.teacherId)||ids.includes(t.studentId))
          .sort((a,b)=>orderBy?.updatedAt==="asc"?a.updatedAt.getTime()-b.updatedAt.getTime():b.updatedAt.getTime()-a.updatedAt.getTime())
          .map(t=>({
            ...t,
            teacher:users[t.teacherId]?{id:t.teacherId,displayName:users[t.teacherId].displayName}:null,
            student:users[t.studentId]?{id:t.studentId,displayName:users[t.studentId].displayName}:null,
            messages:include?.messages?messages.filter(m=>m.threadId===t.id).sort((a,b)=>b.createdAt.getTime()-a.createdAt.getTime()).slice(0,include.messages.take??undefined).map(m=>({...m})):[],
            _count:{messages:include?._count?.select?.messages?messages.filter(m=>m.threadId===t.id&&m.senderId!==include._count.select.messages.where.senderId.not&&m.readAt===null).length:0},
          }));
      },
      findUnique: async ({where,include,select}:{where:{id:string};include?:any;select?:any}) => {const t=messageThreads.find(x=>x.id===where.id);if(!t)return null;if(select)return{id:t.id,teacherId:t.teacherId,studentId:t.studentId};return{...t,teacher:users[t.teacherId]?{id:t.teacherId,displayName:users[t.teacherId].displayName}:null,student:users[t.studentId]?{id:t.studentId,displayName:users[t.studentId].displayName}:null,messages:include?.messages?messages.filter(m=>m.threadId===t.id).sort((a,b)=>a.createdAt.getTime()-b.createdAt.getTime()).map(m=>({...m})):undefined};},
      upsert: async ({where,create}:{where:{teacherId_studentId:{teacherId:string;studentId:string}};create:{teacherId:string;studentId:string}}) => {let t=messageThreads.find(x=>x.teacherId===where.teacherId_studentId.teacherId&&x.studentId===where.teacherId_studentId.studentId);if(!t){t={id:crypto.randomUUID(),teacherId:create.teacherId,studentId:create.studentId,createdAt:new Date(),updatedAt:new Date()};messageThreads.push(t)}return{...t,teacher:users[t.teacherId]?{id:t.teacherId,displayName:users[t.teacherId].displayName}:null,student:users[t.studentId]?{id:t.studentId,displayName:users[t.studentId].displayName}:null};},
      update: async ({where,data}:{where:{id:string};data:{updatedAt?:Date}}) => {const t=messageThreads.find(x=>x.id===where.id);if(!t)throw new Error("Record not found");if(data.updatedAt)t.updatedAt=data.updatedAt;return{...t};},
      deleteMany: async ({where}:{where:{OR:{teacherId?:string;studentId?:string}[]}}) => {
        const ids = new Set(messageThreads
          .filter((thread) => where.OR.some((clause) =>
            (clause.teacherId !== undefined && thread.teacherId === clause.teacherId) ||
            (clause.studentId !== undefined && thread.studentId === clause.studentId),
          ))
          .map((thread) => thread.id));
        for (let index = messageThreads.length - 1; index >= 0; index -= 1) {
          if (ids.has(messageThreads[index].id)) messageThreads.splice(index, 1);
        }
        for (let index = messages.length - 1; index >= 0; index -= 1) {
          if (ids.has(messages[index].threadId)) messages.splice(index, 1);
        }
        return { count: ids.size };
      }
    },
    message: {
      create: async ({data,select}:{data:{threadId:string;senderId:string;body:string};select?:any})=>{const m={id:crypto.randomUUID(),threadId:data.threadId,senderId:data.senderId,body:data.body,readAt:null,createdAt:new Date()};messages.push(m);return select?{id:m.id,senderId:m.senderId,body:m.body,readAt:m.readAt,createdAt:m.createdAt}:{...m};},
      updateMany: async ({where,data}:{where:{threadId:string;senderId:{not:string};readAt:null};data:{readAt:Date}})=>{let count=0;for(const m of messages)if(m.threadId===where.threadId&&m.senderId!==where.senderId.not&&m.readAt===null){m.readAt=data.readAt;count++;}return{count};}
    },
    sourceAsset: {
      create: async ({ data }: { data: { pieceVersionId: string; kind: string; storageKey?: string | null; checksum?: string | null } }) => {
        const row = {
          id: crypto.randomUUID(),
          pieceVersionId: data.pieceVersionId,
          kind: data.kind,
          storageKey: data.storageKey ?? null,
          sourceRef: null,
          checksum: data.checksum ?? null,
          createdAt: new Date(),
        };
        sourceAssets.push(row);
        return { ...row };
      },
      findFirst: async ({ where, orderBy }: { where: { pieceVersionId: string; storageKey?: { not: null } }; orderBy?: { createdAt: string } }) => {
        const matches = sourceAssets.filter(
          (row) => row.pieceVersionId === where.pieceVersionId && (!where.storageKey || row.storageKey !== null),
        );
        if (orderBy?.createdAt === "desc") matches.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return matches[0] ?? null;
      },
    },

    scoreLayer: {
      findFirst: async ({ where, include }: { where: { id?: string; assignmentId?: string; kind?: "TEACHER" | "STUDENT" }; include?: { revisions?: { orderBy?: { revision: "asc" | "desc" }; take?: number } } }) => {
        const layer = scoreLayers.find((item) =>
          (!where.id || item.id === where.id) &&
          (!where.assignmentId || item.assignmentId === where.assignmentId) &&
          (!where.kind || item.kind === where.kind),
        );
        if (!layer) return null;
        const revisions = scoreLayerRevisions
          .filter((revision) => revision.layerId === layer.id)
          .sort((a, b) => include?.revisions?.orderBy?.revision === "desc" ? b.revision - a.revision : a.revision - b.revision);
        return { ...layer, ...(include?.revisions ? { revisions: revisions.slice(0, include.revisions.take) } : {}) };
      },
      findUnique: async ({ where }: { where: { id: string } }) => {
        const layer = scoreLayers.find((item) => item.id === where.id);
        return layer ? { ...layer } : null;
      },
      findMany: async ({ where }: { where: { assignmentId: string } }) => scoreLayers
        .filter((layer) => layer.assignmentId === where.assignmentId)
        .map((layer) => ({
          ...layer,
          revisions: scoreLayerRevisions
            .filter((revision) => revision.layerId === layer.id)
            .sort((a, b) => a.revision - b.revision),
          proposals: scoreLayerProposals.filter((proposal) => proposal.layerId === layer.id),
        })),
      updateMany: async ({ where, data }: { where: { id: string; currentRevision: number }; data: { currentRevision: number } }) => {
        const row = scoreLayers.find((layer) => layer.id === where.id && layer.currentRevision === where.currentRevision);
        if (!row) return { count: 0 };
        row.currentRevision = data.currentRevision;
        return { count: 1 };
      },
    },

    scoreLayerRevision: {
      create: async ({ data }: { data: { layerId: string; revision: number; content: unknown; createdById: string; parentRevisionId: string | null } }) => {
        const row = { id: crypto.randomUUID(), ...data, createdAt: new Date() };
        scoreLayerRevisions.push(row);
        return { ...row };
      },
      findUnique: async ({ where, include }: { where: { id: string }; include?: { layer?: boolean } }) => {
        const revision = scoreLayerRevisions.find((item) => item.id === where.id);
        if (!revision) return null;
        const layer = scoreLayers.find((item) => item.id === revision.layerId);
        if (!layer) return null;
        return { ...revision, ...(include?.layer ? { layer: { ...layer } } : {}) };
      },
    },

    scoreLayerProposal: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const row = scoreLayerProposals.find((proposal) => proposal.id === where.id);
        return row ? { ...row } : null;
      },
      create: async ({ data }: { data: { layerId: string; targetRevisionId: string; changes: unknown; reason?: string; createdById: string } }) => {
        const row = {
          id: crypto.randomUUID(), layerId: data.layerId, targetRevisionId: data.targetRevisionId,
          changes: data.changes, reason: data.reason ?? null, status: "PENDING",
          createdById: data.createdById, decidedById: null, decidedAt: null,
          acceptedRevisionId: null, createdAt: new Date(),
        };
        scoreLayerProposals.push(row);
        return { ...row };
      },
      update: async ({ where, data }: { where: { id: string; status?: string }; data: { status?: string; decidedById?: string; decidedAt?: Date; acceptedRevisionId?: string } }) => {
        const row = scoreLayerProposals.find((proposal) => proposal.id === where.id && (!where.status || proposal.status === where.status));
        if (!row) throw new Error("Record not found");
        if (data.status !== undefined) row.status = data.status;
        if (data.decidedById !== undefined) row.decidedById = data.decidedById;
        if (data.decidedAt !== undefined) row.decidedAt = data.decidedAt;
        if (data.acceptedRevisionId !== undefined) row.acceptedRevisionId = data.acceptedRevisionId;
        return { ...row };
      },
      updateMany: async ({ where, data }: {
        where: { id?: string; status?: string };
        data: { status?: string; decidedById?: string; decidedAt?: Date; acceptedRevisionId?: string };
      }) => {
        const matches = scoreLayerProposals.filter((proposal) =>
          (!where.id || proposal.id === where.id) &&
          (!where.status || proposal.status === where.status),
        );
        for (const proposal of matches) {
          if (data.status !== undefined) proposal.status = data.status;
          if (data.decidedById !== undefined) proposal.decidedById = data.decidedById;
          if (data.decidedAt !== undefined) proposal.decidedAt = data.decidedAt;
          if (data.acceptedRevisionId !== undefined) proposal.acceptedRevisionId = data.acceptedRevisionId;
        }
        return { count: matches.length };
      },
    },

    musicStructure: {
      findUnique: async ({ where }: { where: { pieceVersionId: string } }) => musicStructures[where.pieceVersionId] ?? null,
      upsert: async ({ where, update, create }: { where: { pieceVersionId: string }; update: { version: number; measures: unknown; events: unknown }; create: { pieceVersionId: string; measures: unknown; events: unknown } }) => {
        const existing = musicStructures[where.pieceVersionId];
        if (existing) {
          existing.version = update.version;
          existing.measures = update.measures;
          existing.events = update.events;
          return { ...existing };
        }
        const row = { id: crypto.randomUUID(), pieceVersionId: create.pieceVersionId, version: 1, measures: create.measures, events: create.events };
        musicStructures[row.pieceVersionId] = row;
        return { ...row };
      },
    },
  };

  const prismaWithTransaction = prisma as typeof prisma & { $transaction: (fn: (tx: typeof prisma) => Promise<unknown>) => Promise<unknown> };
  prismaWithTransaction.$transaction = async (fn: (tx: typeof prisma) => Promise<unknown>) => {
    const threadSnapshot = messageThreads.map((row) => ({ ...row }));
    const messageSnapshot = messages.map((row) => ({ ...row }));
    const scheduledLessonSnapshot = scheduledLessons.map((row) => ({ ...row }));
    const teacherLessonRecordSnapshot = teacherLessonRecords.map((row) => ({ ...row }));
    const accessGrantSnapshot = accessGrants.map((row) => ({ ...row }));
    const feedbackSnapshot = feedback.map((row) => ({ ...row }));
    const assignmentSnapshot = assignments.map((row) => ({ ...row, passages: row.passages.map((passage) => ({ ...passage })), steps: row.steps.map((step) => ({ ...step })) }));
    const stepsSnapshot = steps.map((row) => ({ ...row }));
    const sessionsSnapshot = sessions.map((row) => ({ ...row }));
    const stepProgressSnapshot = stepProgress.map((row) => ({ ...row }));
    const auditSnapshot = auditEvents.map((row) => ({ ...row }));
    const notificationSnapshot = notifications.map((row) => ({ ...row }));
    const analysisJobSnapshot = analysisJobs.map((row) => ({ ...row }));
    const audioAssetSnapshot = audioAssets.map((row) => ({ ...row }));
    const storageDeletionJobSnapshot = storageDeletionJobs.map((row) => ({ ...row }));
    const personalGoalSnapshot = personalGoals.map((row) => ({ ...row }));
    const practicePreferenceSnapshot = practicePreferences.map((row) => ({ ...row }));
    const platformOperationsConfigSnapshot = platformOperationsConfigs.map((row) => ({ ...row }));
    try {
      return await fn(prisma);
    } catch (error) {
      messageThreads.splice(0, messageThreads.length, ...threadSnapshot);
      messages.splice(0, messages.length, ...messageSnapshot);
      scheduledLessons.splice(0, scheduledLessons.length, ...scheduledLessonSnapshot);
      teacherLessonRecords.splice(0, teacherLessonRecords.length, ...teacherLessonRecordSnapshot);
      accessGrants.splice(0, accessGrants.length, ...accessGrantSnapshot);
      feedback.splice(0, feedback.length, ...feedbackSnapshot);
      assignments.splice(0, assignments.length, ...assignmentSnapshot);
      steps.splice(0, steps.length, ...stepsSnapshot);
      sessions.splice(0, sessions.length, ...sessionsSnapshot);
      stepProgress.splice(0, stepProgress.length, ...stepProgressSnapshot);
      auditEvents.splice(0, auditEvents.length, ...auditSnapshot);
      notifications.splice(0, notifications.length, ...notificationSnapshot);
      analysisJobs.splice(0, analysisJobs.length, ...analysisJobSnapshot);
      audioAssets.splice(0, audioAssets.length, ...audioAssetSnapshot);
      storageDeletionJobs.splice(0, storageDeletionJobs.length, ...storageDeletionJobSnapshot);
      personalGoals.splice(0, personalGoals.length, ...personalGoalSnapshot);
      practicePreferences.splice(0, practicePreferences.length, ...practicePreferenceSnapshot);
      platformOperationsConfigs.splice(0, platformOperationsConfigs.length, ...platformOperationsConfigSnapshot);
      throw error;
    }
  };

  return {
    prisma: prisma as unknown as PrismaClient,
    state: {
      users,
      externalIdentities,
      organizations,
      platformProfiles,
      platformOperationsConfigs,
      memberships,
      relationships,
      notifications,
      personalGoals,
      practicePreferences,
      invitationEmailOutbox,
      pieces,
      pieceVersions,
      assignments,
      scoreLayers,
      scoreLayerRevisions,
      scoreLayerProposals,
      steps,
      sessions,
      stepProgress,
      profiles,
      progressEvidence,
      aiProgressAssessments,
      teacherProgressDecisions,
      levelGoals,
      auditEvents,
      organizationInvitations,
      organizationInvitationEmailOutbox,
      notes,
      teacherNotes,
      teacherLessonRecords,
      scheduledLessons,
      audioAssets,
      storageDeletionJobs,
      analysisJobs,
      observations,
      observationRequests,
      interpretations,
      empiricalEvents,
      feedback,
      sourceAssets,
      musicStructures,
      loginTokens,
      accessGrants,
      messageThreads,
      messages,
    },
  };
}
