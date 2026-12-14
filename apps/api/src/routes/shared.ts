// Fælles Fastify JSON-skemabrikker for routemodulerne.

export const uuid = { type: "string", format: "uuid" } as const;

export const idParams = {
  type: "object",
  required: ["id"],
  additionalProperties: false,
  properties: { id: uuid },
} as const;
