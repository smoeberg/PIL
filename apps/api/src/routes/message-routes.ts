import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import { idParams, uuid } from "./shared.js";

type ThreadBody = { participantId: string };
type MessageBody = { body: string };

const threadSchema = {
  body: {
    type: "object",
    required: ["participantId"],
    additionalProperties: false,
    properties: { participantId: uuid },
  },
} as const;

const messageSchema = {
  params: idParams,
  body: {
    type: "object",
    required: ["body"],
    additionalProperties: false,
    properties: { body: { type: "string", minLength: 1, maxLength: 4000 } },
  },
} as const;

export function registerMessageRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const assertActiveRelationship = async (userId: string, participantId: string) => {
    const relationship = await prisma.teachingRelationship.findFirst({
      where: {
        status: "ACTIVE",
        OR: [
          { teacherId: userId, studentId: participantId },
          { teacherId: participantId, studentId: userId },
        ],
      },
    });
    return relationship;
  };

  app.get("/messages/threads", { preHandler: [app.authenticate] }, async (request) => {
    const threads = await prisma.messageThread.findMany({
      where: {
        OR: [{ teacherId: request.user.sub }, { studentId: request.user.sub }],
      },
      include: {
        teacher: { select: { id: true, displayName: true } },
        student: { select: { id: true, displayName: true } },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { id: true, senderId: true, body: true, readAt: true, createdAt: true },
        },
        _count: {
          select: {
            messages: {
              where: { senderId: { not: request.user.sub }, readAt: null },
            },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    return threads.map((thread) => ({
      id: thread.id,
      teacher: thread.teacher,
      student: thread.student,
      updatedAt: thread.updatedAt,
      lastMessage: thread.messages[0] ?? null,
      unreadCount: thread._count.messages,
    }));
  });

  app.post("/messages/threads", { preHandler: [app.authenticate], schema: threadSchema }, async (request, reply) => {
    const body = request.body as ThreadBody;
    if (body.participantId === request.user.sub) {
      return reply.code(400).send({ error: "You cannot start a conversation with yourself." });
    }

    const relationship = await assertActiveRelationship(request.user.sub, body.participantId);
    if (!relationship) {
      return reply.code(403).send({ error: "Messaging is only available between active teacher and student." });
    }

    const teacherId = relationship.teacherId;
    const studentId = relationship.studentId;
    const thread = await prisma.messageThread.upsert({
      where: { teacherId_studentId: { teacherId, studentId } },
      create: { teacherId, studentId },
      update: {},
      include: {
        teacher: { select: { id: true, displayName: true } },
        student: { select: { id: true, displayName: true } },
      },
    });

    return reply.code(201).send(thread);
  });

  app.get<{ Params: { id: string } }>("/messages/threads/:id", {
    preHandler: [app.authenticate],
    schema: { params: idParams },
  }, async (request, reply) => {
    const thread = await prisma.messageThread.findUnique({
      where: { id: request.params.id },
      include: {
        teacher: { select: { id: true, displayName: true } },
        student: { select: { id: true, displayName: true } },
        messages: {
          orderBy: { createdAt: "asc" },
          select: { id: true, senderId: true, body: true, readAt: true, createdAt: true },
        },
      },
    });
    if (!thread) return reply.code(404).send({ error: "Conversation not found." });
    if (thread.teacherId !== request.user.sub && thread.studentId !== request.user.sub) {
      return reply.code(403).send({ error: "You are not part of this conversation." });
    }
    return thread;
  });

  app.post<{ Params: { id: string } }>("/messages/threads/:id/messages", {
    preHandler: [app.authenticate],
    schema: messageSchema,
  }, async (request, reply) => {
    const body = request.body as MessageBody;
    const trimmedBody = body.body.trim();
    if (!trimmedBody) {
      return reply.code(400).send({ error: "Message body cannot be empty." });
    }
    const thread = await prisma.messageThread.findUnique({
      where: { id: request.params.id },
      select: { id: true, teacherId: true, studentId: true },
    });
    if (!thread) return reply.code(404).send({ error: "Conversation not found." });
    if (thread.teacherId !== request.user.sub && thread.studentId !== request.user.sub) {
      return reply.code(403).send({ error: "You are not part of this conversation." });
    }

    const relationship = await assertActiveRelationship(thread.teacherId, thread.studentId);
    if (!relationship) {
      return reply.code(409).send({ error: "The teaching relationship is no longer active." });
    }

    const messageResult = await prisma.$transaction(async (tx) => {
      // Serialize message creation with relationship termination. The preliminary
      // relationship read above is only an authorization fast-path and may be stale.
      const lockedRelationships = await tx.$queryRaw<Array<{
        id: string;
        teacherId: string;
        studentId: string;
        status: string;
      }>>`SELECT "id", "teacherId", "studentId", "status"
         FROM "TeachingRelationship"
         WHERE "id" = ${relationship.id}::uuid
         FOR UPDATE`;
      const lockedRelationship = lockedRelationships[0];
      if (
        !lockedRelationship ||
        lockedRelationships.length !== 1 ||
        lockedRelationship.status !== "ACTIVE" ||
        lockedRelationship.teacherId !== thread.teacherId ||
        lockedRelationship.studentId !== thread.studentId
      ) {
        return { kind: "relationship-ended" as const };
      }

      const created = await tx.message.create({
        data: { threadId: thread.id, senderId: request.user.sub, body: trimmedBody },
        select: { id: true, senderId: true, body: true, readAt: true, createdAt: true },
      });
      await tx.messageThread.update({ where: { id: thread.id }, data: { updatedAt: new Date() } });
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "message.created",
          resource: "MessageThread",
          resourceId: thread.id,
        },
      });
      return { kind: "created" as const, message: created };
    });
    if (messageResult.kind === "relationship-ended") {
      return reply.code(409).send({ error: "The teaching relationship is no longer active; the message was not sent." });
    }
    return reply.code(201).send(messageResult.message);
  });

  app.post<{ Params: { id: string } }>("/messages/threads/:id/read", {
    preHandler: [app.authenticate],
    schema: { params: idParams },
  }, async (request, reply) => {
    const thread = await prisma.messageThread.findUnique({
      where: { id: request.params.id },
      select: { id: true, teacherId: true, studentId: true },
    });
    if (!thread) return reply.code(404).send({ error: "Conversation not found." });
    if (thread.teacherId !== request.user.sub && thread.studentId !== request.user.sub) {
      return reply.code(403).send({ error: "You are not part of this conversation." });
    }
    const result = await prisma.message.updateMany({
      where: {
        threadId: thread.id,
        senderId: { not: request.user.sub },
        readAt: null,
      },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  });
}
