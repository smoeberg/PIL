import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@pil/database";

export function registerOrganizationAdminRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requireOrganizationAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
    // Organisationsadministratoradgang er et organisationsafgrænset medlemskab.
    // Den globale konto-/portalrolle må ikke give eller fjerne denne adgang.
    const memberships = await prisma.membership.findMany({
      where: { userId: request.user.sub, role: "ORGANIZATION_ADMIN", active: true },
      select: { organizationId: true, organization: { select: { id: true, name: true, kind: true, contactPerson: true, contactEmail: true, contactPhone: true } } },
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
        contactPerson: membership.organization.contactPerson,
        contactEmail: membership.organization.contactEmail,
        contactPhone: membership.organization.contactPhone,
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

      const [relationships, invitations, memberships] = await Promise.all([
        prisma.teachingRelationship.findMany({
          where: { organizationId: membership.organizationId },
          select: { id: true },
        }),
        prisma.organizationInvitation.findMany({
          where: { organizationId: membership.organizationId },
          select: { id: true },
        }),
        prisma.membership.findMany({
          where: { organizationId: membership.organizationId },
          select: { id: true },
        }),
      ]);
      const relationshipIds = relationships.map((item) => item.id);
      const invitationIds = invitations.map((item) => item.id);
      const membershipIds = memberships.map((item) => item.id);
      const [relationshipEvents, invitationEvents, membershipEvents, organizationEvents] = await Promise.all([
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
        membershipIds.length ? prisma.auditEvent.findMany({
          where: { resource: "Membership", resourceId: { in: membershipIds } },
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
      const events = [...relationshipEvents, ...invitationEvents, ...membershipEvents, ...organizationEvents]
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


  app.patch<{
    Params: { organizationId: string };
    Body: { name?: string; contactPerson?: string | null; contactEmail?: string | null; contactPhone?: string | null };
  }>(
    "/organization-admin/organizations/:organizationId",
    {
      preHandler: [app.authenticate],
      schema: {
        params: {
          type: "object", required: ["organizationId"], additionalProperties: false,
          properties: { organizationId: { type: "string", format: "uuid" } },
        },
        body: {
          type: "object", minProperties: 1, additionalProperties: false,
          properties: {
            name: { type: "string", minLength: 1, maxLength: 120 },
            contactPerson: { anyOf: [{ type: "string", maxLength: 120 }, { type: "null" }] },
            contactEmail: { anyOf: [{ type: "string", format: "email", maxLength: 254 }, { type: "null" }] },
            contactPhone: { anyOf: [{ type: "string", maxLength: 40 }, { type: "null" }] },
          },
        },
      },
    },
    async (request, reply) => {
      const adminMemberships = await requireOrganizationAdmin(request, reply);
      if (!adminMemberships) return;
      const membership = adminMemberships.find((item) => item.organizationId === request.params.organizationId);
      if (!membership) return reply.code(404).send({ error: "Organisationen blev ikke fundet." });

      const data: { name?: string; contactPerson?: string | null; contactEmail?: string | null; contactPhone?: string | null } = {};
      const changedFields: string[] = [];
      if (request.body.name !== undefined) {
        const name = request.body.name.trim();
        if (!name) return reply.code(400).send({ error: "Organisationsnavnet må ikke være tomt." });
        data.name = name;
        changedFields.push("name");
      }
      for (const field of ["contactPerson", "contactEmail", "contactPhone"] as const) {
        if (request.body[field] !== undefined) {
          const value = request.body[field];
          data[field] = typeof value === "string" && value.trim() ? value.trim() : null;
          changedFields.push(field);
        }
      }

      try {
        return await prisma.$transaction(async (tx) => {
          const currentAdminMembership = await tx.membership.findFirst({
            where: {
              userId: request.user.sub,
              organizationId: membership.organizationId,
              role: "ORGANIZATION_ADMIN",
              active: true,
            },
            select: { id: true },
          });
          if (!currentAdminMembership) {
            return reply.code(403).send({ error: "Organisationsadministratoradgangen er ikke længere aktiv." });
          }
          const organization = await tx.organization.update({
            where: { id: membership.organizationId },
            data,
            select: { id: true, name: true, kind: true, contactPerson: true, contactEmail: true, contactPhone: true },
          });
          await tx.auditEvent.create({
            data: {
              actorId: request.user.sub,
              action: "organization.updated",
              resource: "Organization",
              resourceId: organization.id,
              metadata: { changedFields },
            },
          });
          return { organization };
        }, { isolationLevel: "Serializable" });
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") {
          return reply.code(409).send({ error: "Medlemskabet blev ændret samtidig. Opdater siden og prøv igen." });
        }
        throw error;
      }
    },
  );


  app.patch<{ Params: { organizationId: string; membershipId: string }; Body: { role: "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN" } }>(
    "/organization-admin/organizations/:organizationId/members/:membershipId",
    {
      preHandler: [app.authenticate],
      schema: {
        params: {
          type: "object", required: ["organizationId", "membershipId"], additionalProperties: false,
          properties: {
            organizationId: { type: "string", format: "uuid" },
            membershipId: { type: "string", format: "uuid" },
          },
        },
        body: {
          type: "object", required: ["role"], additionalProperties: false,
          properties: { role: { type: "string", enum: ["TEACHER", "STUDENT", "ORGANIZATION_ADMIN"] } },
        },
      },
    },
    async (request, reply) => {
      const adminMemberships = await requireOrganizationAdmin(request, reply);
      if (!adminMemberships) return;
      const organizationMembership = adminMemberships.find((item) => item.organizationId === request.params.organizationId);
      if (!organizationMembership) return reply.code(404).send({ error: "Organisationen blev ikke fundet." });

      try {
        return await prisma.$transaction(async (tx) => {
          const currentAdminMembership = await tx.membership.findFirst({
            where: {
              userId: request.user.sub,
              organizationId: organizationMembership.organizationId,
              role: "ORGANIZATION_ADMIN",
              active: true,
            },
          });
          if (!currentAdminMembership) {
            return reply.code(403).send({ error: "Organisationsadministratoradgangen er ikke længere aktiv." });
          }

          const membership = await tx.membership.findFirst({
            where: { id: request.params.membershipId, organizationId: organizationMembership.organizationId, active: true },
          });
          if (!membership) return reply.code(404).send({ error: "Det aktive medlemskab blev ikke fundet." });
          if (membership.role === request.body.role) {
            return { membership: { id: membership.id, userId: membership.userId, role: membership.role, active: true } };
          }

          // A membership role change must not silently detach a teacher or student
          // from an active teaching relationship. Ending that relationship is a
          // separate, explicit workflow with its own audit and student safeguards.
          if (membership.role === "TEACHER" || membership.role === "STUDENT") {
            const activeRelationship = await tx.teachingRelationship.findFirst({
              where: {
                organizationId: organizationMembership.organizationId,
                status: "ACTIVE",
                OR: membership.role === "TEACHER"
                  ? [{ teacherId: membership.userId }]
                  : [{ studentId: membership.userId }],
              },
              select: { id: true },
            });
            if (activeRelationship) {
              return reply.code(409).send({
                error: "Medlemsrollen kan ikke ændres, mens medlemmet har en aktiv undervisningsrelation. Afslut relationen via det særskilte relationsflow først.",
              });
            }
          }

          if (membership.role === "ORGANIZATION_ADMIN" && request.body.role !== "ORGANIZATION_ADMIN") {
            const activeAdmins = await tx.membership.count({
              where: { organizationId: organizationMembership.organizationId, role: "ORGANIZATION_ADMIN", active: true },
            });
            if (activeAdmins <= 1) {
              return reply.code(409).send({ error: "Organisationens sidste aktive administrator kan ikke nedgraderes." });
            }
          }

          const updated = await tx.membership.updateMany({
            where: { id: membership.id, organizationId: organizationMembership.organizationId, active: true, role: membership.role },
            data: { active: false },
          });
          if (updated.count !== 1) {
            return reply.code(409).send({ error: "Medlemskabet blev ændret samtidig. Opdater siden og prøv igen." });
          }

          const replacement = await tx.membership.upsert({
            where: { userId_organizationId_role: {
              userId: membership.userId,
              organizationId: organizationMembership.organizationId,
              role: request.body.role,
            } },
            create: {
              userId: membership.userId,
              organizationId: organizationMembership.organizationId,
              role: request.body.role,
              active: true,
            },
            update: { active: true },
          });
          await tx.auditEvent.create({
            data: {
              actorId: request.user.sub,
              action: "organization.member_role_changed",
              resource: "Membership",
              resourceId: membership.id,
              metadata: {
                organizationId: organizationMembership.organizationId,
                userId: membership.userId,
                previousRole: membership.role,
                newRole: request.body.role,
                resultingMembershipId: replacement.id,
              },
            },
          });
          return { membership: { id: replacement.id, userId: replacement.userId, role: replacement.role, active: replacement.active } };
        }, { isolationLevel: "Serializable" });
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") {
          return reply.code(409).send({ error: "Medlemskabet blev ændret samtidig. Opdater siden og prøv igen." });
        }
        throw error;
      }
    },
  );

  app.delete<{ Params: { organizationId: string; membershipId: string } }>("/organization-admin/organizations/:organizationId/members/:membershipId", {
    preHandler: [app.authenticate],
    schema: { params: { type: "object", required: ["organizationId", "membershipId"], additionalProperties: false, properties: { organizationId: { type: "string", format: "uuid" }, membershipId: { type: "string", format: "uuid" } } } },
  }, async (request, reply) => {
    const admins = await requireOrganizationAdmin(request, reply);
    if (!admins) return;
    const org = admins.find((item) => item.organizationId === request.params.organizationId);
    if (!org) return reply.code(404).send({ error: "Organisationen blev ikke fundet." });
    try {
      return await prisma.$transaction(async (tx) => {
        const currentAdmin = await tx.membership.findFirst({ where: { userId: request.user.sub, organizationId: org.organizationId, role: "ORGANIZATION_ADMIN", active: true } });
        if (!currentAdmin) return reply.code(403).send({ error: "Organisationsadministratoradgangen er ikke længere aktiv." });
        const member = await tx.membership.findFirst({ where: { id: request.params.membershipId, organizationId: org.organizationId, active: true } });
        if (!member) return reply.code(404).send({ error: "Det aktive medlemskab blev ikke fundet." });
        if (member.role === "ORGANIZATION_ADMIN") {
          const count = await tx.membership.count({ where: { organizationId: org.organizationId, role: "ORGANIZATION_ADMIN", active: true } });
          if (count <= 1) return reply.code(409).send({ error: "Organisationens sidste aktive administrator kan ikke fraknyttes." });
        }
        if (member.role === "TEACHER" || member.role === "STUDENT") {
          const relation = await tx.teachingRelationship.findFirst({ where: { organizationId: org.organizationId, status: "ACTIVE", OR: member.role === "TEACHER" ? [{ teacherId: member.userId }] : [{ studentId: member.userId }] }, select: { id: true } });
          if (relation) return reply.code(409).send({ error: "Medlemmet kan ikke fraknyttes, mens der findes en aktiv undervisningsrelation. Afslut relationen via det særskilte relationsflow først." });
        }
        const result = await tx.membership.updateMany({ where: { id: member.id, organizationId: org.organizationId, active: true, role: member.role }, data: { active: false } });
        if (result.count !== 1) return reply.code(409).send({ error: "Medlemskabet blev ændret samtidig. Opdater siden og prøv igen." });
        await tx.auditEvent.create({ data: { actorId: request.user.sub, action: "organization.member_removed", resource: "Membership", resourceId: member.id, metadata: { organizationId: org.organizationId, userId: member.userId, previousRole: member.role } } });
        return { membership: { id: member.id, active: false } };
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") return reply.code(409).send({ error: "Medlemskabet blev ændret samtidig. Opdater siden og prøv igen." });
      throw error;
    }
  });

  app.get<{ Querystring: { organizationId: string; from?: string; to?: string } }>(
    "/organization-admin/reports",
    {
      preHandler: [app.authenticate],
      schema: {
        querystring: {
          type: "object",
          required: ["organizationId"],
          additionalProperties: false,
          properties: {
            organizationId: { type: "string", format: "uuid" },
            from: { type: "string", format: "date-time" },
            to: { type: "string", format: "date-time" },
          },
        },
      },
    },
    async (request, reply) => {
      const adminMemberships = await requireOrganizationAdmin(request, reply);
      if (!adminMemberships) return;
      const membership = adminMemberships.find((item) => item.organizationId === request.query.organizationId);
      if (!membership) return reply.code(404).send({ error: "Organisationen blev ikke fundet." });
      const from = request.query.from ? new Date(request.query.from) : null;
      const to = request.query.to ? new Date(request.query.to) : null;
      if (from && to && from > to) return reply.code(400).send({ error: "Fra-datoen må ikke være efter til-datoen." });
      const organizationId = membership.organizationId;
      const createdAt = from || to ? {
        ...(from ? { gte: from } : {}),
        ...(to ? { lte: to } : {}),
      } : undefined;
      const [members, teachers, students, activeRelationships, pendingInvitations, completedPracticeSessions, sharedFeedback] = await Promise.all([
        prisma.membership.count({ where: { organizationId, active: true } }),
        prisma.membership.count({ where: { organizationId, active: true, role: "TEACHER" } }),
        prisma.membership.count({ where: { organizationId, active: true, role: "STUDENT" } }),
        prisma.teachingRelationship.count({ where: { organizationId, status: "ACTIVE" } }),
        prisma.organizationInvitation.count({ where: { organizationId, status: "PENDING", expiresAt: { gt: new Date() } } }),
        prisma.practiceSession.count({
          where: {
            assignment: { relationship: { organizationId } },
            endedAt: { not: null },
            ...(createdAt ? { startedAt: createdAt } : {}),
          },
        }),
        prisma.feedback.count({
          where: {
            assignment: { relationship: { organizationId } },
            status: "SHARED",
            ...(createdAt ? { createdAt } : {}),
          },
        }),
      ]);
      return {
        generatedAt: new Date().toISOString(),
        organization: { id: organizationId, name: membership.organization.name },
        period: { from: from?.toISOString() ?? null, to: to?.toISOString() ?? null },
        metrics: {
          members,
          teachers,
          students,
          activeRelationships,
          pendingInvitations,
          completedPracticeSessions,
          sharedFeedback,
        },
      };
    },
  );
}
