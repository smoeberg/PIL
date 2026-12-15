import type { ProgressionRepository } from "./progression-routes.js";

export function createPrismaProgressionRepository(prisma: any): ProgressionRepository {
  return {
    async getStudentView(studentId) {
      // Profilen tilhører eleven og kan ses på tværs af alle relationer –
      // også når der ikke er nogen aktiv underviser.
      const profile = await prisma.studentLevelProfile.findFirst({
        where: { studentId },
        include: {
          currentLevel: true,
          targetLevel: true,
          areaProgress: { include: { area: true, goal: true }, orderBy: { updatedAt: "desc" } },
          decisions: {
            where: { decision: { in: ["APPROVE_GOAL", "SET_GOAL_STATUS", "ADVANCE_LEVEL"] } },
            select: {
              id: true,
              decision: true,
              approvedStatus: true,
              createdAt: true,
              goal: { select: { title: true, area: { select: { title: true } } } },
              fromLevel: { select: { number: true, title: true } },
              toLevel: { select: { number: true, title: true } },
            },
            orderBy: { createdAt: "desc" },
          },
        },
      });
      if (!profile) return null;
      // Only explicit, student-safe teacher decisions are included; AI assessments,
      // rejected suggestions, evidence references and private teacher rationale stay hidden.
      return {
        ...profile,
        history: profile.decisions,
        decisions: undefined,
      };
    },

    async getTeacherView(studentId, teacherId) {
      const relationship = await prisma.teachingRelationship.findFirst({
        where: { studentId, teacherId, status: "ACTIVE" },
      });
      if (!relationship) return null;
      const profile = await prisma.studentLevelProfile.findFirst({
        where: { studentId },
        include: {
          currentLevel: { include: { areas: { include: { goals: true }, orderBy: { position: "asc" } } } },
          targetLevel: { include: { areas: { include: { goals: true }, orderBy: { position: "asc" } } } },
          areaProgress: { include: { area: true, goal: true }, orderBy: { updatedAt: "desc" } },
          assessments: {
            include: { goal: { include: { area: true } }, evidence: { include: { evidence: true } } },
            orderBy: { createdAt: "desc" },
          },
          // The profile timeline is deliberately a student-safe projection. Do not
          // return teacher rationale, evidence links, assessment IDs or actor IDs.
          decisions: {
            where: { decision: { in: ["APPROVE_GOAL", "SET_GOAL_STATUS", "ADVANCE_LEVEL"] } },
            select: {
              id: true,
              decision: true,
              approvedStatus: true,
              createdAt: true,
              goal: { select: { title: true, area: { select: { title: true } } } },
              fromLevel: { select: { number: true, title: true } },
              toLevel: { select: { number: true, title: true } },
            },
            orderBy: { createdAt: "desc" },
          },
          evidence: { orderBy: { capturedAt: "desc" } },
        },
      });
      if (!profile) return null;
      return { ...profile, history: profile.decisions, decisions: undefined };
    },

    async createTeacherDecision({ studentId, teacherId, decision }) {
      return prisma.$transaction(async (tx: any) => {
        const relationship = await tx.teachingRelationship.findFirst({
          where: { studentId, teacherId, status: "ACTIVE" },
        });
        if (!relationship) throw new Error("ACTIVE_TEACHING_RELATIONSHIP_REQUIRED");
        const profile = await tx.studentLevelProfile.findFirst({ where: { studentId } });
        if (!profile) throw new Error("ACTIVE_TEACHING_RELATIONSHIP_REQUIRED");

        if (decision.decision === "ADVANCE_LEVEL") {
          const [current, target] = await Promise.all([
            tx.pianoLevel.findUnique({ where: { id: profile.currentLevelId } }),
            tx.pianoLevel.findUnique({ where: { id: decision.targetLevelId } }),
          ]);
          if (!current || !target || target.id !== profile.targetLevelId || target.number !== current.number + 1) {
            throw new Error("INVALID_LEVEL_ADVANCE");
          }
          const evidenceIds = decision.evidenceIds ?? [];
          if (evidenceIds.length) {
            const evidenceCount = await tx.progressEvidence.count({ where: { id: { in: evidenceIds }, profileId: profile.id } });
            if (evidenceCount !== new Set(evidenceIds).size) throw new Error("EVIDENCE_NOT_FOUND_FOR_STUDENT");
          }
          const next = await tx.pianoLevel.findUnique({ where: { number: Math.min(target.number + 1, 8) } });
          const created = await tx.teacherProgressDecision.create({
            data: {
              profileId: profile.id,
              teacherId,
              decision: "ADVANCE_LEVEL",
              fromLevelId: current.id,
              toLevelId: target.id,
              reason: decision.reason,
              evidence: evidenceIds.length ? { create: evidenceIds.map((evidenceId: string) => ({ evidenceId })) } : undefined,
            },
          });
          await tx.studentLevelProfile.update({
            where: { id: profile.id },
            data: { currentLevelId: target.id, targetLevelId: next?.id ?? target.id },
          });
          await tx.auditEvent.create({
            data: {
              actorId: teacherId,
              action: "progression.advance_level",
              resource: "TeacherProgressDecision",
              resourceId: created.id,
              metadata: { studentId, fromLevelId: current.id, toLevelId: target.id },
            },
          });
          return created;
        }

        if (!decision.goalId) throw new Error("GOAL_ID_REQUIRED");

        const goal = await tx.levelGoal.findFirst({
          where: {
            id: decision.goalId,
            area: { levelId: { in: [profile.currentLevelId, profile.targetLevelId] } },
          },
          include: { area: true },
        });
        if (!goal) throw new Error("GOAL_NOT_IN_STUDENT_PROGRESS");

        if (decision.assessmentId) {
          const assessment = await tx.aiProgressAssessment.findFirst({
            where: { id: decision.assessmentId, profileId: profile.id, goalId: goal.id },
          });
          if (!assessment) throw new Error("ASSESSMENT_NOT_FOUND_FOR_GOAL");
        }

        const evidenceIds = decision.evidenceIds ?? [];
        if (evidenceIds.length) {
          const evidenceCount = await tx.progressEvidence.count({
            where: { id: { in: evidenceIds }, profileId: profile.id },
          });
          if (evidenceCount !== new Set(evidenceIds).size) throw new Error("EVIDENCE_NOT_FOUND_FOR_STUDENT");
        }

        const created = await tx.teacherProgressDecision.create({
          data: {
            profileId: profile.id,
            goalId: goal.id,
            assessmentId: decision.assessmentId,
            teacherId,
            decision: decision.decision,
            approvedStatus: decision.approvedStatus,
            reason: decision.reason,
            evidence: evidenceIds.length
              ? { create: evidenceIds.map((evidenceId) => ({ evidenceId })) }
              : undefined,
          },
        });

        if (decision.decision === "APPROVE_GOAL" || decision.decision === "SET_GOAL_STATUS") {
          if (!decision.approvedStatus) throw new Error("APPROVED_STATUS_REQUIRED");
          await tx.studentAreaProgress.upsert({
            where: { profileId_goalId: { profileId: profile.id, goalId: goal.id } },
            create: {
              profileId: profile.id,
              areaId: goal.areaId,
              goalId: goal.id,
              status: decision.approvedStatus,
            },
            update: { status: decision.approvedStatus },
          });
        }

        await tx.auditEvent.create({
          data: {
            actorId: teacherId,
            action: `progression.${decision.decision.toLowerCase()}`,
            resource: "TeacherProgressDecision",
            resourceId: created.id,
            metadata: { studentId, goalId: goal.id, assessmentId: decision.assessmentId ?? null },
          },
        });

        return created;
      });
    },
  };
}
