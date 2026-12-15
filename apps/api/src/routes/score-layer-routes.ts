import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import { idParams } from "./shared.js";

export function registerScoreLayerRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  app.get<{ Params: { id: string } }>(
    "/assignments/:id/score-layers",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const assignment = await prisma.assignment.findUnique({
        where: { id: request.params.id },
        include: { relationship: true },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }

      const relationship = assignment.relationship;
      const isStudent = relationship.studentId === request.user.sub;
      const isActiveTeacher =
        relationship.teacherId === request.user.sub && relationship.status === "ACTIVE";
      if (!isStudent && !isActiveTeacher) {
        const grant = await prisma.accessGrant.findFirst({
          where: {
            studentId: relationship.studentId,
            teacherId: request.user.sub,
            status: "GRANTED",
          },
        });
        if (!grant) {
          return reply.code(403).send({ error: "You are not allowed to view these score layers." });
        }
      }

      const layers = await prisma.scoreLayer.findMany({
        where: { assignmentId: assignment.id },
        include: {
          revisions: { orderBy: { revision: "asc" } },
          proposals: { orderBy: { createdAt: "asc" } },
        },
        orderBy: { kind: "asc" },
      });

      return {
        assignmentId: assignment.id,
        basePieceVersionId: assignment.pieceVersionId,
        layers,
      };
    },
  );
}
