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

  app.post("/admin/organizations", {
    preHandler: [app.authenticate],
    schema: {
      body: {
        type: "object",
        required: ["name", "kind"],
        additionalProperties: false,
        properties: {
          name: { type: "string", minLength: 1, maxLength: 200 },
          kind: { type: "string", enum: ["MUSIC_SCHOOL"] },
        },
      },
    },
  }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const { name, kind } = request.body as { name: string; kind: "MUSIC_SCHOOL" };
    const trimmedName = name.trim();
    if (!trimmedName) return reply.code(400).send({ error: "Organisationsnavnet må ikke være tomt." });

    const organization = await prisma.$transaction(async (tx) => {
      const created = await tx.organization.create({ data: { name: trimmedName, kind } });
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "organization.created",
          resource: "Organization",
          resourceId: created.id,
          metadata: { name: created.name, kind: created.kind },
        },
      });
      return { id: created.id, name: created.name, kind: created.kind, createdAt: created.createdAt };
    });
    return reply.code(201).send({ organization });
  });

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
