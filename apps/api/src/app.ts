import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import fastifyCookie from "@fastify/cookie";
import fastifyJwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import helmet from "@fastify/helmet";
import { PrismaClient } from "@pil/database";
import { registerProgressionRoutes } from "./progression-routes.js";
import { createPrismaProgressionRepository } from "./prisma-progression-repository.js";
import { registerMuseBridgeRoutes } from "./muse-bridge.js";
import type { SourceStorage } from "./source-storage.js";
import { createConfiguredSourceStorage } from "./storage-factory.js";
import { SESSION_COOKIE } from "./routes/session-cookie.js";
import { registerAuthRoutes } from "./routes/auth-routes.js";
import { registerChildPictureLoginRoutes } from "./routes/child-picture-login-routes.js";
import { registerMeRoutes } from "./routes/me-routes.js";
import { registerPersonalSettingsRoutes } from "./routes/personal-settings-routes.js";
import { registerLevelRoutes } from "./routes/level-routes.js";
import { registerRelationshipRoutes } from "./routes/relationship-routes.js";
import { registerPieceRoutes } from "./routes/piece-routes.js";
import { registerAssignmentRoutes } from "./routes/assignment-routes.js";
import { registerSessionRoutes } from "./routes/session-routes.js";
import { registerNoteRoutes } from "./routes/note-routes.js";
import { registerTeacherNoteRoutes } from "./routes/teacher-note-routes.js";
import { registerTeacherLessonJournalRoutes } from "./routes/teacher-lesson-journal-routes.js";
import { registerScheduledLessonRoutes } from "./routes/scheduled-lesson-routes.js";
import { registerAudioRoutes } from "./routes/audio-routes.js";
import { registerAccessGrantRoutes } from "./routes/access-grant-routes.js";
import { registerScoreLayerRoutes } from "./routes/score-layer-routes.js";
import type { Mailer } from "./mailer.js";
import { createDatabaseMailer } from "./email-service.js";
import { registerAdminMailRoutes } from "./routes/admin-mail-routes.js";
import { registerAdminAuditRoutes } from "./routes/admin-audit-routes.js";
import { registerAdminOperationsRoutes } from "./routes/admin-operations-routes.js";
import { registerAdminUserRoutes } from "./routes/admin-user-routes.js";
import { registerAdminOrganizationRoutes } from "./routes/admin-organization-routes.js";
import { registerAdminPlatformProfileRoutes } from "./routes/admin-platform-profile-routes.js";
import { registerAdminOperationsSettingsRoutes } from "./routes/admin-operations-settings-routes.js";
import { registerAdminRelationshipRoutes } from "./routes/admin-relationship-routes.js";
import { registerOrganizationAdminRoutes } from "./routes/organization-admin-routes.js";
import { registerOrganizationInvitationRoutes } from "./routes/organization-invitation-routes.js";
import { registerMessageRoutes } from "./routes/message-routes.js";
import { registerReportRoutes } from "./routes/report-routes.js";
import { registerNotificationRoutes } from "./routes/notification-routes.js";


export type BuildServerOptions = {
  prisma?: PrismaClient;
  jwtSecret?: string;
  museBridgeApiKey?: string;
  audioStorage?: SourceStorage;
  sourceStorage?: SourceStorage;
  mailer?: Mailer;
  trustedProxies?: string[];
};

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: { sub: string; displayName?: string | null };
    user: { sub: string; displayName?: string | null };
  }
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export async function buildServer(options: BuildServerOptions = {}) {
  const prisma = options.prisma ?? new PrismaClient();
  const jwtSecret = options.jwtSecret ?? process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error("JWT_SECRET er påkrævet. Sæt den i .env eller giv den som option.");
  }
  const museBridgeApiKey = options.museBridgeApiKey ?? process.env.MUSE_BRIDGE_API_KEY;
  const audioStorage = options.audioStorage ?? createConfiguredSourceStorage("AUDIO_STORAGE_DIR", ".pil-audio");
  const sourceStorage = options.sourceStorage ?? createConfiguredSourceStorage("SOURCE_STORAGE_DIR", ".pil-sources");
  const audioRetentionDays = Math.max(1, Number(process.env.AUDIO_RETENTION_DAYS ?? 90));
  // Uden SCORE_LAYER_RETENTION_DAYS bevares elevlagets historik (ADR 0007, princip 1);
  // sættes variablen, sletter purge-jobbet udløbne elevlag.
  const rawScoreLayerRetentionDays = process.env.SCORE_LAYER_RETENTION_DAYS;
  const scoreLayerRetentionDays = rawScoreLayerRetentionDays === undefined || rawScoreLayerRetentionDays === ""
    ? null
    : Math.max(1, Number(rawScoreLayerRetentionDays));

  // Never trust forwarded headers implicitly. Operators must list only the
  // reverse-proxy addresses/CIDRs that can reach this API directly.
  const trustedProxies = options.trustedProxies ?? (process.env.TRUSTED_PROXIES ?? "")
    .split(",")
    .map((address) => address.trim())
    .filter(Boolean);

  const app = Fastify({
    logger: { level: process.env.LOG_LEVEL ?? "info" },
    trustProxy: trustedProxies.length > 0 ? trustedProxies : false,
  });
  const mailer = options.mailer ?? createDatabaseMailer(prisma, app.log);

  await app.register(cors, {
    origin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
  });
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: "1 minute",
    keyGenerator: (request) => request.ip,
  });
  await app.register(fastifyCookie);
  await app.register(fastifyJwt, { secret: jwtSecret });

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });

  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: 25 * 1024 * 1024 }, (_request, body, done) => {
    done(null, body);
  });

  // Én fælles autentificeringsvej: Bearer-header eller session-cookie,
  // efterfulgt af et aktivt-bruger-tjek. Bruges af alle endpoints, også
  // progressionens, så browserens cookie-login og deaktiverede brugere
  // behandles ens overalt.
  const resolveAuthenticatedUser = async (request: FastifyRequest): Promise<{ sub: string } | null> => {
    try {
      await request.jwtVerify();
    } catch {
      const cookieToken = request.cookies[SESSION_COOKIE];
      if (!cookieToken) {
        return null;
      }
      try {
        request.user = app.jwt.verify<{ sub: string; displayName?: string | null }>(cookieToken);
      } catch {
        return null;
      }
    }
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { status: true },
    });
    if (!user || user.status !== "ACTIVE") {
      return null;
    }
    return { sub: request.user.sub };
  };

  app.decorate("authenticate", async (request: FastifyRequest, reply: FastifyReply) => {
    const user = await resolveAuthenticatedUser(request);
    if (!user) {
      return reply.code(401).send({ error: "Missing or invalid token." });
    }
  });

  app.get("/health", async () => ({ status: "ok", service: "pil-api" }));

  app.get("/ready", async (_request, reply) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: "ok" };
    } catch (error) {
      app.log.error(error, "Databasen svarer ikke.");
      return reply.code(503).send({ status: "unavailable" });
    }
  });

  registerMeRoutes(app, { prisma, audioStorage });
  registerPersonalSettingsRoutes(app, { prisma });
  registerAuthRoutes(app, { prisma, mailer });
  registerChildPictureLoginRoutes(app, { prisma });
  registerAdminMailRoutes(app, { prisma, mailer });
  registerAdminAuditRoutes(app, { prisma });
  registerAdminOperationsRoutes(app, { prisma });
  registerAdminUserRoutes(app, { prisma });
  registerAdminOrganizationRoutes(app, { prisma });
  registerAdminPlatformProfileRoutes(app, { prisma });
  registerAdminOperationsSettingsRoutes(app, { prisma });
  registerAdminRelationshipRoutes(app, { prisma });
  registerOrganizationAdminRoutes(app, { prisma });
  registerOrganizationInvitationRoutes(app, { prisma });
  registerMessageRoutes(app, { prisma });
  registerNotificationRoutes(app, { prisma });
  registerReportRoutes(app, { prisma });
  registerLevelRoutes(app, { prisma });
  registerRelationshipRoutes(app, { prisma });
  registerPieceRoutes(app, { prisma, sourceStorage });
  registerAssignmentRoutes(app, { prisma, scoreLayerRetentionDays });
  registerSessionRoutes(app, { prisma });
  registerNoteRoutes(app, { prisma });
  registerTeacherNoteRoutes(app, { prisma });
  registerTeacherLessonJournalRoutes(app, { prisma });
  registerScheduledLessonRoutes(app, { prisma });
  registerAudioRoutes(app, { prisma, audioStorage, audioRetentionDays });
  registerAccessGrantRoutes(app, { prisma });
  registerScoreLayerRoutes(app, { prisma });

  registerMuseBridgeRoutes(app, {
    prisma,
    apiKey: museBridgeApiKey,
    audioStorage,
    leaseSeconds: Number(process.env.ANALYSIS_LEASE_SECONDS ?? 900),
    maxAttempts: Number(process.env.ANALYSIS_MAX_ATTEMPTS ?? 3),
  });

  registerProgressionRoutes(app, {
    authenticate: async (request, studentId) => {
      const user = await resolveAuthenticatedUser(request);
      if (!user) {
        return null;
      }
      const userId = user.sub;
      if (userId === studentId) {
        return { userId, role: "STUDENT" };
      }
      const relationship = await prisma.teachingRelationship.findFirst({
        where: { teacherId: userId, studentId, status: "ACTIVE" },
      });
      if (relationship) {
        return { userId, role: "TEACHER" };
      }
      return { userId, role: "OTHER" };
    },
    repository: createPrismaProgressionRepository(prisma),
  });

  return app;
}

export type { FastifyInstance };
