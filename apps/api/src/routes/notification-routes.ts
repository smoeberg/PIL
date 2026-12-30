import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import { idParams } from "./shared.js";

type NotificationQuery = { unreadOnly?: boolean };

export function registerNotificationRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  app.get<{ Querystring: NotificationQuery }>("/notifications", {
    preHandler: [app.authenticate],
    schema: {
      querystring: {
        type: "object",
        additionalProperties: false,
        properties: { unreadOnly: { type: "boolean" } },
      },
    },
  }, async (request) => {
    const userId = request.user.sub;
    const where = {
      userId,
      ...(request.query.unreadOnly ? { readAt: null } : {}),
    };
    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          href: true,
          createdAt: true,
          readAt: true,
        },
      }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { notifications, unreadCount };
  });

  app.patch<{ Params: { id: string } }>("/notifications/:id/read", {
    preHandler: [app.authenticate],
    schema: { params: idParams },
  }, async (request) => {
    const result = await prisma.notification.updateMany({
      where: { id: request.params.id, userId: request.user.sub, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  });

  app.post("/notifications/read-all", {
    preHandler: [app.authenticate],
  }, async (request) => {
    const result = await prisma.notification.updateMany({
      where: { userId: request.user.sub, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  });
}
