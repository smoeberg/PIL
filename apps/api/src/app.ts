import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import fastifyCookie from "@fastify/cookie";
import fastifyJwt from "@fastify/jwt";
import rateLimit from "@fastify/rate-limit";
import helmet from "@fastify/helmet";
import { frameworkDescription, Prisma, PrismaClient } from "@pil/database";
import { registerProgressionRoutes } from "./progression-routes.js";
import { createPrismaProgressionRepository } from "./prisma-progression-repository.js";
import { registerMuseBridgeRoutes } from "./muse-bridge.js";
import { createLocalSourceStorage, type SourceStorage } from "./source-storage.js";
import { importMxl } from "./mxl-import.js";
import { parseMusicXml } from "./musicxml.js";
import { AnchorValidationError, parseMusicalAnchor, parseOptionalMusicalAnchor } from "./musical-anchor.js";
import { createHash, randomBytes } from "node:crypto";
import type { NormalizedMeasure } from "./musicxml.js";

export type BuildServerOptions = {
  prisma?: PrismaClient;
  jwtSecret?: string;
  museBridgeApiKey?: string;
  audioStorage?: SourceStorage;
  sourceStorage?: SourceStorage;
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

type CreateAssignmentBody = {
  relationshipId: string;
  pieceVersionId: string;
  levelGoalId?: string;
  title: string;
  instructions?: string;
  dueAt?: string;
  passages?: {
    anchor: unknown;
    hand?: string;
    tempoBpm?: number;
    instruction?: string;
  }[];
  steps?: {
    title: string;
    instruction?: string;
    anchor?: unknown;
  }[];
};

type CreateSessionBody = {
  assignmentId: string;
};

type UpdateSessionBody = {
  endedAt?: string;
  reflection?: string;
};

type UpdateProgressBody = {
  stepId: string;
  completed?: boolean;
};

type DevLoginBody = {
  email: string;
};

type CreateNoteBody = {
  assignmentId?: string;
  anchor?: unknown;
  content: string;
};

type CreateAudioAssetBody = {
  kind: "REFERENCE" | "STUDENT_RECORDING";
  assignmentId?: string;
  pieceVersionId?: string;
  anchor?: unknown;
  format: string;
  durationSec?: number;
  checksum?: string;
  provenance?: string;
  rightsStatus?: "UNKNOWN" | "OWN_WORK" | "LICENSED" | "THIRD_PARTY";
  sharingScope?: "PRIVATE" | "TEACHER" | "ASSIGNMENT";
};

type CreateAnalysisJobBody = {
  engineName?: string;
  engineVersion?: string;
};

type CreateFeedbackBody = {
  content: string;
  status?: "DRAFT" | "SHARED";
  interpretationId?: string;
};

type InterpretationDecisionBody = {
  status: "ACCEPTED" | "ADJUSTED" | "REJECTED";
};

const uuid = { type: "string", format: "uuid" } as const;

const idParams = {
  type: "object",
  required: ["id"],
  additionalProperties: false,
  properties: { id: uuid },
} as const;

const idAndInterpretationParams = {
  type: "object",
  required: ["id", "interpretationId"],
  additionalProperties: false,
  properties: { id: uuid, interpretationId: uuid },
} as const;

const createRelationshipSchema = {
  body: {
    type: "object",
    required: ["studentEmail"],
    additionalProperties: false,
    properties: {
      studentEmail: { type: "string", format: "email", maxLength: 200 },
      studentName: { type: "string", minLength: 1, maxLength: 200 },
    },
  },
} as const;

const progressionProfileSchema = {
  body: {
    type: "object",
    required: ["targetLevelNumber"],
    additionalProperties: false,
    properties: {
      targetLevelNumber: { type: "integer", minimum: 1, maximum: 8 },
    },
  },
} as const;

const studentIdParams = {
  type: "object",
  required: ["studentId"],
  additionalProperties: false,
  properties: { studentId: { type: "string", format: "uuid" } },
} as const;

const createPieceSchema = {
  body: {
    type: "object",
    required: ["title"],
    additionalProperties: false,
    properties: {
      title: { type: "string", minLength: 1, maxLength: 200 },
      composer: { type: "string", minLength: 1, maxLength: 200 },
      sourceKind: { type: "string", enum: ["MANUAL", "MUSICXML", "PDF", "OTHER"] },
    },
  },
} as const;

const createAssignmentSchema = {
  body: {
    type: "object",
    required: ["relationshipId", "pieceVersionId", "title"],
    additionalProperties: false,
    properties: {
      relationshipId: uuid,
      pieceVersionId: uuid,
      levelGoalId: uuid,
      title: { type: "string", minLength: 1, maxLength: 200 },
      instructions: { type: "string", maxLength: 2000 },
      dueAt: { type: "string", format: "date-time" },
      passages: {
        type: "array",
        maxItems: 50,
        items: {
          type: "object",
          required: ["anchor"],
          additionalProperties: false,
          properties: {
            anchor: { type: "object" },
            hand: { type: "string", maxLength: 20 },
            tempoBpm: { type: "integer", minimum: 20, maximum: 300 },
            instruction: { type: "string", maxLength: 1000 },
          },
        },
      },
      steps: {
        type: "array",
        maxItems: 100,
        items: {
          type: "object",
          required: ["title"],
          additionalProperties: false,
          properties: {
            title: { type: "string", minLength: 1, maxLength: 200 },
            instruction: { type: "string", maxLength: 2000 },
            anchor: { type: "object" },
          },
        },
      },
    },
  },
} as const;

const createSessionSchema = {
  body: {
    type: "object",
    required: ["assignmentId"],
    additionalProperties: false,
    properties: { assignmentId: uuid },
  },
} as const;

const updateSessionSchema = {
  body: {
    type: "object",
    minProperties: 1,
    additionalProperties: false,
    properties: {
      endedAt: { type: "string", format: "date-time" },
      reflection: { type: "string", maxLength: 4000 },
    },
  },
} as const;

const updateProgressSchema = {
  body: {
    type: "object",
    required: ["stepId"],
    additionalProperties: false,
    properties: {
      stepId: uuid,
      completed: { type: "boolean", default: true },
    },
  },
} as const;

const devLoginSchema = {
  body: {
    type: "object",
    required: ["email"],
    additionalProperties: false,
    properties: { email: { type: "string", format: "email", maxLength: 200 } },
  },
} as const;

const magicLinkRequestSchema = {
  body: {
    type: "object",
    required: ["email"],
    additionalProperties: false,
    properties: { email: { type: "string", format: "email", maxLength: 200 } },
  },
} as const;

const magicLinkVerifySchema = {
  body: {
    type: "object",
    required: ["token"],
    additionalProperties: false,
    properties: { token: { type: "string", maxLength: 200 } },
  },
} as const;

const SESSION_COOKIE = "pil.token";
const SESSION_COOKIE_MAX_AGE_SECONDS = 12 * 60 * 60;
const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;

const createNoteSchema = {
  body: {
    type: "object",
    required: ["content"],
    additionalProperties: false,
    properties: {
      assignmentId: uuid,
      anchor: { type: "object" },
      content: { type: "string", minLength: 1, maxLength: 4000 },
    },
  },
} as const;

const createAudioAssetSchema = {
  body: {
    type: "object",
    required: ["kind", "format"],
    additionalProperties: false,
    properties: {
      kind: { enum: ["REFERENCE", "STUDENT_RECORDING"] },
      assignmentId: uuid,
      pieceVersionId: uuid,
      anchor: { type: "object" },
      format: { type: "string", minLength: 1, maxLength: 20 },
      durationSec: { type: "integer", minimum: 1, maximum: 7200 },
      checksum: { type: "string", maxLength: 128 },
      provenance: { type: "string", maxLength: 200 },
      rightsStatus: { enum: ["UNKNOWN", "OWN_WORK", "LICENSED", "THIRD_PARTY"] },
      sharingScope: { enum: ["PRIVATE", "TEACHER", "ASSIGNMENT"] },
    },
  },
} as const;

const createAnalysisJobSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    properties: {
      engineName: { type: "string", maxLength: 100 },
      engineVersion: { type: "string", maxLength: 50 },
    },
  },
} as const;

const createFeedbackSchema = {
  body: {
    type: "object",
    required: ["content"],
    additionalProperties: false,
    properties: {
      content: { type: "string", minLength: 1, maxLength: 4000 },
      status: { enum: ["DRAFT", "SHARED"] },
      interpretationId: uuid,
    },
  },
} as const;

const updateAssignmentSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    minProperties: 1,
    properties: {
      title: { type: "string", minLength: 1, maxLength: 200 },
      instructions: { type: ["string", "null"], maxLength: 2000 },
      dueAt: { type: ["string", "null"], format: "date-time" },
      levelGoalId: { type: ["string", "null"], format: "uuid" },
    },
  },
} as const;

const updateNoteSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    minProperties: 1,
    properties: {
      content: { type: "string", minLength: 1, maxLength: 4000 },
      anchor: { type: ["object", "null"] },
    },
  },
} as const;

const updateFeedbackSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    minProperties: 1,
    properties: {
      content: { type: "string", minLength: 1, maxLength: 4000 },
      status: { enum: ["DRAFT", "SHARED"] },
    },
  },
} as const;

const interpretationDecisionSchema = {
  body: {
    type: "object",
    required: ["status"],
    additionalProperties: false,
    properties: {
      status: { enum: ["ACCEPTED", "ADJUSTED", "REJECTED"] },
    },
  },
} as const;

function canAccessAnalysisJob(
  asset: {
    uploaderId: string;
    sharingScope: string;
    assignment?: { relationship?: { status: string; teacherId: string; studentId: string } | null } | null;
  } | null | undefined,
  sub: string,
): boolean {
  if (!asset) return false;
  if (asset.uploaderId === sub) return true;
  const link = asset.assignment?.relationship;
  return (
    link?.status === "ACTIVE" &&
    ((asset.sharingScope === "ASSIGNMENT" && (link.teacherId === sub || link.studentId === sub)) ||
      (asset.sharingScope === "TEACHER" && link.teacherId === sub))
  );
}

export async function buildServer(options: BuildServerOptions = {}) {
  const prisma = options.prisma ?? new PrismaClient();
  const jwtSecret = options.jwtSecret ?? process.env.JWT_SECRET;
  if (!jwtSecret) {
    throw new Error("JWT_SECRET er påkrævet. Sæt den i .env eller giv den som option.");
  }
  const devLoginEnabled = process.env.DEV_LOGIN_ENABLED === "true" && process.env.NODE_ENV !== "production";
  const museBridgeApiKey = options.museBridgeApiKey ?? process.env.MUSE_BRIDGE_API_KEY;
  const audioStorage = options.audioStorage ?? createLocalSourceStorage(process.env.AUDIO_STORAGE_DIR ?? ".pil-audio");
  const sourceStorage = options.sourceStorage ?? createLocalSourceStorage(process.env.SOURCE_STORAGE_DIR ?? ".pil-sources");
  const audioRetentionDays = Math.max(1, Number(process.env.AUDIO_RETENTION_DAYS ?? 90));

  const app = Fastify({ logger: true });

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
  });
  await app.register(fastifyCookie);
  await app.register(fastifyJwt, { secret: jwtSecret });

  app.addHook("onClose", async () => {
    await prisma.$disconnect();
  });

  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer", bodyLimit: 25 * 1024 * 1024 }, (_request, body, done) => {
    done(null, body);
  });

  const issueSessionCookie = (reply: FastifyReply, token: string) => {
    reply.setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
    });
  };

  app.decorate("authenticate", async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await request.jwtVerify();
    } catch {
      const cookieToken = request.cookies[SESSION_COOKIE];
      if (!cookieToken) {
        return reply.code(401).send({ error: "Missing or invalid token." });
      }
      try {
        request.user = app.jwt.verify<{ sub: string; displayName?: string | null }>(cookieToken);
      } catch {
        return reply.code(401).send({ error: "Missing or invalid token." });
      }
    }
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { status: true },
    });
    if (!user || user.status !== "ACTIVE") {
      return reply.code(401).send({ error: "Missing or invalid token." });
    }
  });

  app.delete(
    "/me",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const userId = request.user.sub;
      const user = await prisma.user.findUnique({ where: { id: userId } });
      if (!user || user.status !== "ACTIVE") {
        return reply.code(404).send({ error: "User not found." });
      }

      const ownAssets = await prisma.audioAsset.findMany({
        where: { uploaderId: userId },
        select: { id: true, storageKey: true },
      });

      await prisma.$transaction(async (tx) => {
        const now = new Date();
        await tx.teachingRelationship.updateMany({
          where: { status: "ACTIVE", OR: [{ teacherId: userId }, { studentId: userId }] },
          data: { status: "ENDED", endsAt: now },
        });
        await tx.audioAsset.deleteMany({ where: { uploaderId: userId } });
        await tx.empiricalEvent.deleteMany({ where: { studentRef: userId } });
        await tx.studentNote.deleteMany({ where: { studentId: userId } });
        await tx.user.update({
          where: { id: userId },
          data: { status: "DELETED", displayName: null, email: null },
        });
        await tx.auditEvent.create({
          data: { actorId: userId, action: "user.deleted", resource: "User", resourceId: userId },
        });
      });

      for (const asset of ownAssets) {
        if (asset.storageKey) {
          await audioStorage.remove(asset.storageKey);
        }
      }

      reply.clearCookie(SESSION_COOKIE, { path: "/" });
      return reply.code(200).send({ status: "DELETED" });
    },
  );

  app.get("/health", async () => ({ status: "ok", service: "pil-api" }));

  app.post(
    "/auth/dev-login",
    {
      schema: devLoginSchema,
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
    if (!devLoginEnabled) {
      return reply.code(404).send({ error: "Dev login is disabled." });
    }
    const body = request.body as DevLoginBody;
    const user = await prisma.user.findFirst({
      where: { email: body.email, status: "ACTIVE" },
      select: { id: true, displayName: true, email: true },
    });
    if (!user) {
      return reply.code(404).send({ error: "No user with that email." });
    }
    const token = app.jwt.sign({ sub: user.id, displayName: user.displayName }, { expiresIn: "12h" });
    issueSessionCookie(reply, token);
    return { token, user };
  });

  // Magic link: engangs-token pr. e-mail, gemt som SHA-256-hash. Svaret
  // afslører aldrig, om e-mailen findes (mod enumeration).
  app.post(
    "/auth/magic-link",
    {
      schema: magicLinkRequestSchema,
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      const body = request.body as { email: string };
      const email = body.email.trim().toLowerCase();
      const user = await prisma.user.findFirst({
        where: { email, status: "ACTIVE" },
        select: { id: true },
      });
      if (user) {
        const rawToken = randomBytes(32).toString("base64url");
        const tokenHash = createHash("sha256").update(rawToken).digest("hex");
        await prisma.loginToken.deleteMany({ where: { userId: user.id, usedAt: null } });
        await prisma.loginToken.create({
          data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + MAGIC_LINK_TTL_MS) },
        });
        const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
        const link = `${webOrigin}/login/magisk?token=${rawToken}`;
        app.log.info(`magic link til log ind: ${link}`);
        if (process.env.NODE_ENV !== "production") {
          return reply.code(202).send({ status: "accepted", devLink: link });
        }
      }
      return reply.code(202).send({ status: "accepted" });
    },
  );

  app.post(
    "/auth/magic-link/verify",
    { schema: magicLinkVerifySchema },
    async (request, reply) => {
      const body = request.body as { token: string };
      const tokenHash = createHash("sha256").update(body.token).digest("hex");
      const loginToken = await prisma.loginToken.findUnique({ where: { tokenHash } });
      if (!loginToken || loginToken.usedAt || loginToken.expiresAt < new Date()) {
        return reply.code(401).send({ error: "Login-linket er ugyldigt eller udl\u00f8bet." });
      }
      const user = await prisma.user.findUnique({
        where: { id: loginToken.userId },
        select: { id: true, displayName: true, email: true, status: true },
      });
      if (!user || user.status !== "ACTIVE") {
        return reply.code(401).send({ error: "Login-linket er ugyldigt eller udl\u00f8bet." });
      }
      await prisma.loginToken.update({ where: { id: loginToken.id }, data: { usedAt: new Date() } });
      const token = app.jwt.sign({ sub: user.id, displayName: user.displayName }, { expiresIn: "12h" });
      issueSessionCookie(reply, token);
      return reply.code(200).send({ user: { id: user.id, displayName: user.displayName, email: user.email } });
    },
  );

  app.post("/auth/logout", async (_request, reply) => {
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return reply.code(204).send();
  });

  // Pils internal learning framework; not an official EPTA syllabus or certification.
  app.get("/levels", async () => {
    const levels = await prisma.pianoLevel.findMany({
      orderBy: { number: "asc" },
      include: { areas: { orderBy: { position: "asc" } } },
    });
    return {
      framework: "pil-eight-levels",
      description: frameworkDescription,
      levels: levels.map((level) => ({
        number: level.number,
        title: level.title,
        summary: level.description,
        focusAreas: level.areas.map((area) => area.title),
      })),
    };
  });

  app.get<{ Params: { level: string } }>("/levels/:level", async (request, reply) => {
    const number = Number(request.params.level);
    if (!Number.isInteger(number) || number < 1 || number > 8) {
      return reply.code(400).send({ error: "Level must be an integer from 1 to 8." });
    }
    const level = await prisma.pianoLevel.findUnique({
      where: { number },
      include: { areas: { orderBy: { position: "asc" } } },
    });
    if (!level) {
      return reply.code(404).send({ error: "Level not found." });
    }
    return {
      number: level.number,
      title: level.title,
      summary: level.description,
      focusAreas: level.areas.map((area) => area.title),
    };
  });

  app.get(
    "/me",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const user = await prisma.user.findUnique({
        where: { id: request.user.sub },
        select: { id: true, displayName: true, email: true },
      });
      if (!user) {
        return reply.code(404).send({ error: "User not found." });
      }
      const relationships = await prisma.teachingRelationship.findMany({
        where: {
          status: "ACTIVE",
          OR: [{ teacherId: user.id }, { studentId: user.id }],
        },
        include: {
          teacher: { select: { id: true, displayName: true } },
          student: { select: { id: true, displayName: true } },
        },
      });
      return {
        user,
        teacherOf: relationships
          .filter((link) => link.teacherId === user.id)
          .map((link) => ({ relationshipId: link.id, student: link.student })),
        studentOf: relationships
          .filter((link) => link.studentId === user.id)
          .map((link) => ({ relationshipId: link.id, teacher: link.teacher })),
      };
    },
  );

  app.post(
    "/relationships",
    { preHandler: [app.authenticate], schema: createRelationshipSchema },
    async (request, reply) => {
      const body = request.body as { studentEmail: string; studentName?: string };
      const email = body.studentEmail.trim().toLowerCase();

      const me = await prisma.user.findUnique({
        where: { id: request.user.sub },
        select: { email: true },
      });
      if (me?.email === email) {
        return reply.code(400).send({ error: "You cannot invite yourself." });
      }

      let student = await prisma.user.findFirst({
        where: { email },
        select: { id: true, displayName: true, email: true },
      });
      if (!student) {
        student = await prisma.user.create({
          data: { displayName: body.studentName ?? null, email },
          select: { id: true, displayName: true, email: true },
        });
      }

      const existing = await prisma.teachingRelationship.findFirst({
        where: {
          teacherId: request.user.sub,
          studentId: student.id,
          status: { in: ["PENDING", "ACTIVE"] },
        },
      });
      if (existing) {
        return reply
          .code(409)
          .send({ error: existing.status === "ACTIVE" ? "An active relationship already exists." : "An invitation is already pending." });
      }

      const studentActive = await prisma.teachingRelationship.findFirst({
        where: { studentId: student.id, status: "ACTIVE" },
      });
      if (studentActive) {
        return reply.code(409).send({ error: "The student already has an active teacher." });
      }

      const relationship = await prisma.teachingRelationship.create({
        data: { teacherId: request.user.sub, studentId: student.id, status: "PENDING" },
        include: {
          teacher: { select: { id: true, displayName: true, email: true } },
          student: { select: { id: true, displayName: true, email: true } },
        },
      });
      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "relationship.invited",
          resource: "TeachingRelationship",
          resourceId: relationship.id,
        },
      });
      return reply.code(201).send(relationship);
    },
  );

  app.get(
    "/relationships",
    { preHandler: [app.authenticate] },
    async (request) => {
      return prisma.teachingRelationship.findMany({
        where: {
          OR: [{ teacherId: request.user.sub }, { studentId: request.user.sub }],
        },
        include: {
          teacher: { select: { id: true, displayName: true, email: true } },
          student: { select: { id: true, displayName: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
      });
    },
  );

  const ensureProgressionProfile = async (relationshipId: string) => {
    const [current, target] = await Promise.all([
      prisma.pianoLevel.findUnique({ where: { number: 1 } }),
      prisma.pianoLevel.findUnique({ where: { number: 2 } }),
    ]);
    if (!current || !target) return null;
    return prisma.studentLevelProfile.upsert({
      where: { relationshipId },
      update: {},
      create: { relationshipId, currentLevelId: current.id, targetLevelId: target.id },
      include: {
        currentLevel: { select: { number: true, title: true } },
        targetLevel: { select: { number: true, title: true } },
      },
    });
  };

  app.post<{ Params: { id: string } }>(
    "/relationships/:id/accept",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const link = await prisma.teachingRelationship.findUnique({
        where: { id: request.params.id },
        include: {
          teacher: { select: { id: true, displayName: true, email: true } },
          student: { select: { id: true, displayName: true, email: true } },
        },
      });
      if (!link) {
        return reply.code(404).send({ error: "Teaching relationship not found." });
      }
      if (link.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the invited student can accept." });
      }
      if (link.status !== "PENDING") {
        return reply.code(409).send({ error: "This invitation is no longer pending." });
      }
      const active = await prisma.teachingRelationship.findFirst({
        where: { studentId: link.studentId, status: "ACTIVE" },
      });
      if (active) {
        return reply.code(409).send({ error: "The student already has an active teacher." });
      }
      let updated;
      try {
        updated = await prisma.teachingRelationship.update({
          where: { id: link.id },
          data: { status: "ACTIVE", startsAt: new Date() },
          include: {
            teacher: { select: { id: true, displayName: true, email: true } },
            student: { select: { id: true, displayName: true, email: true } },
          },
        });
      } catch (error) {
        if ((error as { code?: string }).code === "P2002") {
          return reply.code(409).send({ error: "The student already has an active teacher." });
        }
        throw error;
      }
      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "relationship.accepted",
          resource: "TeachingRelationship",
          resourceId: link.id,
        },
      });
      const profile = await ensureProgressionProfile(link.id);
      return { ...updated, progressionProfile: profile };
    },
  );

  app.put<{ Params: { studentId: string } }>(
    "/teacher/students/:studentId/progression-profile",
    { preHandler: [app.authenticate], schema: { params: studentIdParams, body: progressionProfileSchema.body } },
    async (request, reply) => {
      const body = request.body as { targetLevelNumber: number };

      const relationship = await prisma.teachingRelationship.findFirst({
        where: { teacherId: request.user.sub, studentId: request.params.studentId, status: "ACTIVE" },
      });
      if (!relationship) {
        return reply.code(404).send({ error: "Active teaching relationship not found." });
      }

      const current = await prisma.studentLevelProfile.findUnique({
        where: { relationshipId: relationship.id },
        include: { currentLevel: true },
      });
      const currentNumber = current?.currentLevel?.number ?? 1;
      if (body.targetLevelNumber <= currentNumber) {
        return reply.code(409).send({ error: "Target level must be above the student's current level." });
      }

      const [currentLevel, targetLevel] = await Promise.all([
        prisma.pianoLevel.findUnique({ where: { number: currentNumber } }),
        prisma.pianoLevel.findUnique({ where: { number: body.targetLevelNumber } }),
      ]);
      if (!currentLevel || !targetLevel) {
        return reply.code(500).send({ error: "Level catalog is missing required levels." });
      }

      const profile = await prisma.studentLevelProfile.upsert({
        where: { relationshipId: relationship.id },
        update: { targetLevelId: targetLevel.id },
        create: { relationshipId: relationship.id, currentLevelId: currentLevel.id, targetLevelId: targetLevel.id },
        include: {
          currentLevel: { select: { number: true, title: true } },
          targetLevel: { select: { number: true, title: true } },
        },
      });
      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "progression_profile.target_set",
          resource: "StudentLevelProfile",
          resourceId: profile.id,
        },
      });
      return profile;
    },
  );

  app.post<{ Params: { id: string } }>(
    "/relationships/:id/end",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const link = await prisma.teachingRelationship.findUnique({
        where: { id: request.params.id },
        include: {
          teacher: { select: { id: true, displayName: true, email: true } },
          student: { select: { id: true, displayName: true, email: true } },
        },
      });
      if (!link) {
        return reply.code(404).send({ error: "Teaching relationship not found." });
      }
      if (link.teacherId !== request.user.sub && link.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "You are not part of this relationship." });
      }
      let status: "ENDED" | "REVOKED";
      let action: string;
      if (link.status === "PENDING") {
        if (link.teacherId !== request.user.sub) {
          return reply.code(403).send({ error: "Only the teacher can revoke a pending invitation." });
        }
        status = "REVOKED";
        action = "relationship.revoked";
      } else if (link.status === "ACTIVE") {
        status = "ENDED";
        action = "relationship.ended";
      } else {
        return reply.code(409).send({ error: "This relationship is already finished." });
      }
      const updated = await prisma.teachingRelationship.update({
        where: { id: link.id },
        data: { status, endsAt: new Date() },
        include: {
          teacher: { select: { id: true, displayName: true, email: true } },
          student: { select: { id: true, displayName: true, email: true } },
        },
      });
      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action,
          resource: "TeachingRelationship",
          resourceId: link.id,
        },
      });
      return updated;
    },
  );

  app.get(
    "/pieces",
    { preHandler: [app.authenticate] },
    async (request) => {
      const userId = request.user.sub;
      return prisma.piece.findMany({
        where: {
          OR: [
            { createdById: userId },
            {
              versions: {
                some: {
                  assignments: {
                    some: {
                      relationship: {
                        OR: [{ teacherId: userId }, { studentId: userId }],
                      },
                    },
                  },
                },
              },
            },
          ],
        },
        include: { versions: { orderBy: { version: "asc" } } },
        orderBy: { createdAt: "asc" },
      });
    },
  );

  app.post(
    "/pieces",
    { preHandler: [app.authenticate], schema: createPieceSchema },
    async (request, reply) => {
      const body = request.body as { title: string; composer?: string; sourceKind?: string };

      const activeTeacherLink = await prisma.teachingRelationship.findFirst({
        where: { teacherId: request.user.sub, status: "ACTIVE" },
      });
      if (!activeTeacherLink) {
        return reply.code(403).send({ error: "Only active teachers can create pieces." });
      }

      const piece = await prisma.$transaction(async (tx) => {
        const created = await tx.piece.create({
          data: {
            title: body.title,
            composer: body.composer,
            createdById: request.user.sub,
          },
        });
        return tx.pieceVersion.create({
          data: {
            pieceId: created.id,
            version: 1,
            sourceKind: body.sourceKind ?? "MANUAL",
          },
          include: { piece: { include: { versions: { orderBy: { version: "asc" } } } } },
        });
      });

      reply.code(201);
      return piece.piece;
    },
  );

  const loadPieceVersionForUser = async (userId: string, pieceVersionId: string) => {
    const version = await prisma.pieceVersion.findUnique({
      where: { id: pieceVersionId },
      include: { piece: { select: { createdById: true } } },
    });
    if (!version) return null;
    if (version.piece.createdById === userId) return version;
    const participant = await prisma.assignment.findFirst({
      where: {
        pieceVersionId,
        relationship: { OR: [{ teacherId: userId }, { studentId: userId }] },
      },
      select: { id: true },
    });
    return participant ? version : null;
  };

  app.post(
    "/piece-versions/:id/score",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const userId = request.user.sub;
      const version = await prisma.pieceVersion.findUnique({
        where: { id: (request.params as { id: string }).id },
        include: { piece: { select: { createdById: true } } },
      });
      if (!version) {
        return reply.code(404).send({ error: "Piece version not found." });
      }
      if (version.piece.createdById !== userId) {
        return reply.code(403).send({ error: "Only the piece's creator can upload a score." });
      }

      const bytes = request.body as Buffer;
      const isZip = bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b;
      let structure;
      let stored;
      let sourceKind: "MXL" | "MUSICXML";
      let sourceRef: string | null = null;
      try {
        if (isZip) {
          const imported = await importMxl(bytes, "score.mxl", sourceStorage);
          structure = imported.structure;
          stored = { key: imported.storageKey, checksum: imported.checksum };
          sourceKind = "MXL";
          sourceRef = imported.rootfilePath;
        } else {
          const xml = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
          structure = parseMusicXml(xml);
          stored = await sourceStorage.put(bytes);
          sourceKind = "MUSICXML";
        }
      } catch (error) {
        return reply.code(400).send({
          error: error instanceof Error ? error.message : "Kunne ikke læse noderne.",
        });
      }

      await prisma.$transaction(async (tx) => {
        await tx.sourceAsset.create({
          data: {
            pieceVersionId: version.id,
            kind: sourceKind,
            storageKey: stored.key,
            checksum: stored.checksum,
          },
        });
        const existing = await tx.musicStructure.findUnique({ where: { pieceVersionId: version.id } });
        await tx.musicStructure.upsert({
          where: { pieceVersionId: version.id },
          update: { version: (existing?.version ?? 1) + 1, measures: structure.measures as Prisma.InputJsonValue },
          create: { pieceVersionId: version.id, measures: structure.measures as Prisma.InputJsonValue },
        });
        await tx.pieceVersion.update({
          where: { id: version.id },
          data: { sourceKind, sourceRef, checksum: stored.checksum },
        });
      });

      reply.code(201);
      return { sourceKind, parts: structure.parts.length, measures: structure.measures.length };
    },
  );

  app.get(
    "/piece-versions/:id/score",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const version = await loadPieceVersionForUser(request.user.sub, (request.params as { id: string }).id);
      if (!version) {
        return reply.code(404).send({ error: "Piece version not found." });
      }
      const asset = await prisma.sourceAsset.findFirst({
        where: { pieceVersionId: version.id, storageKey: { not: null } },
        orderBy: { createdAt: "desc" },
      });
      if (!asset?.storageKey) {
        return reply.code(404).send({ error: "Der er ikke uploadet noder til denne nodeversion." });
      }
      const bytes = await sourceStorage.get(asset.storageKey);
      reply.header("content-type", asset.kind === "MXL" ? "application/zip" : "application/vnd.recordare.musicxml+xml");
      return bytes;
    },
  );

  app.get(
    "/piece-versions/:id/structure",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const version = await loadPieceVersionForUser(request.user.sub, (request.params as { id: string }).id);
      if (!version) {
        return reply.code(404).send({ error: "Piece version not found." });
      }
      const structure = await prisma.musicStructure.findUnique({ where: { pieceVersionId: version.id } });
      if (!structure) {
        return reply.code(404).send({ error: "Der er ingen importeret nodestruktur for denne nodeversion." });
      }
      return { pieceVersionId: version.id, version: structure.version, measures: structure.measures };
    },
  );

  app.post(
    "/assignments",
    { preHandler: [app.authenticate], schema: createAssignmentSchema },
    async (request, reply) => {
      const body = request.body as CreateAssignmentBody;

      const relationship = await prisma.teachingRelationship.findUnique({
        where: { id: body.relationshipId },
      });
      if (!relationship) {
        return reply.code(404).send({ error: "Teaching relationship not found." });
      }
      if (relationship.teacherId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the assigned teacher can create assignments." });
      }
      if (relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }

      const pieceVersion = await prisma.pieceVersion.findUnique({
        where: { id: body.pieceVersionId },
      });
      if (!pieceVersion) {
        return reply.code(404).send({ error: "Piece version not found." });
      }

      const musicStructure = await prisma.musicStructure.findUnique({
        where: { pieceVersionId: body.pieceVersionId },
      });
      try {
        const anchorStructure = musicStructure
          ? { measures: musicStructure.measures as unknown as NormalizedMeasure[] }
          : null;
        for (const passage of body.passages ?? []) {
          parseMusicalAnchor(passage.anchor, anchorStructure!, body.pieceVersionId);
        }
        for (const step of body.steps ?? []) {
          parseOptionalMusicalAnchor(step.anchor, anchorStructure, body.pieceVersionId);
        }
      } catch (error) {
        if (error instanceof AnchorValidationError) {
          return reply.code(400).send({ error: error.message });
        }
        throw error;
      }

      if (body.levelGoalId) {
        const goal = await prisma.levelGoal.findUnique({
          where: { id: body.levelGoalId },
          include: { area: { select: { levelId: true } } },
        });
        if (!goal) {
          return reply.code(404).send({ error: "Level goal not found." });
        }
        const profile = await prisma.studentLevelProfile.findUnique({
          where: { relationshipId: body.relationshipId },
        });
        if (!profile) {
          return reply.code(409).send({ error: "The student has no progression profile yet." });
        }
        if (goal.area.levelId !== profile.currentLevelId && goal.area.levelId !== profile.targetLevelId) {
          return reply.code(409).send({ error: "Level goal is not within the student's current or target level." });
        }
      }

      const assignment = await prisma.assignment.create({
        data: {
          relationshipId: body.relationshipId,
          pieceVersionId: body.pieceVersionId,
          levelGoalId: body.levelGoalId,
          createdById: request.user.sub,
          title: body.title,
          instructions: body.instructions,
          dueAt: body.dueAt ? new Date(body.dueAt) : undefined,
          passages: {
            create: (body.passages ?? []).map((passage) => ({
              anchor: passage.anchor as Prisma.InputJsonValue,
              hand: passage.hand,
              tempoBpm: passage.tempoBpm,
              instruction: passage.instruction,
            })),
          },
          steps: {
            create: (body.steps ?? []).map((step, index) => ({
              position: index + 1,
              title: step.title,
              instruction: step.instruction,
              anchor: step.anchor === undefined ? undefined : (step.anchor as Prisma.InputJsonValue),
            })),
          },
        },
        include: {
          passages: true,
          steps: { orderBy: { position: "asc" } },
          levelGoal: { include: { area: { select: { id: true, code: true, title: true } } } },
        },
      });

      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "assignment.created",
          resource: "Assignment",
          resourceId: assignment.id,
        },
      });

      return reply.code(201).send(assignment);
    },
  );

  app.get(
    "/assignments",
    { preHandler: [app.authenticate] },
    async (request) => {
      return prisma.assignment.findMany({
        where: {
          OR: [
            { relationship: { teacherId: request.user.sub, status: "ACTIVE" } },
            { relationship: { studentId: request.user.sub, status: "ACTIVE" } },
          ],
        },
        include: {
          pieceVersion: { include: { piece: true } },
          levelGoal: { include: { area: { select: { id: true, code: true, title: true } } } },
          passages: true,
          steps: { orderBy: { position: "asc" } },
        },
        orderBy: { createdAt: "desc" },
      });
    },
  );

  app.get<{ Params: { id: string } }>(
    "/assignments/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const assignment = await prisma.assignment.findUnique({
        where: { id: request.params.id },
        include: {
          relationship: true,
          pieceVersion: { include: { piece: true } },
          levelGoal: { include: { area: { select: { id: true, code: true, title: true } } } },
          passages: true,
          steps: { orderBy: { position: "asc" } },
        },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (
        assignment.relationship.teacherId !== request.user.sub &&
        assignment.relationship.studentId !== request.user.sub
      ) {
        return reply.code(403).send({ error: "You are not part of this assignment." });
      }
      if (assignment.relationship.status !== "ACTIVE") {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      return assignment;
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/assignments/:id",
    { preHandler: [app.authenticate], schema: { ...updateAssignmentSchema, params: idParams } },
    async (request, reply) => {
      const body = request.body as { title?: string; instructions?: string | null; dueAt?: string | null; levelGoalId?: string | null };
      const assignment = await prisma.assignment.findUnique({
        where: { id: request.params.id },
        include: { relationship: true },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (assignment.createdById !== request.user.sub) {
        return reply.code(403).send({ error: "Only the teacher who created the assignment can edit it." });
      }
      if (assignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      if (body.levelGoalId) {
        const goal = await prisma.levelGoal.findUnique({
          where: { id: body.levelGoalId },
          include: { area: { select: { levelId: true } } },
        });
        if (!goal) {
          return reply.code(404).send({ error: "Level goal not found." });
        }
        const profile = await prisma.studentLevelProfile.findUnique({
          where: { relationshipId: assignment.relationshipId },
        });
        if (!profile) {
          return reply.code(409).send({ error: "The student has no progression profile yet." });
        }
        if (goal.area.levelId !== profile.currentLevelId && goal.area.levelId !== profile.targetLevelId) {
          return reply.code(409).send({ error: "Level goal is not within the student's current or target level." });
        }
      }
      const updated = await prisma.assignment.update({
        where: { id: assignment.id },
        data: {
          title: body.title,
          instructions: body.instructions,
          dueAt: body.dueAt === undefined ? undefined : body.dueAt === null ? null : new Date(body.dueAt),
          levelGoalId: body.levelGoalId,
        },
        include: {
          relationship: true,
          pieceVersion: { include: { piece: true } },
          levelGoal: { include: { area: { select: { id: true, code: true, title: true } } } },
          passages: true,
          steps: { orderBy: { position: "asc" } },
        },
      });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "assignment.updated", resource: "Assignment", resourceId: assignment.id },
      });
      return updated;
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/assignments/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const assignment = await prisma.assignment.findUnique({
        where: { id: request.params.id },
        include: { relationship: true },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (assignment.createdById !== request.user.sub) {
        return reply.code(403).send({ error: "Only the teacher who created the assignment can delete it." });
      }
      if (assignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      const sessionCount = await prisma.practiceSession.count({ where: { assignmentId: assignment.id } });
      if (sessionCount > 0) {
        return reply.code(409).send({ error: "Assignment has practice sessions and cannot be deleted." });
      }
      await prisma.assignment.delete({ where: { id: assignment.id } });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "assignment.deleted", resource: "Assignment", resourceId: assignment.id },
      });
      reply.code(204);
      return null;
    },
  );

  app.post(
    "/practice-sessions",
    { preHandler: [app.authenticate], schema: createSessionSchema },
    async (request, reply) => {
      const body = request.body as CreateSessionBody;

      const assignment = await prisma.assignment.findUnique({
        where: { id: body.assignmentId },
        include: { relationship: true },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (assignment.relationship.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the assigned student can start a practice session." });
      }
      if (assignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }

      const session = await prisma.practiceSession.create({
        data: { assignmentId: body.assignmentId, studentId: request.user.sub },
      });
      return reply.code(201).send(session);
    },
  );

  app.get(
    "/practice-sessions",
    { preHandler: [app.authenticate] },
    async (request) => {
      return prisma.practiceSession.findMany({
        where: {
          OR: [
            { studentId: request.user.sub, assignment: { relationship: { status: "ACTIVE" } } },
            { assignment: { relationship: { teacherId: request.user.sub, status: "ACTIVE" } } },
          ],
        },
        include: {
          progress: true,
          assignment: { include: { steps: { orderBy: { position: "asc" } } } },
        },
        orderBy: { startedAt: "desc" },
      });
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/practice-sessions/:id",
    { preHandler: [app.authenticate], schema: { ...updateSessionSchema, params: idParams } },
    async (request, reply) => {
      const body = request.body as UpdateSessionBody;
      const existing = await prisma.practiceSession.findUnique({
        where: { id: request.params.id },
      });
      if (!existing) {
        return reply.code(404).send({ error: "Practice session not found." });
      }
      if (existing.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the session's student can update it." });
      }
      const sessionAssignment = await prisma.assignment.findUnique({
        where: { id: existing.assignmentId },
        include: { relationship: true },
      });
      if (!sessionAssignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (sessionAssignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      return prisma.practiceSession.update({
        where: { id: request.params.id },
        data: {
          endedAt: body.endedAt ? new Date(body.endedAt) : undefined,
          reflection: body.reflection,
        },
      });
    },
  );

  app.put<{ Params: { id: string } }>(
    "/practice-sessions/:id/progress",
    { preHandler: [app.authenticate], schema: { ...updateProgressSchema, params: idParams } },
    async (request, reply) => {
      const body = request.body as UpdateProgressBody;
      const completed = body.completed ?? true;

      const session = await prisma.practiceSession.findUnique({
        where: { id: request.params.id },
      });
      if (!session) {
        return reply.code(404).send({ error: "Practice session not found." });
      }
      if (session.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the session's student can update progress." });
      }
      const sessionAssignment = await prisma.assignment.findUnique({
        where: { id: session.assignmentId },
        include: { relationship: true },
      });
      if (!sessionAssignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (sessionAssignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }

      const step = await prisma.practiceStep.findUnique({ where: { id: body.stepId } });
      if (!step || step.assignmentId !== session.assignmentId) {
        return reply.code(400).send({ error: "Step does not belong to this session's assignment." });
      }

      return prisma.stepProgress.upsert({
        where: { sessionId_stepId: { sessionId: session.id, stepId: body.stepId } },
        update: { completed },
        create: { sessionId: session.id, stepId: body.stepId, completed },
      });
    },
  );

  app.get(
    "/notes",
    { preHandler: [app.authenticate] },
    async (request) => {
      return prisma.studentNote.findMany({
        where: { studentId: request.user.sub },
        include: { assignment: { select: { id: true, title: true } } },
        orderBy: { updatedAt: "desc" },
      });
    },
  );

  app.post(
    "/notes",
    { preHandler: [app.authenticate], schema: createNoteSchema },
    async (request, reply) => {
      const body = request.body as CreateNoteBody;
      if (body.assignmentId) {
        const assignment = await prisma.assignment.findUnique({
          where: { id: body.assignmentId },
          include: { relationship: true },
        });
        if (!assignment) {
          return reply.code(404).send({ error: "Assignment not found." });
        }
        if (assignment.relationship.studentId !== request.user.sub) {
          return reply.code(403).send({ error: "Only the assigned student can attach a note to this assignment." });
        }
      }
      const note = await prisma.studentNote.create({
        data: {
          studentId: request.user.sub,
          assignmentId: body.assignmentId,
          anchor: body.anchor === undefined ? undefined : (body.anchor as Prisma.InputJsonValue),
          content: body.content,
        },
      });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "student_note.created", resource: "StudentNote", resourceId: note.id },
      });
      return reply.code(201).send(note);
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/notes/:id",
    { preHandler: [app.authenticate], schema: { ...updateNoteSchema, params: idParams } },
    async (request, reply) => {
      const body = request.body as { content?: string; anchor?: unknown };
      const note = await prisma.studentNote.findUnique({ where: { id: request.params.id } });
      if (!note) {
        return reply.code(404).send({ error: "Note not found." });
      }
      if (note.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the note's author can edit it." });
      }
      const updated = await prisma.studentNote.update({
        where: { id: note.id },
        data: {
          content: body.content,
          anchor: body.anchor === undefined ? undefined : body.anchor === null ? Prisma.JsonNull : (body.anchor as Prisma.InputJsonValue),
        },
        include: { assignment: { select: { id: true, title: true } } },
      });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "student_note.updated", resource: "StudentNote", resourceId: note.id },
      });
      return updated;
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/notes/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const note = await prisma.studentNote.findUnique({ where: { id: request.params.id } });
      if (!note) {
        return reply.code(404).send({ error: "Note not found." });
      }
      if (note.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the note's author can delete it." });
      }
      await prisma.studentNote.delete({ where: { id: note.id } });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "student_note.deleted", resource: "StudentNote", resourceId: note.id },
      });
      reply.code(204);
      return null;
    },
  );

  app.get(
    "/audio-assets",
    { preHandler: [app.authenticate] },
    async (request) => {
      return prisma.audioAsset.findMany({
        where: {
          OR: [
            { uploaderId: request.user.sub },
            {
              sharingScope: "ASSIGNMENT",
              assignment: {
                relationship: {
                  status: "ACTIVE",
                  OR: [{ teacherId: request.user.sub }, { studentId: request.user.sub }],
                },
              },
            },
            {
              sharingScope: "TEACHER",
              assignment: { relationship: { status: "ACTIVE", teacherId: request.user.sub } },
            },
          ],
        },
        select: {
          id: true,
          kind: true,
          uploaderId: true,
          assignmentId: true,
          pieceVersionId: true,
          anchor: true,
          format: true,
          durationSec: true,
          checksum: true,
          provenance: true,
          rightsStatus: true,
          sharingScope: true,
          retentionUntil: true,
          createdAt: true,
          assignment: { select: { id: true, title: true } },
          pieceVersion: {
            select: { id: true, version: true, piece: { select: { id: true, title: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
      });
    },
  );

  app.post(
    "/audio-assets",
    { preHandler: [app.authenticate], schema: createAudioAssetSchema },
    async (request, reply) => {
      const body = request.body as CreateAudioAssetBody;
      const assignment = body.assignmentId
        ? await prisma.assignment.findUnique({
            where: { id: body.assignmentId },
            include: { relationship: true },
          })
        : null;
      if (body.assignmentId && !assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (assignment) {
        if (assignment.relationship.status !== "ACTIVE") {
          return reply.code(409).send({ error: "Teaching relationship is not active." });
        }
        const isTeacher = assignment.relationship.teacherId === request.user.sub;
        const isStudent = assignment.relationship.studentId === request.user.sub;
        if (!isTeacher && !isStudent) {
          return reply.code(403).send({ error: "You are not part of this assignment." });
        }
        if (body.kind === "REFERENCE" && !isTeacher) {
          return reply.code(403).send({ error: "Only the assigned teacher can add reference audio." });
        }
        if (body.kind === "STUDENT_RECORDING" && !isStudent) {
          return reply.code(403).send({ error: "Only the assigned student can add a student recording." });
        }
        if (body.pieceVersionId && body.pieceVersionId !== assignment.pieceVersionId) {
          return reply.code(400).send({ error: "Audio piece version must match the assignment." });
        }
      } else if (body.kind === "REFERENCE") {
        const teacherLink = await prisma.teachingRelationship.findFirst({
          where: { status: "ACTIVE", OR: [{ teacherId: request.user.sub }] },
        });
        if (!teacherLink) {
          return reply.code(403).send({ error: "Only a teacher with an active teaching relationship can add reference audio." });
        }
      }
      const pieceVersionId = body.pieceVersionId ?? assignment?.pieceVersionId;
      if (pieceVersionId) {
        const pieceVersion = await prisma.pieceVersion.findUnique({ where: { id: pieceVersionId } });
        if (!pieceVersion) {
          return reply.code(404).send({ error: "Piece version not found." });
        }
      }
      const asset = await prisma.audioAsset.create({
        data: {
          kind: body.kind,
          uploaderId: request.user.sub,
          assignmentId: body.assignmentId,
          pieceVersionId,
          anchor: body.anchor === undefined ? undefined : (body.anchor as Prisma.InputJsonValue),
          format: body.format,
          durationSec: body.durationSec,
          checksum: body.checksum,
          provenance: body.provenance,
          rightsStatus: body.rightsStatus,
          sharingScope: body.sharingScope,
          retentionUntil: new Date(Date.now() + audioRetentionDays * 24 * 60 * 60 * 1000),
        },
      });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "audio_asset.created", resource: "AudioAsset", resourceId: asset.id },
      });
      const { storageKey: _storageKey, ...safeAsset } = asset;
      return reply.code(201).send(safeAsset);
    },
  );

  app.post<{ Params: { id: string } }>(
    "/audio-assets/:id/analysis-jobs",
    { preHandler: [app.authenticate], schema: { ...createAnalysisJobSchema, params: idParams } },
    async (request, reply) => {
      const body = (request.body ?? {}) as CreateAnalysisJobBody;
      const asset = await prisma.audioAsset.findUnique({
        where: { id: request.params.id },
      });
      if (!asset) {
        return reply.code(404).send({ error: "Audio asset not found." });
      }
      if (asset.uploaderId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the uploader can start an analysis." });
      }
      if (asset.kind !== "STUDENT_RECORDING") {
        return reply.code(409).send({ error: "Only student recordings can be analyzed." });
      }
      const job = await prisma.audioAnalysisJob.create({
        data: {
          audioAssetId: asset.id,
          engineName: body.engineName,
          engineVersion: body.engineVersion,
        },
      });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "audio_analysis_job.created", resource: "AudioAnalysisJob", resourceId: job.id },
      });
      return reply.code(202).send(job);
    },
  );

  app.get<{ Params: { id: string } }>(
    "/analysis-jobs/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const job = await prisma.audioAnalysisJob.findUnique({
        where: { id: request.params.id },
        include: {
          audioAsset: { include: { assignment: { include: { relationship: true } } } },
          observations: { orderBy: { createdAt: "asc" } },
          interpretations: { orderBy: { createdAt: "asc" } },
        },
      });
      if (!job) {
        return reply.code(404).send({ error: "Analysis job not found." });
      }
      if (!canAccessAnalysisJob(job.audioAsset, request.user.sub)) {
        return reply.code(403).send({ error: "You are not allowed to access this analysis." });
      }
      const { storageKey: _storageKey, ...safeAudioAsset } = job.audioAsset;
      return { ...job, audioAsset: safeAudioAsset };
    },
  );

  app.post<{ Params: { id: string; interpretationId: string } }>(
    "/analysis-jobs/:id/interpretations/:interpretationId/decision",
    { preHandler: [app.authenticate], schema: { ...interpretationDecisionSchema, params: idAndInterpretationParams } },
    async (request, reply) => {
      const body = request.body as InterpretationDecisionBody;
      const interpretation = await prisma.aIInterpretation.findUnique({
        where: { id: request.params.interpretationId },
        include: {
          job: { include: { audioAsset: { include: { assignment: { include: { relationship: true } } } } } },
        },
      });
      if (!interpretation || interpretation.jobId !== request.params.id) {
        return reply.code(404).send({ error: "AI interpretation not found." });
      }
      if (!canAccessAnalysisJob(interpretation.job.audioAsset, request.user.sub)) {
        return reply.code(403).send({ error: "You are not allowed to access this analysis." });
      }
      if (interpretation.status === "ACCEPTED" || interpretation.status === "REJECTED") {
        return reply.code(409).send({ error: "This interpretation is already finally decided." });
      }
      const updated = await prisma.aIInterpretation.update({
        where: { id: interpretation.id },
        data: { status: body.status },
      });
      const asset = interpretation.job.audioAsset;
      await prisma.empiricalEvent.create({
        data: {
          studentRef: asset?.assignment?.relationship?.studentId ?? asset?.uploaderId ?? "unknown",
          action: `ai_interpretation.${body.status.toLowerCase()}`,
          context: {
            jobId: interpretation.jobId,
            modelVersion: interpretation.modelVersion,
            promptVersion: interpretation.promptVersion,
            confidence: interpretation.confidence,
          } as Prisma.InputJsonValue,
          sourceRef: interpretation.id,
          occurredAt: new Date(),
          interpretationId: interpretation.id,
        },
      });
      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: `ai_interpretation.${body.status.toLowerCase()}`,
          resource: "AIInterpretation",
          resourceId: interpretation.id,
        },
      });
      return updated;
    },
  );

  app.post<{ Params: { id: string } }>(
    "/audio-assets/:id/file",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const asset = await prisma.audioAsset.findUnique({ where: { id: request.params.id } });
      if (!asset) {
        return reply.code(404).send({ error: "Audio asset not found." });
      }
      if (asset.uploaderId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the uploader can attach a file to this audio asset." });
      }
      if (asset.assignmentId) {
        const assetAssignment = await prisma.assignment.findUnique({
          where: { id: asset.assignmentId },
          include: { relationship: true },
        });
        if (!assetAssignment) {
          return reply.code(404).send({ error: "Assignment not found." });
        }
        if (assetAssignment.relationship.status !== "ACTIVE") {
          return reply.code(409).send({ error: "Teaching relationship is not active." });
        }
      }
      if (asset.storageKey) {
        return reply.code(409).send({ error: "This audio asset already has a file." });
      }
      const bytes = request.body as Buffer | undefined;
      if (!bytes || bytes.byteLength === 0) {
        return reply.code(400).send({ error: "An audio file body is required." });
      }
      const stored = await audioStorage.put(bytes);
      const updated = await prisma.audioAsset.update({
        where: { id: asset.id },
        data: { storageKey: stored.key, checksum: stored.checksum },
      });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "audio_asset.uploaded", resource: "AudioAsset", resourceId: asset.id },
      });
      return { id: updated.id, checksum: updated.checksum, byteSize: stored.byteSize };
    },
  );

  app.get<{ Params: { id: string } }>(
    "/audio-assets/:id/file",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const asset = await prisma.audioAsset.findUnique({
        where: { id: request.params.id },
        include: { assignment: { include: { relationship: true } } },
      });
      if (!asset) {
        return reply.code(404).send({ error: "Audio asset not found." });
      }
      if (!canAccessAnalysisJob(asset, request.user.sub)) {
        return reply.code(403).send({ error: "You are not allowed to access this audio file." });
      }
      if (!asset.storageKey) {
        return reply.code(404).send({ error: "No file has been uploaded for this audio asset." });
      }
      let bytes: Buffer;
      try {
        bytes = await audioStorage.get(asset.storageKey);
      } catch {
        return reply.code(404).send({ error: "The audio file is no longer available." });
      }
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "audio_asset.downloaded", resource: "AudioAsset", resourceId: asset.id },
      });
      return reply
        .header("content-type", asset.format.startsWith("audio/") ? asset.format : "application/octet-stream")
        .header("cache-control", "private, no-store")
        .send(bytes);
    },
  );

  app.post<{ Params: { id: string } }>(
    "/assignments/:id/feedback",
    { preHandler: [app.authenticate], schema: { ...createFeedbackSchema, params: idParams } },
    async (request, reply) => {
      const body = request.body as CreateFeedbackBody;
      const assignment = await prisma.assignment.findUnique({
        where: { id: request.params.id },
        include: { relationship: true },
      });
      if (!assignment) {
        return reply.code(404).send({ error: "Assignment not found." });
      }
      if (assignment.relationship.teacherId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the assignment's teacher can give feedback." });
      }
      if (assignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      let source: "TEACHER" | "AI_SUGGESTION" = "TEACHER";
      if (body.interpretationId) {
        const interpretation = await prisma.aIInterpretation.findUnique({
          where: { id: body.interpretationId },
          include: { job: { include: { audioAsset: { select: { assignmentId: true } } } } },
        });
        if (!interpretation || interpretation.job.audioAsset?.assignmentId !== assignment.id) {
          return reply.code(400).send({ error: "AI interpretation does not belong to this assignment." });
        }
        source = "AI_SUGGESTION";
      }
      const feedback = await prisma.feedback.create({
        data: {
          studentId: assignment.relationship.studentId,
          assignmentId: assignment.id,
          createdById: request.user.sub,
          content: body.content,
          status: body.status,
          source,
          interpretationId: body.interpretationId,
        },
      });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "teacher_feedback.created", resource: "Feedback", resourceId: feedback.id },
      });
      return reply.code(201).send(feedback);
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/feedback/:id",
    { preHandler: [app.authenticate], schema: { ...updateFeedbackSchema, params: idParams } },
    async (request, reply) => {
      const body = request.body as { content?: string; status?: "DRAFT" | "SHARED" };
      const feedback = await prisma.feedback.findUnique({
        where: { id: request.params.id },
        include: { assignment: { include: { relationship: true } } },
      });
      if (!feedback) {
        return reply.code(404).send({ error: "Feedback not found." });
      }
      if (feedback.createdById !== request.user.sub) {
        return reply.code(403).send({ error: "Only the feedback's author can edit it." });
      }
      if (feedback.assignment && feedback.assignment.relationship.status !== "ACTIVE") {
        return reply.code(409).send({ error: "Teaching relationship is not active." });
      }
      if (body.status && body.status === "DRAFT" && feedback.status !== "DRAFT") {
        return reply.code(409).send({ error: "Shared feedback cannot be moved back to draft." });
      }
      const updated = await prisma.feedback.update({
        where: { id: feedback.id },
        data: {
          content: body.content,
          status: body.status,
        },
        include: {
          assignment: { select: { id: true, title: true } },
          createdBy: { select: { id: true, displayName: true } },
        },
      });
      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: body.status === "SHARED" && feedback.status === "DRAFT" ? "teacher_feedback.published" : "teacher_feedback.updated",
          resource: "Feedback",
          resourceId: feedback.id,
        },
      });
      return updated;
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/feedback/:id",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const feedback = await prisma.feedback.findUnique({ where: { id: request.params.id } });
      if (!feedback) {
        return reply.code(404).send({ error: "Feedback not found." });
      }
      if (feedback.createdById !== request.user.sub) {
        return reply.code(403).send({ error: "Only the feedback's author can delete it." });
      }
      if (feedback.status !== "DRAFT") {
        return reply.code(409).send({ error: "Only draft feedback can be deleted." });
      }
      await prisma.feedback.delete({ where: { id: feedback.id } });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "teacher_feedback.deleted", resource: "Feedback", resourceId: feedback.id },
      });
      reply.code(204);
      return null;
    },
  );

  app.get(
    "/feedback",
    { preHandler: [app.authenticate] },
    async (request) => {
      return prisma.feedback.findMany({
        where: {
          OR: [
            { studentId: request.user.sub, status: { in: ["SHARED", "ACKNOWLEDGED"] } },
            { createdById: request.user.sub },
          ],
        },
        include: {
          assignment: { select: { id: true, title: true } },
          createdBy: { select: { id: true, displayName: true } },
        },
        orderBy: { createdAt: "desc" },
      });
    },
  );

  registerMuseBridgeRoutes(app, { prisma, apiKey: museBridgeApiKey });

  registerProgressionRoutes(app, {
    authenticate: async (request, studentId) => {
      try {
        await request.jwtVerify();
      } catch {
        return null;
      }
      const userId = request.user.sub;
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
