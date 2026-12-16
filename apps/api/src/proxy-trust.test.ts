import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "./app.js";
import { createFakePrisma } from "./fake-prisma.js";

test("untrusted X-Forwarded-For cannot change the client IP", async () => {
  const { prisma } = createFakePrisma();
  const app = await buildServer({ prisma, jwtSecret: "proxy-test-secret" });
  app.get("/__test/client-ip", async (request) => ({ ip: request.ip }));

  try {
    const response = await app.inject({
      method: "GET",
      url: "/__test/client-ip",
      remoteAddress: "192.0.2.20",
      headers: { "x-forwarded-for": "198.51.100.77" },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(response.json(), { ip: "192.0.2.20" });
  } finally {
    await app.close();
  }
});

test("only explicitly trusted proxy addresses may supply the client IP", async () => {
  const { prisma } = createFakePrisma();
  const app = await buildServer({
    prisma,
    jwtSecret: "proxy-test-secret",
    trustedProxies: ["10.0.0.2"],
  });
  app.get("/__test/client-ip", async (request) => ({ ip: request.ip }));

  try {
    const trusted = await app.inject({
      method: "GET",
      url: "/__test/client-ip",
      remoteAddress: "10.0.0.2",
      headers: { "x-forwarded-for": "198.51.100.77" },
    });
    assert.equal(trusted.statusCode, 200);
    assert.deepEqual(trusted.json(), { ip: "198.51.100.77" });

    const untrusted = await app.inject({
      method: "GET",
      url: "/__test/client-ip",
      remoteAddress: "10.0.0.3",
      headers: { "x-forwarded-for": "203.0.113.99" },
    });
    assert.equal(untrusted.statusCode, 200);
    assert.deepEqual(untrusted.json(), { ip: "10.0.0.3" });
  } finally {
    await app.close();
  }
});
