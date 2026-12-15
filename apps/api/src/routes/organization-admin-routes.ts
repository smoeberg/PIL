import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@pil/database";

export function registerOrganizationAdminRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requireOrganizationAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { role: true, status: true },
    });
    if (user?.status !== "ACTIVE" || user.role !== "ORGANIZATION_ADMIN") {
      await reply.code(403).send({ error: "Kun organisationsadministratorer har adgang." });
      return null;
    }
    const memberships = await prisma.membership.findMany({
      where: { userId: request.user.sub, role: "ORGANIZATION_ADMIN", active: true },
      select: { organizationId: true, organization: { select: { id: true, name: true, kind: true } } },
      orderBy: { createdAt: "asc" },
    });
    if (memberships.length === 0) {
      await reply.code(403).send({ error: "Der er ingen aktive organisationsadministrator-medlemskaber." });
      return null;
    }
    return memberships;
  };

  app.get("/organization-admin/overview", { preHandler: [app.authenticate] }, async (request, reply) => {
    const adminMemberships = await requireOrganizationAdmin(request, reply);
    if (!adminMemberships) return;

    const organizations = await Promise.all(adminMemberships.map(async (membership) => {
      const organizationId = membership.organizationId;
      const [members, teacherCount, studentCount, activeRelationshipCount, pendingRelationshipCount, pendingOrganizationInvitationCount] = await Promise.all([
        prisma.membership.findMany({
          where: { organizationId, active: true },
          select: {
            id: true,
            role: true,
            createdAt: true,
            user: { select: { id: true, displayName: true, email: true, status: true } },
          },
          orderBy: [{ role: "asc" }, { createdAt: "asc" }],
        }),
        prisma.membership.count({ where: { organizationId, active: true, role: "TEACHER" } }),
        prisma.membership.count({ where: { organizationId, active: true, role: "STUDENT" } }),
        prisma.teachingRelationship.count({ where: { organizationId, status: "ACTIVE" } }),
        prisma.teachingRelationship.count({ where: { organizationId, status: "PENDING" } }),
        prisma.organizationInvitation.count({ where: { organizationId, status: "PENDING", expiresAt: { gt: new Date() } } }),
      ]);

      return {
        id: membership.organization.id,
        name: membership.organization.name,
        kind: membership.organization.kind,
        counts: {
          members: members.length,
          teachers: teacherCount,
          students: studentCount,
          activeTeachingRelationships: activeRelationshipCount,
          pendingInvitations: pendingRelationshipCount + pendingOrganizationInvitationCount,
        },
        members: members.map((member) => ({
          id: member.id,
          role: member.role,
          createdAt: member.createdAt,
          user: member.user,
        })),
      };
    }));

    return { organizations };
  });
  app.get<{ Querystring: { organizationId: string } }>(
    "/organization-admin/audit",
    {
      preHandler: [app.authenticate],
      schema: {
        querystring: {
          type: "object",
          required: ["organizationId"],
          additionalProperties: false,
          properties: { organizationId: { type: "string", format: "uuid" } },
        },
      },
    },
    async (request, reply) => {
      const adminMemberships = await requireOrganizationAdmin(request, reply);
      if (!adminMemberships) return;
      const membership = adminMemberships.find((item) => item.organizationId === request.query.organizationId);
      if (!membership) return reply.code(404).send({ error: "Organisationen blev ikke fundet." });

      const [relationships, invitations] = await Promise.all([
        prisma.teachingRelationship.findMany({
          where: { organizationId: membership.organizationId },
          select: { id: true },
        }),
        prisma.organizationInvitation.findMany({
          where: { organizationId: membership.organizationId },
          select: { id: true },
        }),
      ]);
      const relationshipIds = relationships.map((item) => item.id);
      const invitationIds = invitations.map((item) => item.id);
      const [relationshipEvents, invitationEvents, organizationEvents] = await Promise.all([
        relationshipIds.length ? prisma.auditEvent.findMany({
          where: { resource: "TeachingRelationship", resourceId: { in: relationshipIds } },
          select: { id: true, actorId: true, action: true, resourceId: true, occurredAt: true },
          orderBy: { occurredAt: "desc" },
          take: 50,
        }) : [],
        invitationIds.length ? prisma.auditEvent.findMany({
          where: { resource: "OrganizationInvitation", resourceId: { in: invitationIds } },
          select: { id: true, actorId: true, action: true, resourceId: true, occurredAt: true },
          orderBy: { occurredAt: "desc" },
          take: 50,
        }) : [],
        prisma.auditEvent.findMany({
          where: { resource: "Organization", resourceId: { in: [membership.organizationId] } },
          select: { id: true, actorId: true, action: true, resourceId: true, occurredAt: true },
          orderBy: { occurredAt: "desc" },
          take: 50,
        }),
      ]);
      const events = [...relationshipEvents, ...invitationEvents, ...organizationEvents]
        .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
        .slice(0, 50);

      const actorIds = [...new Set(events.map((event) => event.actorId).filter((id): id is string => Boolean(id)))];
      const actors = await Promise.all(actorIds.map((id) =>
        prisma.user.findUnique({ where: { id }, select: { displayName: true, email: true } }),
      ));
      const actorById = new Map(actorIds.map((id, index) => [id, actors[index]]));
      return {
        events: events.map((event) => ({
          id: event.id,
          action: event.action,
          occurredAt: event.occurredAt,
          resourceId: event.resourceId,
          actor: event.actorId ? actorById.get(event.actorId) ?? null : null,
        })),
      };
    },
  );


  app.patch<{ Params: { organizationId: string }; Body: { name: string } }>(
    "/organization-admin/organizations/:organizationId",
    {
      preHandler: [app.authenticate],
      schema: {
        params: {
          type: "object", required: ["organizationId"], additionalProperties: false,
          properties: { organizationId: { type: "string", format: "uuid" } },
        },
        body: {
          type: "object", required: ["name"], additionalProperties: false,
          properties: { name: { type: "string", minLength: 1, maxLength: 120 } },
        },
      },
    },
    async (request, reply) => {
      const adminMemberships = await requireOrganizationAdmin(request, reply);
      if (!adminMemberships) return;
      const membership = adminMemberships.find((item) => item.organizationId === request.params.organizationId);
      if (!membership) return reply.code(404).send({ error: "Organisationen blev ikke fundet." });

      const name = request.body.name.trim();
      if (!name) return reply.code(400).send({ error: "Organisationsnavnet må ikke være tomt." });

      return prisma.$transaction(async (tx) => {
        const organization = await tx.organization.update({
          where: { id: membership.organizationId },
          data: { name },
          select: { id: true, name: true, kind: true },
        });
        await tx.auditEvent.create({
          data: {
            actorId: request.user.sub,
            action: "organization.updated",
            resource: "Organization",
            resourceId: organization.id,
            metadata: { changedFields: ["name"] },
          },
        });
        return { organization };
      });
    },
  );

}
