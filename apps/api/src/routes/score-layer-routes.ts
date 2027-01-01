import type { FastifyInstance } from "fastify";
import type { PrismaClient } from "@pil/database";
import {
  SCORE_LAYER_CONTENT_SCHEMA,
  assertScoreLayerContentBase,
  assertScoreLayerProposalBase,
  parseScoreLayerContent,
  parseScoreLayerProposalChanges,
} from "@pil/database";
import { idParams, uuid } from "./shared.js";
import type { ScoreLayerContent, ScoreLayerProposalChanges } from "@pil/database";
import type { NormalizedNoteEvent } from "../musicxml.js";


const layerParams = {
  type: "object",
  required: ["id", "kind"],
  additionalProperties: false,
  properties: { id: uuid, kind: { enum: ["teacher", "student"] } },
} as const;

const revisionSchema = {
  params: layerParams,
  body: {
    type: "object",
    required: ["expectedRevision", "content"],
    additionalProperties: false,
    properties: {
      expectedRevision: { type: "integer", minimum: 1 },
      content: { type: "object" },
    },
  },
} as const;

const proposalSchema = {
  params: idParams,
  body: {
    type: "object",
    required: ["expectedRevision", "proposal"],
    additionalProperties: false,
    properties: {
      expectedRevision: { type: "integer", minimum: 1 },
      proposal: { type: "object" },
      reason: { type: "string", maxLength: 2000 },
    },
  },
} as const;

const decisionSchema = {
  params: {
    type: "object",
    required: ["id", "proposalId"],
    additionalProperties: false,
    properties: { id: uuid, proposalId: uuid },
  },
  body: {
    type: "object",
    required: ["decision"],
    additionalProperties: false,
    properties: { decision: { enum: ["accept", "reject"] } },
  },
} as const;

type LayerKind = "TEACHER" | "STUDENT";


function assertEventAnchors(
  value: ScoreLayerContent | ScoreLayerProposalChanges,
  events: NormalizedNoteEvent[],
): void {
  const entries = "entries" in value ? value.entries : value.changes;
  const eventsById = new Map(events.map((event) => [event.id, event]));
  for (const [index, entry] of entries.entries()) {
    const anchor = entry.type === "annotation" ? entry.anchor : entry.target;
    if (anchor.type !== "event") continue;
    const event = eventsById.get(anchor.eventId);
    if (!event || event.partId !== anchor.partId || event.measureId !== anchor.measureId ||
      event.staffId !== anchor.staffId || event.voiceId !== anchor.voiceId) {
      throw new Error(`Score event anchor at entry ${index} does not match an event in the immutable base score.`);
    }
  }
}

function parseContent(value: unknown, basePieceVersionId: string) {
  const content = parseScoreLayerContent(value);
  assertScoreLayerContentBase(content, basePieceVersionId);
  return content;
}

export function registerScoreLayerRoutes(app: FastifyInstance, deps: { prisma: PrismaClient }) {
  const { prisma } = deps;

  async function loadAssignment(id: string) {
    return prisma.assignment.findUnique({
      where: { id },
      include: { relationship: true },
    });
  }

  async function loadLayers(assignmentId: string) {
    return prisma.scoreLayer.findMany({
      where: { assignmentId },
      include: {
        revisions: {
          orderBy: { revision: "asc" },
          include: { createdBy: { select: { displayName: true } } },
        },
        proposals: {
          orderBy: { createdAt: "asc" },
          include: {
            createdBy: { select: { displayName: true } },
            decidedBy: { select: { displayName: true } },
          },
        },
      },
      orderBy: { kind: "asc" },
    });
  }

  app.get<{ Params: { id: string } }>(
    "/assignments/:id/score-layers",
    { preHandler: [app.authenticate], schema: { params: idParams } },
    async (request, reply) => {
      const assignment = await loadAssignment(request.params.id);
      if (!assignment) return reply.code(404).send({ error: "Assignment not found." });

      const relationship = assignment.relationship;
      const isStudent = relationship.studentId === request.user.sub;
      const isActiveTeacher = relationship.teacherId === request.user.sub && relationship.status === "ACTIVE";
      if (!isStudent && !isActiveTeacher) {
        const grant = await prisma.accessGrant.findFirst({
          where: { studentId: relationship.studentId, teacherId: request.user.sub, status: "GRANTED" },
        });
        if (!grant) return reply.code(403).send({ error: "You are not allowed to view these score layers." });
      }

      return {
        assignmentId: assignment.id,
        basePieceVersionId: assignment.pieceVersionId,
        layers: await loadLayers(assignment.id),
      };
    },
  );

  // A layer write always creates a new immutable revision. The expected revision
  // is a compare-and-swap guard; no caller can overwrite an earlier revision.
  app.post<{ Params: { id: string; kind: "teacher" | "student" }; Body: { expectedRevision: number; content: unknown } }>(
    "/assignments/:id/score-layers/:kind/revisions",
    { preHandler: [app.authenticate], schema: revisionSchema },
    async (request, reply) => {
      const assignment = await loadAssignment(request.params.id);
      if (!assignment) return reply.code(404).send({ error: "Assignment not found." });
      const isStudent = assignment.relationship.studentId === request.user.sub;
      const isTeacher = assignment.relationship.teacherId === request.user.sub && assignment.relationship.status === "ACTIVE";
      const kind: LayerKind = request.params.kind === "teacher" ? "TEACHER" : "STUDENT";
      if ((kind === "TEACHER" && !isTeacher) || (kind === "STUDENT" && !isStudent)) {
        return reply.code(403).send({ error: "Only the layer owner may edit this score layer." });
      }

      let content;
      try {
        content = parseContent(request.body.content, assignment.pieceVersionId);
        const structure = await prisma.musicStructure.findUnique({ where: { pieceVersionId: assignment.pieceVersionId } });
        assertEventAnchors(content, (structure?.events ?? []) as unknown as NormalizedNoteEvent[]);
      } catch (error) {
        return reply.code(400).send({ error: error instanceof Error ? error.message : "Invalid score-layer content." });
      }

      const layer = (await loadLayers(assignment.id)).find((item: any) => item.kind === kind);
      if (!layer) return reply.code(404).send({ error: "Score layer not found." });
      if (layer.currentRevision !== request.body.expectedRevision) {
        return reply.code(409).send({ error: "Score layer revision is stale. Reload before editing." });
      }

      const parentRevision = layer.revisions.find(
        (item: any) => item.revision === request.body.expectedRevision,
      );
      if (!parentRevision) {
        return reply.code(409).send({ error: "The expected score layer revision is unavailable. Reload before editing." });
      }

      const nextRevision = request.body.expectedRevision + 1;
      const writeResult = await prisma.$transaction(async (tx) => {
        if (kind === "TEACHER") {
          // Serialize teacher edits with relationship termination. The
          // preliminary authorization above is only a fast failure; the
          // decision must be repeated while holding the relationship lock.
          const locked = await tx.$queryRaw<Array<{ id: string; teacherId: string; status: string }>>`SELECT "id", "teacherId", "status" FROM "TeachingRelationship" WHERE "id" = ${assignment.relationshipId}::uuid FOR UPDATE`;
          const relationship = locked[0];
          if (!relationship) return { kind: "relationship-missing" as const };
          if (relationship.teacherId !== request.user.sub) return { kind: "relationship-forbidden" as const };
          if (relationship.status !== "ACTIVE") return { kind: "relationship-inactive" as const };
        } else {
          // Account deletion locks every relationship for the user before
          // deleting student score layers. Keep the same relationship-first
          // lock order, but do not require ACTIVE: students retain edit rights
          // after a teaching relationship has ended.
          const locked = await tx.$queryRaw<Array<{ studentId: string }>>`SELECT "studentId" FROM "TeachingRelationship" WHERE "id" = ${assignment.relationshipId}::uuid FOR UPDATE`;
          if (!locked.length || locked[0].studentId !== request.user.sub) {
            return { kind: "layer-missing" as const };
          }
          const current = await tx.$queryRaw<Array<{ id: string; currentRevision: number }>>`SELECT "id", "currentRevision" FROM "ScoreLayer" WHERE "id" = ${layer.id}::uuid FOR UPDATE`;
          if (!current.length) return { kind: "layer-missing" as const };
          if (current[0].currentRevision !== request.body.expectedRevision) return { kind: "stale" as const };
        }

        const changed = await tx.scoreLayer.updateMany({
          where: { id: layer.id, currentRevision: request.body.expectedRevision },
          data: { currentRevision: nextRevision },
        });
        if (changed.count !== 1) return { kind: "stale" as const };
        const revision = await tx.scoreLayerRevision.create({
          data: {
            layerId: layer.id,
            revision: nextRevision,
            content,
            createdById: request.user.sub,
            parentRevisionId: parentRevision.id,
          },
        });
        return { kind: "created" as const, revision };
      });
      if (writeResult.kind === "layer-missing") {
        return reply.code(404).send({ error: "Score layer not found." });
      }
      if (writeResult.kind === "relationship-forbidden") {
        return reply.code(403).send({ error: "Only the assigned teacher may edit this score layer." });
      }
      if (writeResult.kind === "relationship-missing" || writeResult.kind === "relationship-inactive") {
        return reply.code(409).send({ error: "Teaching relationship is no longer active." });
      }
      if (writeResult.kind === "stale") {
        return reply.code(409).send({ error: "Score layer changed concurrently. Reload before editing." });
      }
      return reply.code(201).send(writeResult.revision);
    },
  );

  // Teacher proposals are pinned to one exact student revision and one existing
  // correction. They do not alter the active student layer.
  app.post<{ Params: { id: string }; Body: { expectedRevision: number; proposal: unknown; reason?: string } }>(
    "/assignments/:id/score-layers/student/proposals",
    { preHandler: [app.authenticate], schema: proposalSchema },
    async (request, reply) => {
      const assignment = await loadAssignment(request.params.id);
      if (!assignment) return reply.code(404).send({ error: "Assignment not found." });
      if (assignment.relationship.teacherId !== request.user.sub || assignment.relationship.status !== "ACTIVE") {
        return reply.code(403).send({ error: "Only the active assignment teacher may propose a student correction." });
      }
      const layer = (await loadLayers(assignment.id)).find((item: any) => item.kind === "STUDENT");
      if (!layer) return reply.code(404).send({ error: "Student score layer not found." });
      if (layer.currentRevision !== request.body.expectedRevision) {
        return reply.code(409).send({ error: "Student score layer revision is stale. Reload before proposing." });
      }

      let proposal;
      try {
        proposal = parseScoreLayerProposalChanges(request.body.proposal);
        assertScoreLayerProposalBase(proposal, assignment.pieceVersionId);
        const structure = await prisma.musicStructure.findUnique({ where: { pieceVersionId: assignment.pieceVersionId } });
        assertEventAnchors(proposal, (structure?.events ?? []) as unknown as NormalizedNoteEvent[]);
      } catch (error) {
        return reply.code(400).send({ error: error instanceof Error ? error.message : "Invalid proposal." });
      }
      const targetRevision = layer.revisions.find((item: any) => item.revision === request.body.expectedRevision);
      const target = targetRevision && (targetRevision.content as any).entries?.find((entry: any) => entry.id === proposal.targetEntryId);
      if (!target || target.type !== "correction") {
        return reply.code(400).send({ error: "A proposal must target an existing student correction in the selected revision." });
      }

      const createResult = await prisma.$transaction(async (tx) => {
        // Use the same relationship-first lock order as assignment creation.
        // This serializes proposal creation with the relationship end route.
        const locked = await tx.$queryRaw<Array<{ id: string; teacherId: string; status: string }>>`SELECT "id", "teacherId", "status" FROM "TeachingRelationship" WHERE "id" = ${assignment.relationshipId}::uuid FOR UPDATE`;
        const relationship = locked[0];
        if (!relationship) return { kind: "relationship-missing" as const };
        if (relationship.teacherId !== request.user.sub) return { kind: "relationship-forbidden" as const };
        if (relationship.status !== "ACTIVE") return { kind: "relationship-inactive" as const };

        // Pin the proposal only if the selected student revision is still
        // current. FOR UPDATE serializes this check with student revision CAS.
        const current = await tx.$queryRaw<Array<{ id: string; currentRevision: number }>>`SELECT "id", "currentRevision" FROM "ScoreLayer" WHERE "id" = ${layer.id}::uuid AND "currentRevision" = ${request.body.expectedRevision} FOR UPDATE`;
        if (!current.length) return { kind: "stale" as const };

        const created = await tx.scoreLayerProposal.create({
          data: {
            layerId: layer.id,
            targetRevisionId: targetRevision.id,
            changes: proposal,
            reason: request.body.reason,
            createdById: request.user.sub,
          },
        });
        return { kind: "created" as const, proposal: created };
      });
      if (createResult.kind === "relationship-forbidden") {
        return reply.code(403).send({ error: "Only the assigned teacher may propose a student correction." });
      }
      if (createResult.kind === "relationship-missing" || createResult.kind === "relationship-inactive") {
        return reply.code(409).send({ error: "Teaching relationship is no longer active." });
      }
      if (createResult.kind === "stale") {
        return reply.code(409).send({ error: "Student score layer revision is stale. Reload before proposing." });
      }
      return reply.code(201).send(createResult.proposal);
    },
  );

  // Only the student decides. Acceptance replaces the targeted correction in a
  // new revision; rejection records a decision without changing student content.
  app.post<{ Params: { id: string; proposalId: string }; Body: { decision: "accept" | "reject" } }>(
    "/assignments/:id/score-layers/student/proposals/:proposalId/decision",
    { preHandler: [app.authenticate], schema: decisionSchema },
    async (request, reply) => {
      const assignment = await loadAssignment(request.params.id);
      if (!assignment) return reply.code(404).send({ error: "Assignment not found." });
      if (assignment.relationship.studentId !== request.user.sub) {
        return reply.code(403).send({ error: "Only the student may decide a teacher proposal." });
      }
      const layer = (await loadLayers(assignment.id)).find((item: any) => item.kind === "STUDENT");
      const proposal = layer?.proposals.find((item: any) => item.id === request.params.proposalId);
      if (!layer || !proposal) return reply.code(404).send({ error: "Proposal not found." });
      if (proposal.status !== "PENDING") return reply.code(409).send({ error: "Proposal has already been decided." });

      const targetRevision = layer.revisions.find((item: any) => item.id === proposal.targetRevisionId);
      if (!targetRevision || targetRevision.revision !== layer.currentRevision) {
        const expired = await prisma.scoreLayerProposal.updateMany({
          where: { id: proposal.id, status: "PENDING" },
          data: { status: "EXPIRED", decidedById: request.user.sub, decidedAt: new Date() },
        });
        if (expired.count !== 1) {
          return reply.code(409).send({ error: "Proposal has already been decided." });
        }
        return reply.code(409).send({ error: "Proposal is stale because the student score layer has changed. The proposal was expired." });
      }

      if (request.body.decision === "reject") {
        const rejected = await prisma.$transaction(async (tx) => {
          // Account deletion locks the relationship before deleting student
          // layers and their proposals. Use that same first lock so a decision
          // either commits before deletion or observes the deleted proposal.
          const locked = await tx.$queryRaw<Array<{ studentId: string }>>`SELECT "studentId" FROM "TeachingRelationship" WHERE "id" = ${assignment.relationshipId}::uuid FOR UPDATE`;
          if (!locked.length || locked[0].studentId !== request.user.sub) {
            return { kind: "not-found" as const };
          }
          const currentProposal = await tx.scoreLayerProposal.findUnique({ where: { id: proposal.id } });
          const currentLayer = await tx.scoreLayer.findUnique({ where: { id: layer.id } });
          if (!currentProposal || !currentLayer) return { kind: "not-found" as const };
          if (currentProposal.status !== "PENDING") return { kind: "already-decided" as const };

          const claimed = await tx.scoreLayerProposal.updateMany({
            where: { id: proposal.id, status: "PENDING" },
            data: { status: "REJECTED", decidedById: request.user.sub, decidedAt: new Date() },
          });
          if (claimed.count !== 1) return { kind: "already-decided" as const };

          // Check the pinned revision while holding the relationship lock.
          const unchanged = await tx.scoreLayer.updateMany({
            where: { id: layer.id, currentRevision: targetRevision.revision },
            data: { currentRevision: targetRevision.revision },
          });
          if (unchanged.count !== 1) {
            const expired = await tx.scoreLayerProposal.update({
              where: { id: proposal.id },
              data: { status: "EXPIRED" },
            });
            return { kind: "stale" as const, proposal: expired };
          }
          const decidedProposal = await tx.scoreLayerProposal.findUnique({ where: { id: proposal.id } });
          return { kind: "rejected" as const, proposal: decidedProposal };
        });
        if (rejected.kind === "not-found") {
          return reply.code(404).send({ error: "Proposal not found." });
        }
        if (rejected.kind === "already-decided") {
          return reply.code(409).send({ error: "Proposal has already been decided." });
        }
        if (rejected.kind === "stale") {
          return reply.code(409).send({ error: "Proposal is stale because the student score layer has changed. The proposal was expired." });
        }
        return { proposal: rejected.proposal, revision: null };
      }

      let proposalChanges;
      let currentContent;
      try {
        proposalChanges = parseScoreLayerProposalChanges(proposal.changes);
        assertScoreLayerProposalBase(proposalChanges, assignment.pieceVersionId);
        const structure = await prisma.musicStructure.findUnique({ where: { pieceVersionId: assignment.pieceVersionId } });
        assertEventAnchors(proposalChanges, (structure?.events ?? []) as unknown as NormalizedNoteEvent[]);
        currentContent = parseContent(targetRevision.content, assignment.pieceVersionId);
        assertEventAnchors(currentContent, (structure?.events ?? []) as unknown as NormalizedNoteEvent[]);
      } catch (error) {
        return reply.code(409).send({ error: error instanceof Error ? error.message : "Proposal can no longer be applied." });
      }
      const target = currentContent.entries.find((entry) => entry.id === proposalChanges.targetEntryId);
      if (!target || target.type !== "correction") {
        return reply.code(409).send({ error: "The targeted student correction no longer exists." });
      }
      const nextContent = {
        schema: SCORE_LAYER_CONTENT_SCHEMA,
        version: 1,
        entries: currentContent.entries.flatMap((entry) =>
          entry.id === proposalChanges.targetEntryId ? proposalChanges.changes : [entry],
        ),
      };
      // Validate the resulting complete layer and preserve unique entry IDs.
      let validatedContent;
      try {
        validatedContent = parseContent(nextContent, assignment.pieceVersionId);
      } catch (error) {
        return reply.code(400).send({ error: error instanceof Error ? error.message : "Invalid resulting score layer." });
      }

      const nextRevision = layer.currentRevision + 1;
      let accepted;
      try {
        accepted = await prisma.$transaction(async (tx) => {
          // Match account deletion's relationship-first lock order. Deletion
          // removes student layers and proposals after taking this same lock.
          const locked = await tx.$queryRaw<Array<{ studentId: string }>>`SELECT "studentId" FROM "TeachingRelationship" WHERE "id" = ${assignment.relationshipId}::uuid FOR UPDATE`;
          if (!locked.length || locked[0].studentId !== request.user.sub) {
            throw new Error("SCORE_PROPOSAL_NOT_FOUND");
          }
          const currentProposal = await tx.scoreLayerProposal.findUnique({ where: { id: proposal.id } });
          const currentLayer = await tx.scoreLayer.findUnique({ where: { id: layer.id } });
          if (!currentProposal || !currentLayer) throw new Error("SCORE_PROPOSAL_NOT_FOUND");
          if (currentProposal.status !== "PENDING") throw new Error("SCORE_PROPOSAL_ALREADY_DECIDED");

          // Claim only after the account-deletion lock and fresh existence check.
          const claimed = await tx.scoreLayerProposal.updateMany({
            where: { id: proposal.id, status: "PENDING" },
            data: {
              status: "ACCEPTED",
              decidedById: request.user.sub,
              decidedAt: new Date(),
            },
          });
          if (claimed.count !== 1) throw new Error("SCORE_PROPOSAL_ALREADY_DECIDED");

          const changed = await tx.scoreLayer.updateMany({
            where: { id: layer.id, currentRevision: layer.currentRevision },
            data: { currentRevision: nextRevision },
          });
          if (changed.count !== 1) throw new Error("SCORE_LAYER_CHANGED_CONCURRENTLY");

          const revision = await tx.scoreLayerRevision.create({
            data: {
              layerId: layer.id,
              revision: nextRevision,
              content: validatedContent,
              createdById: request.user.sub,
              parentRevisionId: targetRevision.id,
            },
          });
          const decided = await tx.scoreLayerProposal.update({
            where: { id: proposal.id },
            data: { acceptedRevisionId: revision.id },
          });
          return { proposal: decided, revision };
        });
      } catch (error) {
        if (error instanceof Error && error.message === "SCORE_PROPOSAL_NOT_FOUND") {
          return reply.code(404).send({ error: "Proposal not found." });
        }
        if (error instanceof Error && error.message === "SCORE_PROPOSAL_ALREADY_DECIDED") {
          return reply.code(409).send({ error: "Proposal has already been decided." });
        }
        if (error instanceof Error && error.message === "SCORE_LAYER_CHANGED_CONCURRENTLY") {
          return reply.code(409).send({ error: "Student score layer changed concurrently. Reload before deciding." });
        }
        throw error;
      }
      return accepted;
    },
  );
}
