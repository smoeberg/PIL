import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Prisma, PrismaClient } from "@pil/database";
import { idParams } from "./shared.js";

const goalStatuses = ["ACTIVE", "COMPLETED"] as const;
const weekDays = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
type GoalStatus = (typeof goalStatuses)[number];
type WeekDay = (typeof weekDays)[number];

const goalFields = {
  title: { type: "string", minLength: 1, maxLength: 200 },
  description: { type: ["string", "null"], maxLength: 2000 },
  targetDate: { type: ["string", "null"], format: "date" },
  status: { type: "string", enum: goalStatuses },
} as const;

const createGoalSchema = {
  body: {
    type: "object",
    required: ["title"],
    additionalProperties: false,
    properties: goalFields,
  },
} as const;

const updateGoalSchema = {
  body: {
    type: "object",
    minProperties: 1,
    additionalProperties: false,
    properties: goalFields,
  },
} as const;

const preferenceSchema = {
  body: {
    type: "object",
    required: ["minutesPerWeek", "preferredDays"],
    additionalProperties: false,
    properties: {
      minutesPerWeek: { type: "integer", minimum: 1, maximum: 1000 },
      preferredDays: {
        type: "array",
        maxItems: 7,
        uniqueItems: true,
        items: { type: "string", enum: weekDays },
      },
    },
  },
} as const;

function cleanDescription(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function cleanTargetDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  return value ? new Date(value) : null;
}

function preferenceResponse(preference: { minutesPerWeek: number; preferredDays: Prisma.JsonValue } | null) {
  if (!preference) return null;
  const days = Array.isArray(preference.preferredDays)
    ? preference.preferredDays.filter((day): day is WeekDay => typeof day === "string" && weekDays.includes(day as WeekDay))
    : [];
  return { minutesPerWeek: preference.minutesPerWeek, preferredDays: days };
}

export function registerPersonalSettingsRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  const requireStudent = async (request: FastifyRequest, reply: FastifyReply) => {
    const user = await prisma.user.findUnique({
      where: { id: request.user.sub },
      select: { role: true, status: true },
    });
    if (!user || user.status !== "ACTIVE") {
      await reply.code(401).send({ error: "Inactive account." });
      return false;
    }
    if (user.role !== "STUDENT") {
      await reply.code(403).send({ error: "Only student accounts can change personal learning settings." });
      return false;
    }
    return true;
  };

  app.get("/me/personal-goals", { preHandler: [app.authenticate] }, async (request, reply) => {
    if (!await requireStudent(request, reply)) return;
    const goals = await prisma.studentPersonalGoal.findMany({
      where: { studentId: request.user.sub },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    });
    return { goals };
  });

  app.post("/me/personal-goals", { preHandler: [app.authenticate], schema: createGoalSchema }, async (request, reply) => {
    if (!await requireStudent(request, reply)) return;
    const body = request.body as { title: string; description?: string | null; targetDate?: string | null; status?: GoalStatus };
    const title = body.title.trim();
    if (!title) return reply.code(400).send({ error: "Målet må ikke være tomt." });
    const goal = await prisma.$transaction(async (tx) => {
      const created = await tx.studentPersonalGoal.create({
        data: {
          studentId: request.user.sub,
          title,
          description: cleanDescription(body.description),
          targetDate: cleanTargetDate(body.targetDate) ?? null,
          status: body.status ?? "ACTIVE",
        },
      });
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "student.personal_goal.created",
          resource: "StudentPersonalGoal",
          resourceId: created.id,
          metadata: { changedFields: ["title", "description", "targetDate", "status"] },
        },
      });
      return created;
    });
    return reply.code(201).send({ goal });
  });

  app.patch<{ Params: { id: string } }>("/me/personal-goals/:id", {
    preHandler: [app.authenticate],
    schema: { params: idParams, ...updateGoalSchema },
  }, async (request, reply) => {
    if (!await requireStudent(request, reply)) return;
    const body = request.body as { title?: string; description?: string | null; targetDate?: string | null; status?: GoalStatus };
    const data: Prisma.StudentPersonalGoalUpdateInput = {};
    const changedFields: string[] = [];
    if (body.title !== undefined) {
      const title = body.title.trim();
      if (!title) return reply.code(400).send({ error: "Målet må ikke være tomt." });
      data.title = title;
      changedFields.push("title");
    }
    if (body.description !== undefined) {
      data.description = cleanDescription(body.description);
      changedFields.push("description");
    }
    if (body.targetDate !== undefined) {
      data.targetDate = cleanTargetDate(body.targetDate);
      changedFields.push("targetDate");
    }
    if (body.status !== undefined) {
      data.status = body.status;
      changedFields.push("status");
    }
    const existing = await prisma.studentPersonalGoal.findFirst({
      where: { id: request.params.id, studentId: request.user.sub },
      select: { id: true },
    });
    if (!existing) return reply.code(404).send({ error: "Målet blev ikke fundet." });
    const goal = await prisma.$transaction(async (tx) => {
      const updated = await tx.studentPersonalGoal.update({ where: { id: existing.id }, data });
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "student.personal_goal.updated",
          resource: "StudentPersonalGoal",
          resourceId: updated.id,
          metadata: { changedFields },
        },
      });
      return updated;
    });
    return { goal };
  });

  app.delete<{ Params: { id: string } }>("/me/personal-goals/:id", {
    preHandler: [app.authenticate],
    schema: { params: idParams },
  }, async (request, reply) => {
    if (!await requireStudent(request, reply)) return;
    const deleted = await prisma.$transaction(async (tx) => {
      const result = await tx.studentPersonalGoal.deleteMany({
        where: { id: request.params.id, studentId: request.user.sub },
      });
      if (result.count === 1) {
        await tx.auditEvent.create({
          data: {
            actorId: request.user.sub,
            action: "student.personal_goal.deleted",
            resource: "StudentPersonalGoal",
            resourceId: request.params.id,
            metadata: { changedFields: ["deleted"] },
          },
        });
      }
      return result.count;
    });
    if (deleted !== 1) return reply.code(404).send({ error: "Målet blev ikke fundet." });
    return reply.code(204).send();
  });

  app.get("/me/practice-preference", { preHandler: [app.authenticate] }, async (request, reply) => {
    if (!await requireStudent(request, reply)) return;
    const preference = await prisma.studentPracticePreference.findUnique({
      where: { studentId: request.user.sub },
    });
    return { preference: preferenceResponse(preference) };
  });

  app.put("/me/practice-preference", { preHandler: [app.authenticate], schema: preferenceSchema }, async (request, reply) => {
    if (!await requireStudent(request, reply)) return;
    const body = request.body as { minutesPerWeek: number; preferredDays: WeekDay[] };
    const preference = await prisma.$transaction(async (tx) => {
      const saved = await tx.studentPracticePreference.upsert({
        where: { studentId: request.user.sub },
        create: {
          studentId: request.user.sub,
          minutesPerWeek: body.minutesPerWeek,
          preferredDays: body.preferredDays,
        },
        update: {
          minutesPerWeek: body.minutesPerWeek,
          preferredDays: body.preferredDays,
        },
      });
      await tx.auditEvent.create({
        data: {
          actorId: request.user.sub,
          action: "student.practice_preference.updated",
          resource: "StudentPracticePreference",
          resourceId: request.user.sub,
          metadata: { changedFields: ["minutesPerWeek", "preferredDays"] },
        },
      });
      return saved;
    });
    return { preference: preferenceResponse(preference) };
  });

  app.delete("/me/practice-preference", { preHandler: [app.authenticate] }, async (request, reply) => {
    if (!await requireStudent(request, reply)) return;
    const deleted = await prisma.$transaction(async (tx) => {
      const result = await tx.studentPracticePreference.deleteMany({ where: { studentId: request.user.sub } });
      if (result.count === 1) {
        await tx.auditEvent.create({
          data: {
            actorId: request.user.sub,
            action: "student.practice_preference.deleted",
            resource: "StudentPracticePreference",
            resourceId: request.user.sub,
            metadata: { changedFields: ["deleted"] },
          },
        });
      }
      return result.count;
    });
    if (deleted !== 1) return reply.code(404).send({ error: "Der er ingen gemt øvepræference." });
    return reply.code(204).send();
  });
}
