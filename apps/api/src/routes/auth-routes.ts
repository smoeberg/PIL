import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { PrismaClient } from "@pil/database";
import { issueSessionCookie, SESSION_COOKIE } from "./session-cookie.js";
import { magicLinkEmail, type Mailer } from "../mailer.js";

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

const registerTeacherSchema = {
  body: {
    type: "object",
    required: ["email", "displayName"],
    additionalProperties: false,
    properties: {
      email: { type: "string", format: "email", maxLength: 200 },
      displayName: { type: "string", minLength: 1, maxLength: 120 },
    },
  },
} as const;

const MAGIC_LINK_TTL_MS = 15 * 60 * 1000;
const MAGIC_LINK_RATE_WINDOW_MS = 15 * 60 * 1000;
const MAGIC_LINK_RATE_MAX = 5;

export function registerAuthRoutes(app: FastifyInstance, deps: { prisma: PrismaClient; mailer: Mailer }) {
  const { prisma, mailer } = deps;
  const magicLinkRequests = new Map<string, number[]>();

  // Per-konto rate limit oven i den eksisterende IP-begrænsning: det dækker
  // også ukendte e-mailadresser og forhindrer e-mail-bombning samt gentagne
  // anmodninger, der tidligere invaliderede brugerens gyldige links.
  const enforceMagicLinkRateLimit = (email: string, reply: FastifyReply): boolean => {
    const now = Date.now();
    const windowStart = now - MAGIC_LINK_RATE_WINDOW_MS;
    if (magicLinkRequests.size > 10_000) {
      for (const [key, timestamps] of magicLinkRequests) {
        const kept = timestamps.filter((timestamp) => timestamp > windowStart);
        if (kept.length === 0) magicLinkRequests.delete(key);
        else magicLinkRequests.set(key, kept);
      }
    }
    const recent = (magicLinkRequests.get(email) ?? []).filter((timestamp) => timestamp > windowStart);
    if (recent.length >= MAGIC_LINK_RATE_MAX) {
      reply.code(429).send({ error: "For many login link requests for this email. Try again later." });
      return false;
    }
    recent.push(now);
    magicLinkRequests.set(email, recent);
    return true;
  };
  const devLoginEnabled = process.env.DEV_LOGIN_ENABLED === "true" && process.env.NODE_ENV !== "production";
  // Public teacher self-registration is opt-in outside production only.
  // Production accounts must be provisioned through the approved onboarding flow.
  const teacherRegistrationEnabled =
    process.env.TEACHER_REGISTRATION_ENABLED === "true" && process.env.NODE_ENV !== "production";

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

  // Udsteder engangs-loginlink for en eksisterende bruger: token gemt som
  // SHA-256-hash og link sendt udelukkende via den registrerede e-mailadresse.
  const issueLoginLink = async (email: string, reply: FastifyReply) => {
    if (!enforceMagicLinkRateLimit(email, reply)) return;
    const user = await prisma.user.findFirst({
      where: { email, status: "ACTIVE" },
      select: { id: true },
    });
    if (user) {
      const rawToken = randomBytes(32).toString("base64url");
      const tokenHash = createHash("sha256").update(rawToken).digest("hex");
      // Ældre ubrugte tokens bevares, så en ny anmodning ikke kan invalidere
      // brugerens gyldige links. Kun udløbne tokens ryddes op.
      await prisma.loginToken.deleteMany({ where: { userId: user.id, expiresAt: { lte: new Date() } } });
      await prisma.loginToken.create({
        data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + MAGIC_LINK_TTL_MS) },
      });
      const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
      const link = `${webOrigin}/login/magisk?token=${rawToken}`;
      const fallback = magicLinkEmail(link);
      try {
        if (mailer.sendTemplateMail) {
          await mailer.sendTemplateMail({ to: email, key: "magic_link", variables: { link }, fallback });
        } else {
          await mailer.sendMail({ to: email, ...fallback });
        }
      } catch (error) {
        app.log.error(error, "Kunne ikke sende log ind-mail.");
      }
    }
    return reply.code(202).send({ status: "accepted" });
  };

  // Magic link: engangs-token pr. e-mail. Svaret afslører aldrig, om
  // e-mailen findes (mod enumeration).
  app.post(
    "/auth/magic-link",
    {
      schema: magicLinkRequestSchema,
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      const body = request.body as { email: string };
      return issueLoginLink(body.email.trim().toLowerCase(), reply);
    },
  );

  // Tilmelding for nye lærere: elleve undervisere opstår via seed eller
  // invitationer i dag, men en ny lærer har ingen vej ind i systemet.
  // Kontoen oprettes som TEACHER, hvorefter der udstedes et magic link.
  app.post(
    "/auth/register-teacher",
    {
      schema: registerTeacherSchema,
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      if (!teacherRegistrationEnabled) {
        return reply.code(404).send({ error: "Teacher registration is disabled." });
      }
      const body = request.body as { email: string; displayName: string };
      const email = body.email.trim().toLowerCase();
      const displayName = body.displayName.trim();
      const existing = await prisma.user.findFirst({ where: { email }, select: { id: true } });
      if (existing) {
        return reply.code(409).send({ error: "Der findes allerede en konto med denne e-mail. Log ind i stedet." });
      }
      await prisma.user.create({ data: { email, displayName, role: "TEACHER" } });
      return issueLoginLink(email, reply);
    },
  );

  app.post(
    "/auth/magic-link/verify",
    { schema: magicLinkVerifySchema },
    async (request, reply) => {
      const body = request.body as { token: string };
      const tokenHash = createHash("sha256").update(body.token).digest("hex");
      const loginToken = await prisma.loginToken.findUnique({ where: { tokenHash } });
      if (!loginToken) {
        return reply.code(401).send({ error: "Login-linket er ugyldigt eller udl\u00f8bet." });
      }
      // Engangsindl\u00f8sning sker atomisk i databasen: to samtidige requests kan
      // aldrig begge markere det samme token som brugt og udstede to sessions.
      const redeemed = await prisma.loginToken.updateMany({
        where: { id: loginToken.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (redeemed.count === 0) {
        return reply.code(401).send({ error: "Login-linket er ugyldigt eller udl\u00f8bet." });
      }
      const user = await prisma.user.findUnique({
        where: { id: loginToken.userId },
        select: { id: true, displayName: true, email: true, status: true },
      });
      if (!user || user.status !== "ACTIVE") {
        return reply.code(401).send({ error: "Login-linket er ugyldigt eller udl\u00f8bet." });
      }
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
