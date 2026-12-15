import { randomUUID } from "node:crypto";
import { PrismaClient } from "@pil/database";
import { startWorkerHealthServer } from "./worker-health.js";
import { invitationEmail } from "./mailer.js";
import { createDatabaseMailer } from "./email-service.js";

const MAX_ATTEMPTS = Math.max(1, Number(process.env.INVITATION_EMAIL_MAX_ATTEMPTS ?? 6));
const LEASE_MS = Math.max(10_000, Number(process.env.INVITATION_EMAIL_LEASE_MS ?? 900_000));
const POLL_MS = Math.max(500, Number(process.env.INVITATION_EMAIL_POLL_MS ?? 5_000));
const WEB_ORIGIN = process.env.WEB_ORIGIN ?? "http://localhost:3000";
const prisma = new PrismaClient();
const workerId = `invitation-mailer:${process.env.HOSTNAME ?? "local"}:${randomUUID()}`;
const mailer = createDatabaseMailer(prisma, {
  info: (message) => console.info(message),
  warn: (message) => console.warn(message),
});

function retryAt(attempt: number, now: Date): Date | null {
  if (attempt >= MAX_ATTEMPTS) return null;
  const delayMs = Math.min(60 * 60 * 1000, 30_000 * 2 ** Math.max(0, attempt - 1));
  return new Date(now.getTime() + delayMs);
}

async function claimOne(now: Date) {
  const candidate = await prisma.invitationEmailOutbox.findFirst({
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

  const eligible =
    candidate.status === "PROCESSING"
      ? { id: candidate.id, status: "PROCESSING" as const, leaseUntil: { lt: now } }
      : { id: candidate.id, status: candidate.status, nextAttemptAt: { lte: now } };

  const claimed = await prisma.invitationEmailOutbox.updateMany({
    where: eligible,
    data: {
      status: "PROCESSING",
      attempts: { increment: 1 },
      leaseUntil: new Date(now.getTime() + LEASE_MS),
      lockedBy: workerId,
    },
  });
  if (claimed.count !== 1) return null;

  return prisma.invitationEmailOutbox.findUnique({
    where: { id: candidate.id },
    include: {
      relationship: {
        include: {
          teacher: { select: { displayName: true } },
          student: { select: { email: true } },
        },
      },
    },
  });
}

export async function processOneInvitationEmail(now = new Date()): Promise<boolean> {
  const job = await claimOne(now);
  if (!job) return false;

  if (job.relationship.status !== "PENDING" || !job.relationship.student.email) {
    await prisma.$transaction(async (tx) => {
      const failed = await tx.invitationEmailOutbox.updateMany({
        where: { id: job.id, status: "PROCESSING", lockedBy: workerId },
        data: {
          status: "FAILED",
          nextAttemptAt: null,
          leaseUntil: null,
          lockedBy: null,
          lastError: "Invitationen er ikke længere aktiv eller mangler en e-mailadresse.",
        },
      });
      if (failed.count === 1) {
        await tx.teachingRelationship.update({
          where: { id: job.relationshipId },
          data: {
            invitationEmailStatus: "FAILED",
            invitationEmailAttempts: job.attempts,
            invitationEmailLastError: "Invitationen er ikke længere aktiv eller mangler en e-mailadresse.",
          },
        });
      }
    });
    return true;
  }

  try {
    const teacherName = job.relationship.teacher.displayName ?? "Din kommende underviser";
    const loginUrl = `${WEB_ORIGIN}/login`;
    const fallback = invitationEmail(teacherName, loginUrl);
    const accepted = await mailer.sendTemplateMail({
      to: job.relationship.student.email,
      key: "invitation",
      variables: { teacherName, loginUrl },
      version: job.templateVersion ?? undefined,
      fallback,
    });
    if (!accepted) throw new Error("SMTP er ikke konfigureret eller accepterede ikke meddelelsen.");

    const sentAt = new Date();
    await prisma.$transaction(async (tx) => {
      const completed = await tx.invitationEmailOutbox.updateMany({
        where: { id: job.id, status: "PROCESSING", lockedBy: workerId },
        data: { status: "SENT", sentAt, nextAttemptAt: null, leaseUntil: null, lockedBy: null, lastError: null },
      });
      if (completed.count !== 1) throw new Error("Outbox lease was lost before completion.");
      await tx.teachingRelationship.update({
        where: { id: job.relationshipId },
        data: {
          invitationEmailStatus: "SENT",
          invitationEmailAttempts: job.attempts,
          invitationEmailLastError: null,
          invitationEmailSentAt: sentAt,
        },
      });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Ukendt afsendelsesfejl.";
    const nextAttemptAt = retryAt(job.attempts, new Date());
    const safeError = "Afsendelse kunne ikke gennemføres; worker forsøger igen efter planlagt backoff.";
    console.warn(`Invitation ${job.id} fejlede (forsøg ${job.attempts}): ${message}`);
    await prisma.$transaction(async (tx) => {
      const failed = await tx.invitationEmailOutbox.updateMany({
        where: { id: job.id, status: "PROCESSING", lockedBy: workerId },
        data: { status: "FAILED", nextAttemptAt, leaseUntil: null, lockedBy: null, lastError: safeError },
      });
      if (failed.count === 1) {
        await tx.teachingRelationship.update({
          where: { id: job.relationshipId },
          data: {
            invitationEmailStatus: "FAILED",
            invitationEmailAttempts: job.attempts,
            invitationEmailLastError: safeError,
            invitationEmailSentAt: null,
          },
        });
      }
    });
  }
  return true;
}

async function main() {
  console.info(`PIL invitation-email-worker startet (${workerId}).`);
  const controller = new AbortController();
  const startedAt = Date.now();
  let pollStartedAt: number | null = null;
  let lastSuccessfulPollAt: number | null = null;
  const healthServer = startWorkerHealthServer({
    service: "pil-invitation-mailer",
    port: Number(process.env.WORKER_HEALTH_PORT ?? 8080),
    isHealthy: () => {
      if (pollStartedAt !== null) return Date.now() - pollStartedAt <= LEASE_MS + 60_000;
      return lastSuccessfulPollAt !== null
        ? Date.now() - lastSuccessfulPollAt <= Math.max(60_000, POLL_MS * 12)
        : Date.now() - startedAt <= 60_000;
    },
  });
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.on(signal, () => controller.abort());
  }
  try {
    while (!controller.signal.aborted) {
      let processed = false;
      pollStartedAt = Date.now();
      try {
        processed = await processOneInvitationEmail();
        lastSuccessfulPollAt = Date.now();
      } catch (error) {
        console.error("Invitation-email-worker fejlede:", error);
      } finally {
        pollStartedAt = null;
      }
      if (!processed && !controller.signal.aborted) {
        await new Promise((resolve) => setTimeout(resolve, POLL_MS));
      }
    }
  } finally {
    await new Promise<void>((resolve, reject) => healthServer.close((error) => error ? reject(error) : resolve()));
    await prisma.$disconnect();
  }
}

if (process.argv[1]?.endsWith("invitation-email-worker.js") || process.argv[1]?.endsWith("invitation-email-worker.ts")) {
  await main();
}
