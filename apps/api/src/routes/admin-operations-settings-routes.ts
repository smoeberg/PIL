import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@pil/database";

type ConfigInput = {
  hostingProvider: string | null;
  hostingRegion: string | null;
  databaseProvider: string | null;
  databaseRegion: string | null;
  storageProvider: string | null;
  storageRegion: string | null;
  backupProvider: string | null;
  backupRegion: string | null;
  emailProvider: string | null;
  emailRegion: string | null;
  rpoHours: number | null;
  rtoHours: number | null;
  retentionDays: number | null;
};

const fields = [
  "hostingProvider", "hostingRegion", "databaseProvider", "databaseRegion",
  "storageProvider", "storageRegion", "backupProvider", "backupRegion",
  "emailProvider", "emailRegion", "rpoHours", "rtoHours", "retentionDays",
] as const;

const normalize = (value: string | null): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

export function registerAdminOperationsSettingsRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requirePilAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { role: true, status: true },
    });
    if (actor?.role !== "PIL_ADMIN" || actor.status !== "ACTIVE") {
      await reply.code(403).send({ error: "Kun aktive PIL-administratorer har adgang til driftsindstillingerne." });
      return false;
    }
    return true;
  };

  app.get("/admin/operations-settings", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const config = await prisma.platformOperationsConfig.findUnique({ where: { id: 1 } });
    return { config };
  });

  app.put("/admin/operations-settings", {
    preHandler: [app.authenticate],
    schema: {
      body: {
        type: "object",
        additionalProperties: false,
        required: [...fields],
        properties: {
          hostingProvider: { type: ["string", "null"], maxLength: 200 },
          hostingRegion: { type: ["string", "null"], maxLength: 200 },
          databaseProvider: { type: ["string", "null"], maxLength: 200 },
          databaseRegion: { type: ["string", "null"], maxLength: 200 },
          storageProvider: { type: ["string", "null"], maxLength: 200 },
          storageRegion: { type: ["string", "null"], maxLength: 200 },
          backupProvider: { type: ["string", "null"], maxLength: 200 },
          backupRegion: { type: ["string", "null"], maxLength: 200 },
          emailProvider: { type: ["string", "null"], maxLength: 200 },
          emailRegion: { type: ["string", "null"], maxLength: 200 },
          rpoHours: { type: ["integer", "null"], minimum: 0 },
          rtoHours: { type: ["integer", "null"], minimum: 0 },
          retentionDays: { type: ["integer", "null"], minimum: 1 },
        },
      },
    },
  }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const input = request.body as ConfigInput;
    const values: ConfigInput = {
      hostingProvider: normalize(input.hostingProvider),
      hostingRegion: normalize(input.hostingRegion),
      databaseProvider: normalize(input.databaseProvider),
      databaseRegion: normalize(input.databaseRegion),
      storageProvider: normalize(input.storageProvider),
      storageRegion: normalize(input.storageRegion),
      backupProvider: normalize(input.backupProvider),
      backupRegion: normalize(input.backupRegion),
      emailProvider: normalize(input.emailProvider),
      emailRegion: normalize(input.emailRegion),
      rpoHours: input.rpoHours,
      rtoHours: input.rtoHours,
      retentionDays: input.retentionDays,
    };

    const config = await prisma.$transaction(async (tx) => {
      const saved = await tx.platformOperationsConfig.upsert({
        where: { id: 1 },
        create: { id: 1, ...values },
        update: values,
      });
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "admin.operations_settings.updated",
          resource: "PlatformOperationsConfig",
          resourceId: "1",
          metadata: { changedFields: [...fields] },
        },
      });
      return saved;
    });

    return { config };
  });
}
