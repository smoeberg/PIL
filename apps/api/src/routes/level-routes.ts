import type { FastifyInstance } from "fastify";
import { frameworkDescription, type PrismaClient } from "@pil/database";

export function registerLevelRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  // Pils internal learning framework; not an official EPTA syllabus or certification.
  app.get("/levels", async () => {
    const levels = await prisma.pianoLevel.findMany({
      orderBy: { number: "asc" },
      include: { areas: { orderBy: { position: "asc" } } },
    });
    return {
      framework: "pil-eight-levels",
      description: frameworkDescription,
      levels: levels.map((level) => ({
        number: level.number,
        title: level.title,
        summary: level.description,
        focusAreas: level.areas.map((area) => area.title),
      })),
    };
  });

  app.get<{ Params: { level: string } }>("/levels/:level", async (request, reply) => {
    const number = Number(request.params.level);
    if (!Number.isInteger(number) || number < 1 || number > 8) {
      return reply.code(400).send({ error: "Level must be an integer from 1 to 8." });
    }
    const level = await prisma.pianoLevel.findUnique({
      where: { number },
      include: { areas: { orderBy: { position: "asc" } } },
    });
    if (!level) {
      return reply.code(404).send({ error: "Level not found." });
    }
    return {
      number: level.number,
      title: level.title,
      summary: level.description,
      focusAreas: level.areas.map((area) => area.title),
    };
  });
}
