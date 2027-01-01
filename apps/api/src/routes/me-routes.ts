import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import type { SourceStorage } from "../source-storage.js";
import { SESSION_COOKIE } from "./session-cookie.js";

export function registerMeRoutes(app: FastifyInstance, deps: { prisma: PrismaClient; audioStorage: SourceStorage }) {
  const { prisma } = deps;

  const updateProfileSchema = {
    body: {
      type: "object",
      required: ["displayName"],
      additionalProperties: false,
      properties: { displayName: { type: "string", minLength: 1, maxLength: 120 } },
    },
  } as const;

  app.patch(
    "/me",
    { schema: updateProfileSchema, preHandler: [app.authenticate] },
    async (request, reply) => {
      const displayName = (request.body as { displayName: string }).displayName.trim();
      if (!displayName) return reply.code(400).send({ error: "Navnet må ikke være tomt." });
      const userId = request.user.sub;
      const current = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, displayName: true, email: true, status: true } });
      if (!current || current.status !== "ACTIVE") return reply.code(404).send({ error: "User not found." });
      if (current.displayName === displayName) return { user: { id: current.id, displayName: current.displayName, email: current.email } };
      const user = await prisma.$transaction(async (tx) => {
        const updated = await tx.user.update({ where: { id: userId }, data: { displayName }, select: { id: true, displayName: true, email: true } });
        await tx.auditEvent.create({
          data: { actorId: userId, action: "user.profile.updated", resource: "User", resourceId: userId, metadata: { changedFields: ["displayName"] } },
        });
        return updated;
      });
      return { user };
    },
  );

  app.delete(
    "/me",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const userId = request.user.sub;
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user || user.status !== "ACTIVE") {
        return reply.code(404).send({ error: "User not found." });
      }

      const deleted = await prisma.$transaction(async (tx) => {
        // Upload reservation/finalization locks this same row. Read storage keys
        // only after acquiring it so no in-flight upload can be missed.
        await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE`;
        const currentUser = await tx.user.findUnique({ where: { id: userId }, select: { status: true } });
        if (currentUser?.status !== "ACTIVE") return false;
        const ownAssets = await tx.audioAsset.findMany({
          where: { uploaderId: userId },
          select: { id: true, storageKey: true },
        });
        const now = new Date();
        // Lock all relationships, including already-ended ones. Student score
        // edits remain allowed after a relationship ends, but account deletion
        // must serialize with those edits before removing student score layers.
        await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "TeachingRelationship" WHERE "teacherId" = ${userId}::uuid OR "studentId" = ${userId}::uuid FOR UPDATE`;
        await tx.teachingRelationship.updateMany({
          where: { status: "ACTIVE", OR: [{ teacherId: userId }, { studentId: userId }] },
          data: { status: "ENDED", endsAt: now },
        });
        // Elevlaget og dets revisioner/forslag indeholder elevens personoplysninger
        // og slettes med kontoen (ADR 0007). Underviserens eget lærerlag bevares.
        // Analysejobs er låst til elevlagsrevisioner (Restrict) og fjernes først.
        const studentAssignments = await tx.assignment.findMany({
          where: { relationship: { studentId: userId } },
          select: { id: true },
        });
        const studentAssignmentIds = studentAssignments.map((row: { id: string }) => row.id);
        if (studentAssignmentIds.length) {
          const studentLayers = await tx.scoreLayer.findMany({
            where: { assignmentId: { in: studentAssignmentIds }, kind: "STUDENT" },
            select: { id: true },
          });
          const studentLayerIds = studentLayers.map((row: { id: string }) => row.id);
          if (studentLayerIds.length) {
            const studentRevisions = await tx.scoreLayerRevision.findMany({
              where: { layerId: { in: studentLayerIds } },
              select: { id: true },
            });
            const studentRevisionIds = studentRevisions.map((row: { id: string }) => row.id);
            if (studentRevisionIds.length) {
              await tx.audioAnalysisJob.deleteMany({
                where: { studentScoreLayerRevisionId: { in: studentRevisionIds } },
              });
            }
            await tx.scoreLayer.deleteMany({ where: { id: { in: studentLayerIds } } });
          }
        }
        // Preserve storage keys in a durable outbox before deleting asset metadata.
        // The outbox rows and account deletion commit atomically.
        const storageKeys = ownAssets
          .map((asset: { storageKey: string | null }) => asset.storageKey)
          .filter((key: string | null): key is string => key !== null);
        if (storageKeys.length) {
          await tx.storageDeletionJob.createMany({
            data: storageKeys.map((storageKey: string) => ({ storageKey })),
            skipDuplicates: true,
          });
          // A key can already have a retry/completed job from an interrupted
          // upload. Account deletion must make it due again.
          await tx.storageDeletionJob.updateMany({
            where: { storageKey: { in: storageKeys } },
            data: { status: "PENDING", nextAttemptAt: now, lockedBy: null, leaseUntil: null, completedAt: null },
          });
        }
        await tx.audioAsset.deleteMany({ where: { uploaderId: userId } });
        await tx.practiceSession.deleteMany({ where: { studentId: userId } });
        await tx.feedback.deleteMany({ where: { OR: [{ studentId: userId }, { createdById: userId }] } });
        await tx.teacherNote.deleteMany({
          where: { relationship: { OR: [{ teacherId: userId }, { studentId: userId }] } },
        });
        await tx.teacherProgressDecision.deleteMany({ where: { teacherId: userId } });
        await tx.aiProgressAssessment.deleteMany({ where: { actorId: userId } });
        await tx.studentLevelProfile.deleteMany({ where: { studentId: userId } });
        await tx.studentPersonalGoal.deleteMany({ where: { studentId: userId } });
        await tx.studentPracticePreference.deleteMany({ where: { studentId: userId } });
        await tx.membership.updateMany({ where: { userId, active: true }, data: { active: false } });
        await tx.messageThread.deleteMany({ where: { OR: [{ teacherId: userId }, { studentId: userId }] } });
        await tx.organizationInvitation.deleteMany({ where: { inviterId: userId } });
        if (user.email) {
          await tx.organizationInvitation.deleteMany({ where: { email: user.email.trim().toLowerCase() } });
        }
        await tx.empiricalEvent.deleteMany({ where: { studentRef: userId } });
        await tx.studentNote.deleteMany({ where: { studentId: userId } });
        await tx.loginToken.deleteMany({ where: { userId } });
        await tx.accessGrant.deleteMany({ where: { OR: [{ studentId: userId }, { teacherId: userId }] } });
        await tx.externalIdentity.deleteMany({ where: { userId } });
        await tx.user.update({
          where: { id: userId },
          data: { status: "DELETED", displayName: null, email: null },
        });
        await tx.auditEvent.create({
          data: { actorId: userId, action: "user.deleted", resource: "User", resourceId: userId },
        });
        return true;
      });
      if (!deleted) return reply.code(404).send({ error: "User not found." });

      reply.clearCookie(SESSION_COOKIE, { path: "/" });
      return reply.code(200).send({ status: "DELETED" });
    },
  );

  app.get(
    "/me",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const user = await prisma.user.findUnique({
        where: { id: request.user.sub },
        select: { id: true, displayName: true, email: true, role: true },
      });
      if (!user) {
        return reply.code(404).send({ error: "User not found." });
      }
      const [relationships, memberships] = await Promise.all([
        prisma.teachingRelationship.findMany({
          where: {
            status: "ACTIVE",
            OR: [{ teacherId: user.id }, { studentId: user.id }],
          },
          include: {
            teacher: { select: { id: true, displayName: true } },
            student: { select: { id: true, displayName: true } },
          },
        }),
        prisma.membership.findMany({
          where: { userId: user.id, active: true },
          select: { organizationId: true, role: true, active: true },
          orderBy: { createdAt: "asc" },
        }),
      ]);
      return {
        user,
        memberships: memberships.map((membership) => ({
          organizationId: membership.organizationId,
          role: membership.role,
          active: membership.active,
        })),
        teacherOf: relationships
          .filter((link) => link.teacherId === user.id)
          .map((link) => ({ relationshipId: link.id, student: link.student })),
        studentOf: relationships
          .filter((link) => link.studentId === user.id)
          .map((link) => ({ relationshipId: link.id, teacher: link.teacher })),
      };
    },
  );
}
