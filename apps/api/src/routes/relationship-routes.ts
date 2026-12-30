import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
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

export function registerRelationshipRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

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

      const relationship = await prisma.$transaction(async (tx) => {
        const created = await tx.teachingRelationship.create({
          data: { teacherId: request.user.sub, studentId: student.id, status: "PENDING", invitationEmailStatus: "QUEUED" },
          include: {
            teacher: { select: { id: true, displayName: true, email: true } },
            student: { select: { id: true, displayName: true, email: true } },
          },
        });
        // Notifikationen oprettes i samme transaktion som invitationen og
        // adresseres udelukkende til den inviterede elevkonto.
        await tx.notification.create({
          data: {
            userId: created.studentId,
            type: "RELATIONSHIP_INVITATION",
            title: "Ny undervisningsinvitation",
            body: `${created.teacher.displayName ?? "En underviser"} har inviteret dig til et undervisningsforløb.`,
            href: "/student",
          },
        });
        const invitationTemplate = await tx.emailTemplate.findUnique({
          where: { key_locale: { key: "invitation", locale: "da-DK" } },
          select: { version: true },
        });
        await tx.invitationEmailOutbox.create({
          data: {
            relationshipId: created.id, status: "PENDING", nextAttemptAt: new Date(),
            templateVersion: invitationTemplate?.version ?? null,
          },
        });
        await tx.auditEvent.create({
          data: {
            actorId: request.user.sub,
            action: "relationship.invited",
            resource: "TeachingRelationship",
            resourceId: created.id,
          },
        });
        return created;
      });
      return reply.code(201).send(relationship);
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
      const outbox = await prisma.invitationEmailOutbox.findUnique({
        where: { relationshipId: link.id },
      });
      if (!outbox) return reply.code(409).send({ error: "Invitationen har ingen genafsendelig mailopgave." });
      if (outbox.status === "SENT") return reply.code(409).send({ error: "The invitation email has already been accepted by the mail server." });
      if (outbox.status === "PENDING" || outbox.status === "PROCESSING") {
        return reply.code(409).send({ error: "Invitationens e-mail er allerede i kø eller under behandling." });
      }
      const queued = await prisma.invitationEmailOutbox.updateMany({
        where: { id: outbox.id, status: "FAILED" },
        data: {
          status: "PENDING",
          nextAttemptAt: new Date(),
          leaseUntil: null,
          lockedBy: null,
          lastError: null,
        },
      });
      if (queued.count !== 1) return reply.code(409).send({ error: "Invitationens e-mailstatus blev ændret; prøv at opdatere siden." });
      return prisma.teachingRelationship.update({
        where: { id: link.id },
        data: {
          invitationEmailStatus: "QUEUED",
          invitationEmailLastError: null,
          invitationEmailSentAt: null,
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
    "/relationships/:id/decline",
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
      if (link.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the invited student can decline." });
      }
      if (link.status !== "PENDING") {
        return reply.code(409).send({ error: "This invitation is no longer pending." });
      }
      const transition = await prisma.teachingRelationship.updateMany({
        where: { id: link.id, studentId: request.user.sub, status: "PENDING" },
        data: { status: "DECLINED", endsAt: new Date() },
      });
      if (transition.count !== 1) {
        return reply.code(409).send({ error: "This invitation is no longer pending." });
      }
      const updated = await prisma.teachingRelationship.findUnique({
        where: { id: link.id },
        include: {
          teacher: { select: { id: true, displayName: true, email: true } },
          student: { select: { id: true, displayName: true, email: true } },
        },
      });
      if (!updated) return reply.code(404).send({ error: "Teaching relationship not found." });
      await prisma.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "relationship.declined",
          resource: "TeachingRelationship",
          resourceId: link.id,
        },
      });
      return updated;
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
      const endedAt = new Date();
      const updated = await prisma.$transaction(async (tx) => {
        const relationship = await tx.teachingRelationship.update({
          where: { id: link.id },
          data: { status, endsAt: endedAt },
          include: {
            teacher: { select: { id: true, displayName: true, email: true } },
            student: { select: { id: true, displayName: true, email: true } },
          },
        });
        // Fremtidige aftaler aflyses, men slettes ikke. Lektier og historik
        // forbliver knyttet til den oprindelige lærer-elev-relation.
        if (status === "ENDED") {
          await tx.scheduledLesson.updateMany({
            where: { relationshipId: link.id, status: "SCHEDULED", startsAt: { gt: endedAt } },
            data: { status: "CANCELLED" },
          });
        }
        return relationship;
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
