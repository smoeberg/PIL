import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import type { SourceStorage } from "../source-storage.js";
import { importMxl } from "../mxl-import.js";
import { parseMusicXml } from "../musicxml.js";
import { Prisma } from "@pil/database";

const createPieceSchema = {
  body: {
    type: "object",
    required: ["title"],
    additionalProperties: false,
    properties: {
      title: { type: "string", minLength: 1, maxLength: 200 },
      composer: { type: "string", minLength: 1, maxLength: 200 },
      sourceKind: { type: "string", enum: ["MANUAL", "MUSICXML", "PDF", "OTHER"] },
    },
  },
} as const;

export function registerPieceRoutes(
  app: FastifyInstance,
  deps: { prisma: PrismaClient; sourceStorage: SourceStorage },
) {
  const { prisma, sourceStorage } = deps;

  app.get(
    "/pieces",
    { preHandler: [app.authenticate] },
    async (request) => {
      const userId = request.user.sub;
      // Godkendte historikadgange udvider den aktive undervisers repertoire
      // med de godkendte elevers stykker (ADR 0007).
      const granted = await prisma.accessGrant.findMany({
        where: { teacherId: userId, status: "GRANTED" },
        select: { studentId: true },
      });
      const grantedIds = granted.map((row: { studentId: string }) => row.studentId);
      return prisma.piece.findMany({
        where: {
          OR: [
            { createdById: userId },
            {
              versions: {
                some: {
                  assignments: {
                    some: {
                      relationship: {
                        OR: [
                          // Kun en aktiv underviser ser stykker via relationen.
                          { teacherId: userId, status: "ACTIVE" },
                          // Elevens egen repertoirehistorik følger eleven (ADR 0007).
                          { studentId: userId },
                          ...(grantedIds.length ? [{ studentId: { in: grantedIds } }] : []),
                        ],
                      },
                    },
                  },
                },
              },
            },
          ],
        },
        include: { versions: { orderBy: { version: "asc" } } },
        orderBy: { createdAt: "asc" },
      });
    },
  );

  app.post(
    "/pieces",
    { preHandler: [app.authenticate], schema: createPieceSchema },
    async (request, reply) => {
      const body = request.body as { title: string; composer?: string; sourceKind?: string };

      const activeTeacherLink = await prisma.teachingRelationship.findFirst({
        where: { teacherId: request.user.sub, status: "ACTIVE" },
      });
      if (!activeTeacherLink) {
        return reply.code(403).send({ error: "Only active teachers can create pieces." });
      }

      const piece = await prisma.$transaction(async (tx) => {
        const created = await tx.piece.create({
          data: {
            title: body.title,
            composer: body.composer,
            createdById: request.user.sub,
          },
        });
        return tx.pieceVersion.create({
          data: {
            pieceId: created.id,
            version: 1,
            sourceKind: body.sourceKind ?? "MANUAL",
          },
          include: { piece: { include: { versions: { orderBy: { version: "asc" } } } } },
        });
      });

      reply.code(201);
      return piece.piece;
    },
  );

  const loadPieceVersionForUser = async (userId: string, pieceVersionId: string) => {
    const version = await prisma.pieceVersion.findUnique({
      where: { id: pieceVersionId },
      include: { piece: { select: { createdById: true } } },
    });
    if (!version) return null;
    if (version.piece.createdById === userId) return version;
    // Kun en aktiv underviser eller eleven selv læser noderne via relationen;
    // elevens egen historik følger eleven på tværs af afsluttede relationer (ADR 0007).
    const participant = await prisma.assignment.findFirst({
      where: {
        pieceVersionId,
        relationship: {
          OR: [{ teacherId: userId, status: "ACTIVE" }, { studentId: userId }],
        },
      },
      select: { id: true },
    });
    if (participant) return version;
    // En underviser med elevgodkendt historikadgang kan læse noderne (ADR 0007).
    const related = await prisma.assignment.findFirst({
      where: { pieceVersionId },
      select: { relationship: { select: { studentId: true } } },
    });
    if (related) {
      const grant = await prisma.accessGrant.findFirst({
        where: { studentId: related.relationship.studentId, teacherId: userId, status: "GRANTED" },
      });
      if (grant) return version;
    }
    return null;
  };

  app.post(
    "/piece-versions/:id/score",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const userId = request.user.sub;
      const version = await prisma.pieceVersion.findUnique({
        where: { id: (request.params as { id: string }).id },
        include: { piece: { select: { createdById: true } } },
      });
      if (!version) {
        return reply.code(404).send({ error: "Piece version not found." });
      }
      if (version.piece.createdById !== userId) {
        return reply.code(403).send({ error: "Only the piece's creator can upload a score." });
      }

      const bytes = request.body as Buffer;
      let uploadedStorageKey: string | null = null;
      try {
        const result = await prisma.$transaction(async (tx) => {
          // Serialize score uploads with assignment creation on the same base version.
          const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "PieceVersion" WHERE "id" = ${version.id}::uuid FOR UPDATE`;
          if (!locked.length) return { conflict: false, missing: true as const };
          if (await tx.assignment.count({ where: { pieceVersionId: version.id } })) {
            return { conflict: true as const };
          }

          const isZip = bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b;
          let structure;
          let stored;
          let sourceKind: "MXL" | "MUSICXML";
          let sourceRef: string | null = null;
          if (isZip) {
            const imported = await importMxl(bytes, "score.mxl", sourceStorage);
            structure = imported.structure;
            uploadedStorageKey = imported.storageKey;
            stored = { key: imported.storageKey, checksum: imported.checksum };
            sourceKind = "MXL";
            sourceRef = imported.rootfilePath;
          } else {
            const xml = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
            structure = parseMusicXml(xml);
            stored = await sourceStorage.put(bytes);
            uploadedStorageKey = stored.key;
            sourceKind = "MUSICXML";
          }

          await tx.sourceAsset.create({
            data: {
              pieceVersionId: version.id,
              kind: sourceKind,
              storageKey: stored.key,
              checksum: stored.checksum,
            },
          });
          const existing = await tx.musicStructure.findUnique({ where: { pieceVersionId: version.id } });
          await tx.musicStructure.upsert({
            where: { pieceVersionId: version.id },
            update: {
              version: (existing?.version ?? 1) + 1,
              measures: structure.measures as Prisma.InputJsonValue,
              events: structure.events as Prisma.InputJsonValue,
            },
            create: {
              pieceVersionId: version.id,
              measures: structure.measures as Prisma.InputJsonValue,
              events: structure.events as Prisma.InputJsonValue,
            },
          });
          await tx.pieceVersion.update({
            where: { id: version.id },
            data: { sourceKind, sourceRef, checksum: stored.checksum },
          });
          return { conflict: false as const, sourceKind, parts: structure.parts.length, measures: structure.measures.length };
        });
        if ("missing" in result) return reply.code(404).send({ error: "Piece version not found." });
        if (result.conflict) {
          return reply.code(409).send({ error: "Nodegrundlaget er låst, fordi det allerede bruges af en opgave. Opret en ny nodeversion for at ændre noderne." });
        }
        reply.code(201);
        return { sourceKind: result.sourceKind, parts: result.parts, measures: result.measures };
      } catch (error) {
        // Object storage is outside PostgreSQL's transaction boundary. If the
        // metadata transaction rolls back, compensate so the object is not orphaned.
        if (uploadedStorageKey) {
          try {
            await sourceStorage.remove(uploadedStorageKey);
          } catch (cleanupError) {
            request.log.error({ err: cleanupError, storageKey: uploadedStorageKey }, "Kunne ikke rydde op efter fejlet nodeupload.");
            await prisma.storageDeletionJob.upsert({
              where: { storageKey: uploadedStorageKey },
              create: { storageKey: uploadedStorageKey },
              update: { status: "PENDING", nextAttemptAt: new Date(), lockedBy: null, leaseUntil: null, completedAt: null },
            }).catch((queueError) => {
              request.log.error({ err: queueError, storageKey: uploadedStorageKey }, "Kunne ikke oprette holdbart slettejob for fejlet nodeupload.");
            });
          }
        }
        return reply.code(400).send({
          error: error instanceof Error ? error.message : "Kunne ikke læse noderne.",
        });
      }
    },
  );

  app.get(
    "/piece-versions/:id/score",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const version = await loadPieceVersionForUser(request.user.sub, (request.params as { id: string }).id);
      if (!version) {
        return reply.code(404).send({ error: "Piece version not found." });
      }
      const asset = await prisma.sourceAsset.findFirst({
        where: { pieceVersionId: version.id, storageKey: { not: null } },
        orderBy: { createdAt: "desc" },
      });
      if (!asset?.storageKey) {
        return reply.code(404).send({ error: "Der er ikke uploadet noder til denne nodeversion." });
      }
      const bytes = await sourceStorage.get(asset.storageKey);
      reply.header("content-type", asset.kind === "MXL" ? "application/zip" : "application/vnd.recordare.musicxml+xml");
      return bytes;
    },
  );

  app.get(
    "/piece-versions/:id/structure",
    { preHandler: [app.authenticate] },
    async (request, reply) => {
      const version = await loadPieceVersionForUser(request.user.sub, (request.params as { id: string }).id);
      if (!version) {
        return reply.code(404).send({ error: "Piece version not found." });
      }
      const structure = await prisma.musicStructure.findUnique({ where: { pieceVersionId: version.id } });
      if (!structure) {
        return reply.code(404).send({ error: "Der er ingen importeret nodestruktur for denne nodeversion." });
      }
      return { pieceVersionId: version.id, version: structure.version, measures: structure.measures, events: structure.events };
    },
  );
}
