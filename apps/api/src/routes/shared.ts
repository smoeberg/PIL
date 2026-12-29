// Fælles Fastify JSON-skemabrikker for routemodulerne.

import type { FastifyReply } from "fastify";

export const uuid = { type: "string", format: "uuid" } as const;

export const idParams = {
  type: "object",
  required: ["id"],
  additionalProperties: false,
  properties: { id: uuid },
} as const;

export const DEFAULT_PAGE_LIMIT = 50;
export const MAX_PAGE_LIMIT = 100;

export type ListPageCursor = { at: Date; id: string };

export function parseListPageParams(
  query: unknown,
  reply: FastifyReply,
): { limit: number; cursor: ListPageCursor | null } | null {
  const params = (query ?? {}) as { limit?: string; cursor?: string };
  const limit = params.limit === undefined ? DEFAULT_PAGE_LIMIT : Number(params.limit);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_PAGE_LIMIT) {
    reply.code(400).send({ error: `limit must be an integer between 1 and ${MAX_PAGE_LIMIT}.` });
    return null;
  }
  let cursor: ListPageCursor | null = null;
  if (params.cursor !== undefined) {
    try {
      const parsed = JSON.parse(Buffer.from(params.cursor, "base64url").toString("utf8")) as { at?: string; id?: string };
      const at = new Date(parsed.at ?? "");
      if (typeof parsed.id !== "string" || parsed.id.length === 0 || Number.isNaN(at.getTime())) {
        throw new Error("Invalid cursor payload.");
      }
      cursor = { at, id: parsed.id };
    } catch {
      reply.code(400).send({ error: "Invalid cursor." });
      return null;
    }
  }
  return { limit, cursor };
}

export function cursorPageWhere(cursor: ListPageCursor, field: "createdAt" | "startedAt"): Record<string, unknown> {
  if (!cursor) return {};
  return {
    OR: [
      { [field]: { lt: cursor.at } },
      { [field]: cursor.at, id: { lt: cursor.id } },
    ],
  };
}

export function encodeListCursor(id: string, at: Date): string {
  return Buffer.from(JSON.stringify({ at: at.toISOString(), id }), "utf8").toString("base64url");
}
