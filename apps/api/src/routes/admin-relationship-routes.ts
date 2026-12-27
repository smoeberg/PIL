import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@pil/database";

type RelationshipStatus = "PENDING" | "ACTIVE" | "ENDED" | "REVOKED" | "DECLINED";
type RelationshipQuery = { status?: RelationshipStatus };

export function registerAdminRelationshipRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requirePilAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { role: true, status: true },
    });
    if (actor?.role !== "PIL_ADMIN" || actor.status !== "ACTIVE") {
      await reply.code(403).send({ error: "Kun aktive PIL-administratorer har adgang til relationsfejlsøgning." });
      return false;
    }
    return true;
  };

  app.get<{ Querystring: RelationshipQuery }>("/admin/relationships", {
    preHandler: [app.authenticate],
    schema: {
      querystring: {
        type: "object",
        additionalProperties: false,
        properties: {
          status: { type: "string", enum: ["PENDING", "ACTIVE", "ENDED", "REVOKED", "DECLINED"] },
        },
      },
    },
  }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const { status } = request.query;
    const where = status ? { status } : {};
    const [total, relationships] = await Promise.all([
      prisma.teachingRelationship.count({ where }),
      prisma.teachingRelationship.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          teacher: { select: { id: true, displayName: true } },
          student: { select: { id: true, displayName: true } },
        },
      }),
    ]);

    return {
      total,
      relationships: relationships.map((link) => ({
        id: link.id,
        teacherId: link.teacherId,
        studentId: link.studentId,
        organizationId: link.organizationId,
        status: link.status,
        startsAt: link.startsAt?.toISOString() ?? null,
        endsAt: link.endsAt?.toISOString() ?? null,
        invitationEmailStatus: link.invitationEmailStatus,
        invitationEmailAttempts: link.invitationEmailAttempts,
        invitationEmailSentAt: link.invitationEmailSentAt?.toISOString() ?? null,
        createdAt: link.createdAt.toISOString(),
        teacher: link.teacher ? { id: link.teacher.id, displayName: link.teacher.displayName } : null,
        student: link.student ? { id: link.student.id, displayName: link.student.displayName } : null,
      })),
    };
  });
}
