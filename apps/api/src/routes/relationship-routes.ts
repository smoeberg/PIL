import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import { invitationEmail, type Mailer } from "../mailer.js";
import { idParams } from "./shared.js";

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

export function registerRelationshipRoutes(app: FastifyInstance, deps: { prisma: PrismaClient; mailer: Mailer }) {
  const { prisma, mailer } = deps;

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
        select: { id: true, displayName: true, email: true, role: true },
      });
      if (!student) {
        student = await prisma.user.create({
          data: { displayName: body.studentName ?? null, email, role: "STUDENT" },
          select: { id: true, displayName: true, email: true, role: true },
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
      const teacher = await prisma.user.findUnique({
        where: { id: request.user.sub },
        select: { displayName: true },
      });
      const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
      const { subject, text } = invitationEmail(teacher?.displayName ?? "Din kommende underviser", `${webOrigin}/login`);
      let emailStatus: "SENT" | "FAILED" = "FAILED";
      let emailLastError: string | null = "Afsendelse kunne ikke gennemføres.";
      let emailSentAt: Date | null = null;
      try {
        const accepted = await mailer.sendMail({ to: email, subject, text });
        if (accepted) {
          emailStatus = "SENT";
          emailLastError = null;
          emailSentAt = new Date();
        }
      } catch (error) {
        app.log.error(error, "Kunne ikke sende invitationsmail.");
      }
      const updatedRelationship = await prisma.teachingRelationship.update({
        where: { id: relationship.id },
        data: {
          invitationEmailStatus: emailStatus,
          invitationEmailAttempts: 1,
          invitationEmailLastError: emailLastError,
          invitationEmailSentAt: emailSentAt,
        },
        include: {
          teacher: { select: { id: true, displayName: true, email: true } },
          student: { select: { id: true, displayName: true, email: true } },
        },
      });
      return reply.code(201).send(updatedRelationship);
    },
  );

  app.post<{ Params: { id: string } }>(
    "/relationships/:id/resend-invitation",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const link = await prisma.teachingRelationship.findUnique({
        where: { id: request.params.id },
        include: {
          teacher: { select: { id: true, displayName: true, email: true } },
          student: { select: { id: true, displayName: true, email: true } },
        },
      });
      if (!link) return reply.code(404).send({ error: "Teaching relationship not found." });
      if (link.teacherId !== request.user.sub) return reply.code(403).send({ error: "Only the inviting teacher can resend this invitation." });
      if (link.status !== "PENDING") return reply.code(409).send({ error: "Only pending invitations can be resent." });
      if (link.invitationEmailStatus === "SENT") return reply.code(409).send({ error: "The invitation email has already been accepted by the mail server." });
      if (!link.student.email) return reply.code(409).send({ error: "The invited student has no email address." });

      const teacher = await prisma.user.findUnique({
        where: { id: request.user.sub },
        select: { displayName: true },
      });
      const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
      const { subject, text } = invitationEmail(teacher?.displayName ?? "Din kommende underviser", `${webOrigin}/login`);
      let status: "SENT" | "FAILED" = "FAILED";
      let lastError: string | null = "Afsendelse kunne ikke gennemføres.";
      let sentAt: Date | null = null;
      try {
        if (await mailer.sendMail({ to: link.student.email, subject, text })) {
          status = "SENT";
          lastError = null;
          sentAt = new Date();
        }
      } catch (error) {
        app.log.error(error, "Kunne ikke gensende invitationsmail.");
      }
      return prisma.teachingRelationship.update({
        where: { id: link.id },
        data: {
          invitationEmailStatus: status,
          invitationEmailAttempts: { increment: 1 },
          invitationEmailLastError: lastError,
          invitationEmailSentAt: sentAt,
        },
        include: {
          teacher: { select: { id: true, displayName: true, email: true } },
          student: { select: { id: true, displayName: true, email: true } },
        },
      });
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

  // Profilen er elevens permanente læringsprofil (ADR 0007): den oprettes
  // én gang pr. elev og overlever underviserskift.
  const ensureProgressionProfile = async (studentId: string) => {
    const [current, target] = await Promise.all([
      prisma.pianoLevel.findUnique({ where: { number: 1 } }),
      prisma.pianoLevel.findUnique({ where: { number: 2 } }),
    ]);
    if (!current || !target) return null;
    return prisma.studentLevelProfile.upsert({
      where: { studentId },
      update: {},
      create: { studentId, currentLevelId: current.id, targetLevelId: target.id },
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
      const profile = await ensureProgressionProfile(link.studentId);
      // Den nye underviser beder samtidig om adgang til elevens historik;
      // eleven godkender anmodningen separat (ADR 0007).
      await prisma.accessGrant.upsert({
        where: { studentId_teacherId: { studentId: link.studentId, teacherId: link.teacherId } },
        update: {},
        create: { studentId: link.studentId, teacherId: link.teacherId },
      });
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
        where: { studentId: relationship.studentId },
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
        where: { studentId: relationship.studentId },
        update: { targetLevelId: targetLevel.id },
        create: { studentId: relationship.studentId, currentLevelId: currentLevel.id, targetLevelId: targetLevel.id },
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
}
