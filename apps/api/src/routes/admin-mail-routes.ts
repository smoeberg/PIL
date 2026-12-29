import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PrismaClient } from "@pil/database";
import type { Mailer } from "../mailer.js";
import { encryptSmtpPassword, renderEmailTemplate, verifyConfiguredMailServer } from "../email-service.js";

const configSchema = {
  body: {
    type: "object",
    required: ["host", "port", "fromEmail", "fromName"],
    additionalProperties: false,
    properties: {
      host: { type: "string", minLength: 1, maxLength: 255 },
      port: { type: "integer", minimum: 1, maximum: 65535 },
      secure: { type: "boolean" },
      username: { type: ["string", "null"], maxLength: 255 },
      password: { type: "string", maxLength: 1000 },
      fromEmail: { type: "string", format: "email", maxLength: 255 },
      enabled: { type: "boolean" },
    },
  },
} as const;

export function registerAdminMailRoutes(
  app: FastifyInstance,
  deps: { prisma: PrismaClient; mailer: Mailer },
) {
  const { prisma, mailer } = deps;

  const requirePilAdmin = async (request: FastifyRequest, reply: FastifyReply) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { role: true, email: true },
    });
    if (user?.role !== "PIL_ADMIN") {
      await reply.code(403).send({ error: "Kun PIL-administratorer har adgang til mailadministration." });
      return null;
    }
    return user;
  };

  app.get("/admin/mail", { preHandler: [app.authenticate] }, async (request, reply) => {
    const admin = await requirePilAdmin(request, reply);
    if (!admin) return;
    const [config, templates] = await Promise.all([
      prisma.mailServerConfig.findUnique({ where: { id: "global" } }),
      prisma.emailTemplate.findMany({
        orderBy: [{ key: "asc" }, { locale: "asc" }],
        select: { id: true, key: true, locale: true, subject: true, textBody: true, htmlBody: true, version: true, updatedAt: true },
      }),
    ]);
    return {
      config: config ? {
        host: config.host, port: config.port, secure: config.secure,
        username: config.username, passwordConfigured: Boolean(config.encryptedPassword),
        fromEmail: config.fromEmail, enabled: config.enabled,
        updatedAt: config.updatedAt,
      } : null,
      templates,
    };
  });

  app.put("/admin/mail/config", {
    preHandler: [app.authenticate],
    schema: configSchema,
  }, async (request, reply) => {
    const admin = await requirePilAdmin(request, reply);
    if (!admin) return;
    const body = request.body as {
      host: string; port: number; secure?: boolean; username?: string | null;
      password?: string; fromEmail: string; enabled?: boolean;
    };
    let encryptedPassword: string | undefined;
    if (body.password) {
      try {
        encryptedPassword = encryptSmtpPassword(body.password);
      } catch {
        return reply.code(503).send({ error: "SMTP-krypteringsnøglen er ikke korrekt konfigureret." });
      }
    }
    const saved = await prisma.$transaction(async (tx) => {
      const result = await tx.mailServerConfig.upsert({
        where: { id: "global" },
        create: {
          id: "global", host: body.host.trim(), port: body.port, secure: body.secure ?? body.port === 465,
          username: body.username?.trim() || null, encryptedPassword: encryptedPassword ?? null,
          fromEmail: body.fromEmail.trim().toLowerCase(), enabled: body.enabled ?? false,
        },
        update: {
          host: body.host.trim(), port: body.port, secure: body.secure ?? body.port === 465,
          username: body.username?.trim() || null,
          ...(encryptedPassword ? { encryptedPassword } : {}),
          fromEmail: body.fromEmail.trim().toLowerCase(), enabled: body.enabled ?? false,
        },
      });
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub, action: "admin.mail.config.updated",
          resource: "MailServerConfig", resourceId: "global",
          metadata: { host: result.host, port: result.port, enabled: result.enabled, passwordChanged: Boolean(encryptedPassword) },
        },
      });
      return result;
    });
    return {
      host: saved.host, port: saved.port, secure: saved.secure, username: saved.username,
      passwordConfigured: Boolean(saved.encryptedPassword), fromEmail: saved.fromEmail,
      enabled: saved.enabled, updatedAt: saved.updatedAt,
    };
  });

  app.post("/admin/mail/verify", { preHandler: [app.authenticate] }, async (request, reply) => {
    const admin = await requirePilAdmin(request, reply);
    if (!admin) return;
    try {
      await verifyConfiguredMailServer(prisma);
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "admin.mail.server.verified", resource: "MailServerConfig", resourceId: "global" },
      });
      return { status: "verified" };
    } catch {
      return reply.code(400).send({ error: "Forbindelsen til mailserveren kunne ikke verificeres. Kontrollér indstillingerne." });
    }
  });

  app.post("/admin/mail/test", { preHandler: [app.authenticate] }, async (request, reply) => {
    const admin = await requirePilAdmin(request, reply);
    if (!admin) return;
    if (!admin.email) return reply.code(400).send({ error: "Administratorens konto mangler en e-mailadresse." });
    try {
      const accepted = await mailer.sendMail({
        to: admin.email,
        subject: "Testmail fra PIL",
        text: "Dette er en testmail fra PIL's mailadministration. Mailserveren har accepteret meddelelsen.",
      });
      if (!accepted) return reply.code(503).send({ error: "Mailserveren er ikke aktiveret eller konfigureret." });
      await prisma.auditEvent.create({
        data: { actorId: request.user.sub, action: "admin.mail.test.sent", resource: "MailServerConfig", resourceId: "global" },
      });
      return { status: "accepted", recipient: admin.email };
    } catch {
      return reply.code(502).send({ error: "Testmailen kunne ikke sendes." });
    }
  });
  app.put("/admin/mail/templates/:key", {
    preHandler: [app.authenticate],
    schema: {
      params: {
        type: "object", required: ["key"], additionalProperties: false,
        properties: { key: { type: "string", enum: ["magic_link", "invitation"] } },
      },
      body: {
        type: "object", required: ["subject", "textBody"],
        additionalProperties: false,
        properties: {
          locale: { type: "string", minLength: 2, maxLength: 20 },
          subject: { type: "string", minLength: 1, maxLength: 500 },
          textBody: { type: "string", minLength: 1, maxLength: 30000 },
          htmlBody: { type: ["string", "null"], maxLength: 50000 },
        },
      },
    },
  }, async (request, reply) => {
    const admin = await requirePilAdmin(request, reply);
    if (!admin) return;
    const { key } = request.params as { key: "magic_link" | "invitation" };
    const body = request.body as { locale?: string; subject: string; textBody: string; htmlBody?: string | null };
    const locale = body.locale ?? "da-DK";
    const sampleVariables: Record<string, string> = key === "magic_link"
      ? { link: "https://pil.example/login?preview=1" }
      : { teacherName: "Testunderviser", loginUrl: "https://pil.example/login" };
    Object.assign(sampleVariables, {
      companyDisplayName: "Testværdi",
      companyLegalName: "Testværdi",
      companyCvrNumber: "Testværdi",
      companyAddressLine1: "Testværdi",
      companyPostalCode: "Testværdi",
      companyCity: "Testværdi",
      companyRegion: "Testværdi",
      companyCountry: "Testværdi",
      companyContactName: "Testværdi",
      companyContactEmail: "test@example.test",
      companyContactPhone: "Testværdi",
      companyWebsite: "https://example.test",
    });
    const requiredVariables = key === "magic_link" ? ["link"] : ["teacherName", "loginUrl"];
    if (requiredVariables.some((name) => !body.textBody.includes(`{{${name}}}`))) {
      return reply.code(400).send({ error: "Skabelonens tekstversion mangler en nødvendig variabel." });
    }
    try {
      renderEmailTemplate(body.subject, sampleVariables);
      renderEmailTemplate(body.textBody, sampleVariables);
      if (body.htmlBody) renderEmailTemplate(body.htmlBody, sampleVariables, true);
    } catch {
      return reply.code(400).send({ error: "Skabelonen indeholder en ukendt eller ugyldig variabel." });
    }
    const saved = await prisma.$transaction(async (tx) => {
      const current = await tx.emailTemplate.findUnique({
        where: { key_locale: { key, locale } },
      });
      let result;
      if (current) {
        await tx.emailTemplateRevision.create({
          data: {
            templateId: current.id, version: current.version,
            subject: current.subject, textBody: current.textBody, htmlBody: current.htmlBody,
          },
        });
        result = await tx.emailTemplate.update({
          where: { id: current.id },
          data: {
            subject: body.subject, textBody: body.textBody,
            htmlBody: body.htmlBody ?? null, version: { increment: 1 },
          },
        });
      } else {
        result = await tx.emailTemplate.create({
          data: { key, locale, subject: body.subject, textBody: body.textBody, htmlBody: body.htmlBody ?? null },
        });
      }
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub, action: "admin.mail.template.updated",
          resource: "EmailTemplate", resourceId: result.id,
          metadata: { key, locale, version: result.version },
        },
      });
      return result;
    });
    return {
      id: saved.id, key: saved.key, locale: saved.locale, subject: saved.subject,
      textBody: saved.textBody, htmlBody: saved.htmlBody, version: saved.version, updatedAt: saved.updatedAt,
    };
  });

  app.get("/admin/mail/templates/:key/revisions", {
    preHandler: [app.authenticate],
    schema: {
      params: {
        type: "object", required: ["key"], additionalProperties: false,
        properties: { key: { type: "string", enum: ["magic_link", "invitation"] } },
      },
    },
  }, async (request, reply) => {
    const admin = await requirePilAdmin(request, reply);
    if (!admin) return;
    const { key } = request.params as { key: "magic_link" | "invitation" };
    const template = await prisma.emailTemplate.findUnique({
      where: { key_locale: { key, locale: "da-DK" } },
      select: {
        revisions: {
          orderBy: { version: "desc" },
          select: { id: true, version: true, subject: true, textBody: true, htmlBody: true, createdAt: true },
        },
      },
    });
    return { revisions: template?.revisions ?? [] };
  });

  app.post("/admin/mail/templates/:key/test", {
    preHandler: [app.authenticate],
    schema: {
      params: {
        type: "object", required: ["key"], additionalProperties: false,
        properties: { key: { type: "string", enum: ["magic_link", "invitation"] } },
      },
    },
  }, async (request, reply) => {
    const admin = await requirePilAdmin(request, reply);
    if (!admin) return;
    if (!admin.email) return reply.code(400).send({ error: "Administratorens konto mangler en e-mailadresse." });
    const { key } = request.params as { key: "magic_link" | "invitation" };
    let variables: Record<string, string>;
    let fallback: { subject: string; text: string };
    if (key === "magic_link") {
      const link = `${process.env.WEB_ORIGIN ?? "http://localhost:3000"}/login?preview=1`;
      variables = { link };
      fallback = { subject: "Forhåndsvisning: log ind-link", text: `Testlink: ${link}` };
    } else {
      const teacherName = "Testunderviser";
      const loginUrl = `${process.env.WEB_ORIGIN ?? "http://localhost:3000"}/login`;
      variables = { teacherName, loginUrl };
      fallback = { subject: "Forhåndsvisning: elevinvitation", text: `${teacherName} inviterer dig. ${loginUrl}` };
    }
    try {
      const accepted = mailer.sendTemplateMail
        ? await mailer.sendTemplateMail({ to: admin.email, key, variables, fallback })
        : await mailer.sendMail({ to: admin.email, ...fallback });
      if (!accepted) return reply.code(503).send({ error: "Mailserveren er ikke aktiveret eller konfigureret." });
      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub, action: "admin.mail.template.test.sent",
          resource: "EmailTemplate", resourceId: key, metadata: { key, locale: "da-DK" },
        },
      });
      return { status: "accepted", recipient: admin.email };
    } catch {
      return reply.code(502).send({ error: "Testmailen kunne ikke sendes. Kontrollér skabelonens variabler." });
    }
  });

}
