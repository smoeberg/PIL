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
      const [members, teacherCount, studentCount, activeRelationshipCount, pendingInvitationCount] = await Promise.all([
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
          pendingInvitations: pendingInvitationCount,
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
}
