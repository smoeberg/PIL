import { createDecipheriv, createCipheriv, randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import type { PrismaClient } from "@pil/database";
import { loadPlatformProfile, platformProfileTemplateVariables, requirePlatformSenderName } from "./platform-profile.js";

const GLOBAL_CONFIG_ID = "global";

function encryptionKey(): Buffer {
  const encoded = process.env.SMTP_CREDENTIALS_ENCRYPTION_KEY;
  if (!encoded) throw new Error("SMTP-krypteringsnøglen er ikke konfigureret.");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("SMTP-krypteringsnøglen skal være 32 bytes base64-kodet.");
  return key;
}

export function encryptSmtpPassword(password: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(password, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(":");
}

export function decryptSmtpPassword(value: string): string {
  const [version, ivText, tagText, encryptedText, extra] = value.split(":");
  if (version !== "v1" || !ivText || !tagText || encryptedText === undefined || extra !== undefined) {
    throw new Error("SMTP-adgangskoden har et ugyldigt krypteringsformat.");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64url")), decipher.final()]).toString("utf8");
}

type MailConfig = {
  host: string;
  port: number;
  secure: boolean;
  username: string | null;
  encryptedPassword: string | null;
  fromEmail: string;
  fromName: string;
  enabled: boolean;
};

function transporterFor(config: MailConfig) {
  const password = config.encryptedPassword ? decryptSmtpPassword(config.encryptedPassword) : undefined;
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.username ? { user: config.username, pass: password ?? "" } : undefined,
  });
}

export async function verifyConfiguredMailServer(prisma: PrismaClient): Promise<void> {
  const config = await prisma.mailServerConfig.findUnique({ where: { id: GLOBAL_CONFIG_ID } });
  if (!config) throw new Error("Mailserveren er ikke konfigureret.");
  if (!config.host || !config.fromEmail) throw new Error("SMTP-vært og afsenderadresse skal udfyldes.");
  const transporter = transporterFor(config);
  try {
    await transporter.verify();
  } finally {
    transporter.close();
  }
}

function escapeHtml(value: string): string {
  const replacements: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  };
  return value.replace(/[&<>"']/g, (character) => replacements[character]);
}

export function renderEmailTemplate(
  source: string,
  variables: Record<string, string>,
  html = false,
): string {
  const rendered = source.replace(/{{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*}}/g, (_match, key: string) => {
    if (!Object.prototype.hasOwnProperty.call(variables, key)) {
      throw new Error(`Ukendt mailskabelonvariabel: ${key}`);
    }
    const value = variables[key];
    return html ? escapeHtml(value) : value;
  }).replace(/{{[^}]*}}/g, () => {
    throw new Error("Mailskabelonen indeholder en ugyldig eller ukendt variabel.");
  });
  if (rendered.includes("{{") || rendered.includes("}}")) {
    throw new Error("Mailskabelonen indeholder en uafsluttet variabel.");
  }
  return rendered;
}

export type TemplateMail = {
  to: string;
  key: "magic_link" | "invitation";
  variables: Record<string, string>;
  version?: number;
  fallback: { subject: string; text: string };
};

export function createDatabaseMailer(
  prisma: PrismaClient,
  log: { info(message: string): void; warn(message: string): void },
) {
  async function send(input: { to: string; subject: string; text: string; html?: string | null }, senderName?: string) {
    const profile = await loadPlatformProfile(prisma);
    const resolvedSenderName = senderName ?? requirePlatformSenderName(profile);
    const config = await prisma.mailServerConfig.findUnique({ where: { id: GLOBAL_CONFIG_ID } });
    if (!config || !config.enabled) {
      // Environment fallback is retained only for local development while
      // the administrator has not saved a database configuration.
      if (!config && process.env.NODE_ENV !== "production" && process.env.SMTP_HOST && process.env.SMTP_FROM) {
        const port = Number(process.env.SMTP_PORT ?? 587);
        const transporter = nodemailer.createTransport({
          host: process.env.SMTP_HOST,
          port,
          secure: port === 465,
          auth: process.env.SMTP_USER && process.env.SMTP_PASSWORD
            ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
            : undefined,
        });
        try {
          await transporter.sendMail({ from: { address: process.env.SMTP_FROM, name: resolvedSenderName }, to: input.to, subject: input.subject, text: input.text, html: input.html ?? undefined });
          return true;
        } finally {
          transporter.close();
        }
      }
      log.warn("Mailafsendelse er deaktiveret eller ikke konfigureret.");
      return false;
    }
    const transporter = transporterFor(config);
    try {
      await transporter.sendMail({
        from: { address: config.fromEmail, name: resolvedSenderName },
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html ?? undefined,
      });
      log.info("Mailserveren accepterede en e-mail.");
      return true;
    } finally {
      transporter.close();
    }
  }

  return {
    sendMail: send,
    async sendTemplateMail(input: TemplateMail) {
      const profile = await loadPlatformProfile(prisma);
      const senderName = requirePlatformSenderName(profile);
      const variables = {
        ...input.variables,
        ...platformProfileTemplateVariables(profile),
      };
      const activeTemplate = await prisma.emailTemplate.findUnique({
        where: { key_locale: { key: input.key, locale: "da-DK" } },
      });
      if (!activeTemplate) {
        return send({
          to: input.to,
          subject: renderEmailTemplate(input.fallback.subject, variables),
          text: renderEmailTemplate(input.fallback.text, variables),
        }, senderName);
      }
      let templateContent: { subject: string; textBody: string; htmlBody: string | null } = activeTemplate;
      if (input.version !== undefined && activeTemplate.version !== input.version) {
        const revision = await prisma.emailTemplateRevision.findUnique({
          where: { templateId_version: { templateId: activeTemplate.id, version: input.version } },
        });
        if (!revision) throw new Error("Den fastlåste mailskabelonversion findes ikke længere.");
        templateContent = revision;
      }
      const subject = renderEmailTemplate(templateContent.subject, variables);
      if (/[\r\n]/.test(subject)) throw new Error("Mailskabelonens emne må ikke indeholde linjeskift.");
      const text = renderEmailTemplate(templateContent.textBody, variables);
      const html = templateContent.htmlBody ? renderEmailTemplate(templateContent.htmlBody, variables, true) : undefined;
      return send({ to: input.to, subject, text, html }, senderName);
    },
  };
}

export type DatabaseMailer = ReturnType<typeof createDatabaseMailer>;
