import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@pil/database";

type ProfileInput = {
  displayName: string | null;
  legalName: string | null;
  cvrNumber: string | null;
  addressLine1: string | null;
  postalCode: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
};

const normalize = (value: string | null): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

const fields = [
  "displayName", "legalName", "cvrNumber", "addressLine1", "postalCode", "city",
  "region", "country", "contactName", "contactEmail", "contactPhone", "website",
] as const;

export function registerAdminPlatformProfileRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requirePilAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { role: true, status: true },
    });
    if (actor?.role !== "PIL_ADMIN" || actor.status !== "ACTIVE") {
      await reply.code(403).send({ error: "Kun aktive PIL-administratorer har adgang til virksomhedsprofilen." });
      return false;
    }
    return true;
  };

  app.get("/admin/platform-profile", {
    preHandler: [app.authenticate],
  }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const profile = await prisma.platformProfile.findUnique({ where: { id: 1 } });
    return { profile };
  });

  app.put("/admin/platform-profile", {
    preHandler: [app.authenticate],
    schema: {
      body: {
        type: "object",
        additionalProperties: false,
        required: [...fields],
        properties: {
          displayName: { type: ["string", "null"], maxLength: 200 },
          legalName: { type: ["string", "null"], maxLength: 200 },
          cvrNumber: { type: ["string", "null"], maxLength: 32 },
          addressLine1: { type: ["string", "null"], maxLength: 200 },
          postalCode: { type: ["string", "null"], maxLength: 32 },
          city: { type: ["string", "null"], maxLength: 100 },
          region: { type: ["string", "null"], maxLength: 100 },
          country: { type: ["string", "null"], maxLength: 100 },
          contactName: { type: ["string", "null"], maxLength: 200 },
          contactEmail: { type: ["string", "null"], format: "email", maxLength: 254 },
          contactPhone: { type: ["string", "null"], maxLength: 64 },
          website: { type: ["string", "null"], maxLength: 500 },
        },
      },
    },
  }, async (request, reply) => {
    if (!await requirePilAdmin(request, reply)) return;
    const input = request.body as ProfileInput;
    const values: ProfileInput = {
      displayName: normalize(input.displayName),
      legalName: normalize(input.legalName),
      cvrNumber: normalize(input.cvrNumber),
      addressLine1: normalize(input.addressLine1),
      postalCode: normalize(input.postalCode),
      city: normalize(input.city),
      region: normalize(input.region),
      country: normalize(input.country),
      contactName: normalize(input.contactName),
      contactEmail: normalize(input.contactEmail),
      contactPhone: normalize(input.contactPhone),
      website: normalize(input.website),
    };

    const profile = await prisma.$transaction(async (tx) => {
      const saved = await tx.platformProfile.upsert({
        where: { id: 1 },
        create: { id: 1, ...values },
        update: values,
      });
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "platform_profile.updated",
          resource: "PlatformProfile",
          resourceId: "1",
          metadata: { changedFields: [...fields] },
        },
      });
      return saved;
    });

    return { profile };
  });
}
