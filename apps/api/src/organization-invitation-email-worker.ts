import { createDecipheriv, createHash, randomUUID } from "node:crypto";
import { PrismaClient } from "@pil/database";
import { startWorkerHealthServer } from "./worker-health.js";
import { createDatabaseMailer } from "./email-service.js";

const MAX_ATTEMPTS = Math.max(1, Number(process.env.ORGANIZATION_INVITATION_EMAIL_MAX_ATTEMPTS ?? 6));
const LEASE_MS = Math.max(10_000, Number(process.env.ORGANIZATION_INVITATION_EMAIL_LEASE_MS ?? 900_000));
const POLL_MS = Math.max(500, Number(process.env.ORGANIZATION_INVITATION_EMAIL_POLL_MS ?? 5_000));
const WEB_ORIGIN = process.env.WEB_ORIGIN ?? "http://localhost:3000";
const prisma = new PrismaClient();
const workerId = `organization-invitation-mailer:${process.env.HOSTNAME ?? "local"}:${randomUUID()}`;
const mailer = createDatabaseMailer(prisma, {
  info: (message) => console.info(message),
  warn: (message) => console.warn(message),
});

function encryptionKey(): Buffer {
  const configured = process.env.ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY;
  if (configured) {
    const key = Buffer.from(configured, "base64");
    if (key.length !== 32) throw new Error("ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY skal være 32 bytes base64-kodet.");
    return key;
  }
  if (process.env.NODE_ENV === "production") throw new Error("ORGANIZATION_INVITATION_TOKEN_ENCRYPTION_KEY er påkrævet i produktion.");
  return createHash("sha256").update(process.env.JWT_SECRET ?? "pil-local-invitation-key").digest();
}

function decryptDeliveryToken(value: string): string {
  const [version, ivText, tagText, encryptedText, extra] = value.split(":");
  if (version !== "v1" || !ivText || !tagText || encryptedText === undefined || extra !== undefined) throw new Error("Ugyldigt krypteret invitationstoken.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivText, "base64url"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(encryptedText, "base64url")), decipher.final()]).toString("utf8");
}

function retryAt(attempt: number, now: Date): Date | null {
  if (attempt >= MAX_ATTEMPTS) return null;
  return new Date(now.getTime() + Math.min(60 * 60 * 1000, 30_000 * 2 ** Math.max(0, attempt - 1)));
}

async function claimOne(now: Date) {
  const candidate = await prisma.organizationInvitationEmailOutbox.findFirst({
    where: {
      OR: [
        { status: "PENDING", nextAttemptAt: { lte: now } },
        { status: "FAILED", nextAttemptAt: { lte: now } },
        { status: "PROCESSING", leaseUntil: { lt: now } },
      ],
    },
    orderBy: [{ nextAttemptAt: "asc" }, { createdAt: "asc" }],
  });
  if (!candidate) return null;
  const eligible = candidate.status === "PROCESSING"
    ? { id: candidate.id, status: "PROCESSING" as const, leaseUntil: { lt: now } }
    : { id: candidate.id, status: candidate.status, nextAttemptAt: { lte: now } };
  const claimed = await prisma.organizationInvitationEmailOutbox.updateMany({
    where: eligible,
    data: { status: "PROCESSING", attempts: { increment: 1 }, leaseUntil: new Date(now.getTime() + LEASE_MS), lockedBy: workerId },
  });
  if (claimed.count !== 1) return null;
  return prisma.organizationInvitationEmailOutbox.findUnique({
    where: { id: candidate.id },
    include: { invitation: { include: { organization: true, inviter: { select: { displayName: true } } } } },
  });
}

export async function processOneOrganizationInvitationEmail(now = new Date()): Promise<boolean> {
  const job = await claimOne(now);
  if (!job) return false;
  const invitation = job.invitation;
  if (invitation.status !== "PENDING" || invitation.expiresAt <= now) {
    await prisma.organizationInvitationEmailOutbox.updateMany({
      where: { id: job.id, status: "PROCESSING", lockedBy: workerId },
      data: { status: "CANCELLED", tokenCiphertext: "", nextAttemptAt: null, leaseUntil: null, lockedBy: null, lastError: "Invitationen er ikke længere aktiv." },
    });
    return true;
  }
  try {
    const token = decryptDeliveryToken(job.tokenCiphertext);
    const inviteUrl = `${WEB_ORIGIN}/organization-invitations/accept?token=${encodeURIComponent(token)}`;
    const accepted = await mailer.sendMail({
      to: invitation.email,
      subject: `Invitation til ${invitation.organization.name} på PIL`,
      text: `Hej\n\n${invitation.inviter.displayName ?? "En organisationsadministrator"} har inviteret dig til ${invitation.organization.name} som ${invitation.role}.\n\nAccepter invitationen her (linket udløber efter 7 dage):\n${inviteUrl}\n\nHvis du ikke forventede invitationen, kan du ignorere denne e-mail.\n`,
    });
    if (!accepted) throw new Error("Mailserveren accepterede ikke meddelelsen.");
    const sentAt = new Date();
    const completed = await prisma.organizationInvitationEmailOutbox.updateMany({
      where: { id: job.id, status: "PROCESSING", lockedBy: workerId },
      data: { status: "SENT", tokenCiphertext: "", sentAt, nextAttemptAt: null, leaseUntil: null, lockedBy: null, lastError: null },
    });
    if (completed.count === 1) {
      await prisma.auditEvent.create({
        data: {
          actorId: null,
          action: "organization.invitation.email_sent",
          resource: "OrganizationInvitation",
          resourceId: invitation.id,
          metadata: { organizationId: invitation.organizationId },
        },
      });
    }
  } catch (error) {
    await prisma.organizationInvitationEmailOutbox.updateMany({
      where: { id: job.id, status: "PROCESSING", lockedBy: workerId },
      data: {
        status: "FAILED",
        nextAttemptAt: retryAt(job.attempts, new Date()),
        ...(retryAt(job.attempts, new Date()) === null ? { tokenCiphertext: "" } : {}),
        leaseUntil: null,
        lockedBy: null,
        lastError: "Afsendelse kunne ikke gennemføres; worker forsøger igen efter planlagt backoff.",
      },
    });
    console.warn(`Organisationsinvitation ${job.id} fejlede: ${error instanceof Error ? error.message : "Ukendt fejl"}`);
  }
  return true;
}

async function main() {
  console.info(`PIL organization-invitation-email-worker startet (${workerId}).`);
  const controller = new AbortController();
  const startedAt = Date.now();
  let pollStartedAt: number | null = null;
  let lastSuccessfulPollAt: number | null = null;
  const healthServer = startWorkerHealthServer({
    service: "pil-organization-invitation-mailer",
    port: Number(process.env.WORKER_HEALTH_PORT ?? 8080),
    isHealthy: () => {
      if (pollStartedAt !== null) return Date.now() - pollStartedAt <= LEASE_MS + 60_000;
      return lastSuccessfulPollAt !== null
        ? Date.now() - lastSuccessfulPollAt <= Math.max(60_000, POLL_MS * 12)
        : Date.now() - startedAt <= 60_000;
    },
  });
  for (const signal of ["SIGTERM", "SIGINT"] as const) process.on(signal, () => controller.abort());
  try {
    while (!controller.signal.aborted) {
      let processed = false;
      pollStartedAt = Date.now();
      try {
        processed = await processOneOrganizationInvitationEmail();
        lastSuccessfulPollAt = Date.now();
      } catch (error) {
        console.error("Organisationsinvitation-worker fejlede:", error);
      } finally {
        pollStartedAt = null;
      }
      if (!processed && !controller.signal.aborted) await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  } finally {
    await new Promise<void>((resolve, reject) => healthServer.close((error) => error ? reject(error) : resolve()));
    await prisma.$disconnect();
  }
}

if (process.argv[1]?.endsWith("organization-invitation-email-worker.js") || process.argv[1]?.endsWith("organization-invitation-email-worker.ts")) {
  await main();
}
