import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@pil/database";

const listSchema = {
  querystring: {
    type: "object",
    additionalProperties: false,
    properties: {
      q: { type: "string", maxLength: 200 },
      role: { type: "string", enum: ["TEACHER", "STUDENT", "ORGANIZATION_ADMIN", "PIL_ADMIN"] },
      status: { type: "string", enum: ["ACTIVE", "DISABLED", "ALL"] },
      page: { type: "integer", minimum: 1, maximum: 10000 },
    },
  },
} as const;

const statusSchema = {
  params: {
    type: "object",
    required: ["userId"],
    additionalProperties: false,
    properties: { userId: { type: "string", format: "uuid" } },
  },
  body: {
    type: "object",
    required: ["status"],
    additionalProperties: false,
    properties: { status: { type: "string", enum: ["ACTIVE", "DISABLED"] } },
  },
} as const;

export function registerAdminUserRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requirePilAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { role: true, status: true },
    });
    if (actor?.role !== "PIL_ADMIN" || actor.status !== "ACTIVE") {
      await reply.code(403).send({ error: "Kun aktive PIL-administratorer har adgang til brugeradministration." });
      return false;
    }
    return true;
  };

  app.get("/admin/users", {
    preHandler: [app.authenticate],
    schema: listSchema,
  }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const query = request.query as { q?: string; role?: string; status?: string; page?: number };
    const page = query.page ?? 1;
    const search = query.q?.trim();
    const where = {
      ...(query.role ? { role: query.role as "TEACHER" | "STUDENT" | "ORGANIZATION_ADMIN" | "PIL_ADMIN" } : {}),
      ...(query.status && query.status !== "ALL" ? { status: query.status } : {}),
      ...(search ? {
        OR: [
          { displayName: { contains: search, mode: "insensitive" as const } },
          { email: { contains: search, mode: "insensitive" as const } },
        ],
      } : {}),
    };
    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        orderBy: [{ displayName: "asc" }, { email: "asc" }],
        skip: (page - 1) * 50,
        take: 50,
        select: { id: true, displayName: true, email: true, role: true, status: true },
      }),
    ]);
    const usersWithMemberships = await Promise.all(users.map(async (user) => {
      const memberships = await prisma.membership.findMany({
        where: { userId: user.id },
        orderBy: [{ active: "desc" }, { createdAt: "asc" }],
        select: {
          id: true,
          role: true,
          active: true,
          organization: { select: { id: true, name: true, kind: true } },
        },
      });
      return {
        ...user,
        memberships: memberships.map((membership) => ({
          id: membership.id,
          role: membership.role,
          active: membership.active,
          organization: membership.organization
            ? { id: membership.organization.id, name: membership.organization.name, kind: membership.organization.kind }
            : null,
        })),
      };
    }));
    return { users: usersWithMemberships, total, page, pageSize: 50 };
  });

  app.patch("/admin/users/:userId/status", {
    preHandler: [app.authenticate],
    schema: statusSchema,
  }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const { userId } = request.params as { userId: string };
    const { status } = request.body as { status: "ACTIVE" | "DISABLED" };
    const actorId = request.user.sub;

    if (status === "DISABLED" && userId === actorId) {
      return reply.code(409).send({ error: "Du kan ikke deaktivere din egen administratoradgang." });
    }

    try {
      const updated = await prisma.$transaction(async (tx) => {
        const target = await tx.user.findUnique({
          where: { id: userId },
          select: { id: true, displayName: true, email: true, role: true, status: true },
        });
        if (!target) return null;
        if (target.status === status) return target;

        if (status === "DISABLED" && target.role === "PIL_ADMIN" && target.status === "ACTIVE") {
          const activeAdmins = await tx.user.count({ where: { role: "PIL_ADMIN", status: "ACTIVE" } });
          if (activeAdmins <= 1) {
            throw new Error("LAST_ACTIVE_PIL_ADMIN");
          }
        }

        const result = await tx.user.update({
          where: { id: userId },
          data: { status },
          select: { id: true, displayName: true, email: true, role: true, status: true },
        });
        await tx.auditEvent.create({
          data: {
            actorId,
            action: status === "DISABLED" ? "admin.user.disabled" : "admin.user.enabled",
            resource: "User",
            resourceId: userId,
            metadata: { previousStatus: target.status, newStatus: status, role: target.role },
          },
        });
        return result;
      }, { isolationLevel: "Serializable" });

      if (!updated) return reply.code(404).send({ error: "Brugeren blev ikke fundet." });
      return { user: updated };
    } catch (error) {
      if (error instanceof Error && error.message === "LAST_ACTIVE_PIL_ADMIN") {
        return reply.code(409).send({ error: "Den sidste aktive PIL-administrator kan ikke deaktiveres." });
      }
      if (error && typeof error === "object" && "code" in error && error.code === "P2034") {
        return reply.code(409).send({ error: "Brugerstatus blev ændret samtidigt. Genindlæs og prøv igen." });
      }
      throw error;
    }
  });
}
