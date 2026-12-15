import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import type { SourceStorage } from "../source-storage.js";
import { SESSION_COOKIE } from "./session-cookie.js";

export function registerMeRoutes(app: FastifyInstance, deps: { prisma: PrismaClient; audioStorage: SourceStorage }) {
  const { prisma, audioStorage } = deps;

  app.delete(
    "/me",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const userId = request.user.sub;
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user || user.status !== "ACTIVE") {
        return reply.code(404).send({ error: "User not found." });
      }

      const ownAssets = await prisma.audioAsset.findMany({
        where: { uploaderId: userId },
        select: { id: true, storageKey: true },
      });

      await prisma.$transaction(async (tx) => {
        const now = new Date();
        await tx.teachingRelationship.updateMany({
          where: { status: "ACTIVE", OR: [{ teacherId: userId }, { studentId: userId }] },
          data: { status: "ENDED", endsAt: now },
        });
        await tx.audioAsset.deleteMany({ where: { uploaderId: userId } });
        await tx.empiricalEvent.deleteMany({ where: { studentRef: userId } });
        await tx.studentNote.deleteMany({ where: { studentId: userId } });
        await tx.loginToken.deleteMany({ where: { userId } });
        await tx.accessGrant.deleteMany({ where: { OR: [{ studentId: userId }, { teacherId: userId }] } });
        await tx.user.update({
          where: { id: userId },
          data: { status: "DELETED", displayName: null, email: null },
        });
        await tx.auditEvent.create({
          data: { actorId: userId, action: "user.deleted", resource: "User", resourceId: userId },
        });
      });

      for (const asset of ownAssets) {
        if (asset.storageKey) {
          await audioStorage.remove(asset.storageKey);
        }
      }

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
      const relationships = await prisma.teachingRelationship.findMany({
        where: {
          status: "ACTIVE",
          OR: [{ teacherId: user.id }, { studentId: user.id }],
        },
        include: {
          teacher: { select: { id: true, displayName: true } },
          student: { select: { id: true, displayName: true } },
        },
      });
      return {
        user,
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
