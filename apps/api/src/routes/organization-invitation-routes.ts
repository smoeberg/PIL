import { createCipheriv, createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@pil/database";
import { SESSION_COOKIE } from "./session-cookie.js";

const INVITABLE_ROLES = ["TEACHER", "STUDENT", "ORGANIZATION_ADMIN"] as const;
type InvitableRole = typeof INVITABLE_ROLES[number];
const INVITATION_TTL_DAYS = 7;

const createSchema = {
  body: {
    type: "object",
    required: ["organizationId", "email", "role"],
    additionalProperties: false,
    properties: {
      organizationId: { type: "string", format: "uuid" },
      email: { type: "string", format: "email", maxLength: 200 },
      role: { type: "string", enum: INVITABLE_ROLES },
    },
  },
} as const;

const listSchema = {
  querystring: {
    type: "object",
    required: ["organizationId"],
    additionalProperties: false,
    properties: { organizationId: { type: "string", format: "uuid" } },
  },
} as const;

const acceptSchema = {
  body: {
    type: "object",
    required: ["token"],
    additionalProperties: false,
    properties: {
      token: { type: "string", minLength: 32, maxLength: 200 },
      displayName: { type: "string", minLength: 1, maxLength: 120 },
    },
  },
} as const;

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function encryptionKey(): Buffer {
  const configured = process.env.ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY;
  if (configured) {
    const key = Buffer.from(configured, "base64");
    if (key.length !== 32) throw new Error("ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY skal være 32 bytes base64-kodet.");
    return key;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY er påkrævet i produktion.");
  }
  return createHash("sha256").update(process.env.JWT_SECRET ?? "pil-local-invitation-key").digest();
}

function encryptDeliveryToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(":");
}

function safeInvitation(invitation: {
  id: string; email: string; role: string; status: string; expiresAt: Date;
  createdAt: Date; acceptedAt: Date | null; outbox?: { status: string; attempts: number; sentAt: Date | null } | null;
}) {
  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    status: invitation.status === "PENDING" && invitation.expiresAt <= new Date() ? "EXPIRED" : invitation.status,
    expiresAt: invitation.expiresAt,
    createdAt: invitation.createdAt,
    acceptedAt: invitation.acceptedAt,
    emailDelivery: invitation.outbox ? {
      status: invitation.outbox.status,
      attempts: invitation.outbox.attempts,
      sentAt: invitation.outbox.sentAt,
    } : null,
  };
}

export function registerOrganizationInvitationRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requireAdminForOrganization = async (request: FastifyRequest, reply: FastifyReply, organizationId: string) => {
    // Adgang afgøres af aktivt administrator-medlemskab i netop denne organisation.
    // Den globale brugerrolle er uafhængig af organisationsrollen.
    const membership = await prisma.membership.findFirst({
      where: { userId: request.user.sub, organizationId, role: "ORGANIZATION_ADMIN", active: true },
      select: { id: true },
    });
    if (!membership) {
      await reply.code(404).send({ error: "Organisationen blev ikke fundet." });
      return false;
    }
    return true;
  };

  app.get<{ Querystring: { organizationId: string } }>(
    "/organization-admin/invitations",
    { preHandler: [app.authenticate], schema: listSchema },
    async (request, reply) => {
      if (!await requireAdminForOrganization(request, reply, request.query.organizationId)) return;
      const invitations = await prisma.organizationInvitation.findMany({
        where: { organizationId: request.query.organizationId },
        include: { outbox: { select: { status: true, attempts: true, sentAt: true } } },
        orderBy: { createdAt: "desc" },
      });
      return { invitations: invitations.map(safeInvitation) };
    },
  );

  app.post<{ Body: { organizationId: string; email: string; role: InvitableRole } }>(
    "/organization-admin/invitations",
    { preHandler: [app.authenticate], schema: createSchema, config: { rateLimit: { max: 20, timeWindow: "1 hour" } } },
    async (request, reply) => {
      const { organizationId } = request.body;
      if (!await requireAdminForOrganization(request, reply, organizationId)) return;
      const email = request.body.email.trim().toLowerCase();
      const role = request.body.role;
      if (!INVITABLE_ROLES.includes(role)) return reply.code(400).send({ error: "Denne rolle kan ikke inviteres." });
      const now = new Date();
      const existing = await prisma.organizationInvitation.findFirst({
        where: { organizationId, email, status: "PENDING", expiresAt: { gt: now } },
        select: { id: true },
      });
      if (existing) return reply.code(409).send({ error: "Der findes allerede en aktiv invitation til denne e-mail." });

      const rawToken = randomBytes(32).toString("base64url");
      const expiresAt = new Date(now.getTime() + INVITATION_TTL_DAYS * 24 * 60 * 60 * 1000);
      try {
        const invitation = await prisma.$transaction(async (tx) => {
          const currentAdmin = await tx.membership.findFirst({
            where: { userId: request.user.sub, organizationId, role: "ORGANIZATION_ADMIN", active: true },
            select: { id: true },
          });
          if (!currentAdmin) return null;
          const created = await tx.organizationInvitation.create({
            data: { organizationId, inviterId: request.user.sub, email, role, tokenHash: tokenHash(rawToken), expiresAt },
          });
          const tokenCiphertext = encryptDeliveryToken(rawToken);
          await tx.organizationInvitationEmailOutbox.create({
            data: { invitationId: created.id, tokenCiphertext, status: "PENDING", nextAttemptAt: now },
          });
          await tx.auditEvent.create({
            data: {
              actorId: request.user.sub,
              action: "organization.invitation.created",
              resource: "OrganizationInvitation",
              resourceId: created.id,
              metadata: { organizationId, role },
            },
          });
          return created;
        }, { isolationLevel: "Serializable" });
        if (!invitation) return reply.code(403).send({ error: "Organisationsadministratoradgangen er ikke længere aktiv." });
        return reply.code(201).send({ invitation: safeInvitation({ ...invitation, outbox: null }), delivery: "QUEUED" });
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") {
          return reply.code(409).send({ error: "Medlemskabet blev ændret samtidig. Opdater siden og prøv igen." });
        }
        throw error;
      }
    },
  );

  app.post<{ Params: { invitationId: string } }>(
    "/organization-admin/invitations/:invitationId/revoke",
    {
      preHandler: [app.authenticate],
      schema: {
        params: {
          type: "object", required: ["invitationId"], additionalProperties: false,
          properties: { invitationId: { type: "string", format: "uuid" } },
        },
      },
    },
    async (request, reply) => {
      const invitation = await prisma.organizationInvitation.findUnique({ where: { id: request.params.invitationId } });
      if (!invitation) return reply.code(404).send({ error: "Invitationen blev ikke fundet." });
      if (!await requireAdminForOrganization(request, reply, invitation.organizationId)) return;
      const now = new Date();
      try {
        const revoked = await prisma.$transaction(async (tx) => {
          const currentAdmin = await tx.membership.findFirst({
            where: { userId: request.user.sub, organizationId: invitation.organizationId, role: "ORGANIZATION_ADMIN", active: true },
            select: { id: true },
          });
          if (!currentAdmin) return null;
          const changed = await tx.organizationInvitation.updateMany({
            where: { id: invitation.id, status: "PENDING", expiresAt: { gt: now } },
            data: { status: "REVOKED" },
          });
          if (changed.count !== 1) return false;
          await tx.organizationInvitationEmailOutbox.updateMany({
            where: { invitationId: invitation.id, status: { in: ["PENDING", "FAILED", "PROCESSING"] } },
            data: {
              status: "CANCELLED",
              tokenCiphertext: "",
              nextAttemptAt: null,
              leaseUntil: null,
              lockedBy: null,
              lastError: "Invitationen er tilbagekaldt.",
            },
          });
          await tx.auditEvent.create({
            data: {
              actorId: request.user.sub,
              action: "organization.invitation.revoked",
              resource: "OrganizationInvitation",
              resourceId: invitation.id,
              metadata: { organizationId: invitation.organizationId },
            },
          });
          return true;
        }, { isolationLevel: "Serializable" });
        if (revoked === null) return reply.code(403).send({ error: "Organisationsadministratoradgangen er ikke længere aktiv." });
        if (!revoked) return reply.code(409).send({ error: "Invitationen er allerede accepteret, tilbagekaldt eller udløbet." });
        return { status: "REVOKED" };
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") {
          return reply.code(409).send({ error: "Medlemskabet blev ændret samtidig. Opdater siden og prøv igen." });
        }
        throw error;
      }
    },
  );

  app.post<{ Body: { token: string; displayName?: string } }>(
    "/organization-invitations/accept",
    { schema: acceptSchema, config: { rateLimit: { max: 10, timeWindow: "1 hour" } } },
    async (request, reply) => {
      const hash = tokenHash(request.body.token);
      const invitation = await prisma.organizationInvitation.findUnique({
        where: { tokenHash: hash },
        include: { organization: { select: { id: true, name: true } } },
      });
      const now = new Date();
      if (!invitation || invitation.status !== "PENDING" || invitation.expiresAt <= now) {
        return reply.code(410).send({ error: "Invitationen er ugyldig, udløbet eller allerede brugt." });
      }

      let authenticatedUserId: string | null = null;
      const bearer = request.headers.authorization?.startsWith("Bearer ")
        ? request.headers.authorization.slice(7)
        : null;
      const sessionToken = bearer ?? request.cookies[SESSION_COOKIE];
      if (sessionToken) {
        try {
          authenticatedUserId = app.jwt.verify<{ sub: string }>(sessionToken).sub;
        } catch {
          return reply.code(401).send({ error: "Log ind igen for at acceptere invitationen." });
        }
      }

      try {
        const accepted = await prisma.$transaction(async (tx) => {
          const claimed = await tx.organizationInvitation.updateMany({
            where: { id: invitation.id, status: "PENDING", expiresAt: { gt: now } },
            data: { status: "ACCEPTED", acceptedAt: now },
          });
          if (claimed.count !== 1) throw new Error("INVITATION_ALREADY_USED");

          const existingUser = await tx.user.findUnique({ where: { email: invitation.email } });
          let userId: string;
          if (existingUser) {
            if (!authenticatedUserId || authenticatedUserId !== existingUser.id) throw new Error("LOGIN_REQUIRED");
            if (existingUser.status !== "ACTIVE") throw new Error("ACCOUNT_INACTIVE");
            // Bevar kontoens globale rolle. Invitationens rolle oprettes kun
            // som medlemsrolle i den inviterende organisation.
            userId = existingUser.id;
          } else {
            if (authenticatedUserId) throw new Error("EMAIL_MISMATCH");
            const created = await tx.user.create({
              data: {
                email: invitation.email,
                displayName: request.body.displayName?.trim() || invitation.email.split("@")[0],
                role: invitation.role,
              },
              select: { id: true },
            });
            userId = created.id;
          }

          await tx.membership.upsert({
            where: { userId_organizationId_role: { userId, organizationId: invitation.organizationId, role: invitation.role } },
            create: { userId, organizationId: invitation.organizationId, role: invitation.role, active: true },
            update: { active: true },
          });
          await tx.organizationInvitationEmailOutbox.updateMany({
            where: { invitationId: invitation.id, status: { in: ["PENDING", "FAILED", "PROCESSING"] } },
            data: {
              status: "CANCELLED",
              tokenCiphertext: "",
              nextAttemptAt: null,
              leaseUntil: null,
              lockedBy: null,
              lastError: "Invitationen er accepteret.",
            },
          });
          await tx.auditEvent.create({
            data: {
              actorId: userId,
              action: "organization.invitation.accepted",
              resource: "OrganizationInvitation",
              resourceId: invitation.id,
              metadata: { organizationId: invitation.organizationId, role: invitation.role },
            },
          });
          return { userId, email: invitation.email, role: invitation.role, organization: invitation.organization };
        });
        return { status: "ACCEPTED", ...accepted, nextStep: authenticatedUserId ? "OPEN_PORTAL" : "SIGN_IN" };
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (message === "LOGIN_REQUIRED") return reply.code(401).send({ error: "Log ind med den inviterede e-mailadresse for at acceptere." });
        if (message === "EMAIL_MISMATCH") return reply.code(403).send({ error: "Log ud, og åbn invitationen med den inviterede e-mailadresse." });
        if (message === "ACCOUNT_INACTIVE") return reply.code(403).send({ error: "Kontoen er ikke aktiv og kan ikke tilknyttes organisationen." });
        if (message === "INVITATION_ALREADY_USED") return reply.code(410).send({ error: "Invitationen er allerede brugt eller tilbagekaldt." });
        throw error;
      }
    },
  );
}
