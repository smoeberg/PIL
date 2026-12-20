import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@pil/database";

type OrganizationQuery = { q?: string; page?: number };

export function registerAdminOrganizationRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requirePilAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { role: true, status: true },
    });
    if (actor?.role !== "PIL_ADMIN" || actor.status !== "ACTIVE") {
      await reply.code(403).send({ error: "Kun aktive PIL-administratorer har adgang til organisationsadministration." });
      return false;
    }
    return true;
  };

  app.get<{ Querystring: OrganizationQuery }>("/admin/organizations", {
    preHandler: [app.authenticate],
    schema: {
      querystring: {
        type: "object",
        additionalProperties: false,
        properties: {
          q: { type: "string", maxLength: 200 },
          page: { type: "integer", minimum: 1, maximum: 10000 },
        },
      },
    },
  }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const page = request.query.page ?? 1;
    const search = request.query.q?.trim();
    const where = search ? {
      name: { contains: search, mode: "insensitive" as const },
    } : {};

    const [total, organizations] = await Promise.all([
      prisma.organization.count({ where }),
      prisma.organization.findMany({
        where,
        orderBy: [{ name: "asc" }],
        skip: (page - 1) * 50,
        take: 50,
        select: { id: true, name: true, kind: true, createdAt: true },
      }),
    ]);

    const items = await Promise.all(organizations.map(async (organization) => {
      const [members, teachers, students, activeRelationships, pendingInvitations] = await Promise.all([
        prisma.membership.count({ where: { organizationId: organization.id, active: true } }),
        prisma.membership.count({ where: { organizationId: organization.id, active: true, role: "TEACHER" } }),
        prisma.membership.count({ where: { organizationId: organization.id, active: true, role: "STUDENT" } }),
        prisma.teachingRelationship.count({ where: { organizationId: organization.id, status: "ACTIVE" } }),
        prisma.organizationInvitation.count({
          where: { organizationId: organization.id, status: "PENDING", expiresAt: { gt: new Date() } },
        }),
      ]);
      return {
        ...organization,
        counts: { members, teachers, students, activeRelationships, pendingInvitations },
      };
    }));

    return { organizations: items, total, page, pageSize: 50 };
  });
}
