// Elevens godkendelse af en undervisers adgang til tidligere læringsdata (ADR 0007):
// anmodningen oprettes, når en undervisningsrelation aktiveres, og træder først i
// kraft, når eleven godkender den. Eleven kan tilbagekalde adgangen når som helst.
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import { idParams } from "./shared.js";

const grantInclude = {
  student: { select: { id: true, displayName: true, email: true } },
  teacher: { select: { id: true, displayName: true, email: true } },
} as const;

export function registerAccessGrantRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  app.get(
    "/access-grants",
    { preHandler: [app.authenticate] },
    async (request) => {
      return prisma.accessGrant.findMany({
        where: {
          OR: [{ studentId: request.user.sub }, { teacherId: request.user.sub }],
        },
        include: grantInclude,
        orderBy: { updatedAt: "desc" },
      });
    },
  );

  app.post<{ Params: { id: string } }>(
    "/access-grants/:id/approve",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const grant = await prisma.accessGrant.findUnique({ where: { id: request.params.id } });
      if (!grant || grant.studentId !== request.user.sub) {
        return reply.code(404).send({ error: "Access grant not found." });
      }
      if (grant.status !== "PENDING") {
        return reply.code(409).send({ error: "Adgangsanmodningen er allerede behandlet." });
      }
      const updated = await prisma.accessGrant.update({
        where: { id: grant.id },
        data: { status: "GRANTED" },
        include: grantInclude,
      });
      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "history_access.granted",
          resource: "AccessGrant",
          resourceId: grant.id,
          metadata: { studentId: grant.studentId, teacherId: grant.teacherId },
        },
      });
      return updated;
    },
  );

  app.post<{ Params: { id: string } }>(
    "/access-grants/:id/revoke",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const grant = await prisma.accessGrant.findUnique({ where: { id: request.params.id } });
      if (!grant || grant.studentId !== request.user.sub) {
        return reply.code(404).send({ error: "Access grant not found." });
      }
      if (grant.status !== "GRANTED") {
        return reply.code(409).send({ error: "Adgangen er ikke aktiv." });
      }
      const updated = await prisma.accessGrant.update({
        where: { id: grant.id },
        data: { status: "REVOKED" },
        include: grantInclude,
      });
      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "history_access.revoked",
          resource: "AccessGrant",
          resourceId: grant.id,
          metadata: { studentId: grant.studentId, teacherId: grant.teacherId },
        },
      });
      return updated;
    },
  );
}
