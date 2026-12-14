import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import { issueSessionCookie, SESSION_COOKIE } from "./session-cookie.js";

type DevLoginBody = {
  email: string;
};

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

const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;

export function registerAuthRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;
  const devLoginEnabled = process.env.DEV_LOGIN_ENABLED === "true" && process.env.NODE_ENV !== "production";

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
}
