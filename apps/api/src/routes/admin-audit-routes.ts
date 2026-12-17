import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@pil/database";

export function registerAdminAuditRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requirePilAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { role: true, status: true },
    });
    if (actor?.role !== "PIL_ADMIN" || actor.status !== "ACTIVE") {
      await reply.code(403).send({ error: "Kun aktive PIL-administratorer har adgang til platformens auditlog." });
      return false;
    }
    return true;
  };

  app.get("/admin/audit", {
    preHandler: [app.authenticate],
    schema: {
      querystring: {
        type: "object",
        additionalProperties: false,
        properties: { limit: { type: "integer", minimum: 1, maximum: 100 } },
      },
    },
  }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const { limit = 100 } = request.query as { limit?: number };
    const events = await prisma.auditEvent.findMany({
      orderBy: { occurredAt: "desc" },
      take: limit,
      select: { id: true, actorId: true, action: true, resource: true, resourceId: true, occurredAt: true },
    });
    const actorIds = [...new Set(events.flatMap((event) => event.actorId ? [event.actorId] : []))];
    const actors = await Promise.all(actorIds.map(async (id) => {
      const actor = await prisma.user.findUnique({
        where: { id },
        select: { displayName: true, email: true },
      });
      return [id, actor ? { displayName: actor.displayName, email: actor.email } : null] as const;
    }));
    const actorById = new Map(actors);
    return {
      generatedAt: new Date().toISOString(),
      events: events.map((event) => ({
        id: event.id,
        action: event.action,
        resource: event.resource,
        resourceId: event.resourceId,
        occurredAt: event.occurredAt,
        actor: event.actorId ? actorById.get(event.actorId) ?? null : null,
      })),
    };
  });
}
