import { createServer } from "node:http";
import { log } from "node:console";
import process from "node:process";

const mode = process.argv[2];
if (mode !== "transkun" && mode !== "pm2s") throw new Error("mode must be transkun or pm2s");
const apiKey = process.env.PIL_RUNTIME_API_KEY;
if (!apiKey) throw new Error("PIL_RUNTIME_API_KEY is required");
let requests = 0;

const server = createServer(async (request, response) => {
  const send = (status, value) => {
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(value));
  };
  if (request.url === "/healthz" && request.method === "GET") return send(200, { status: "ok" });
  if (request.url === "/metrics" && request.method === "GET") return send(200, { requests });
  if (request.headers["x-api-key"] !== apiKey) return send(401, { error: "unauthorized" });
  if (mode === "transkun" && request.url === "/v1/transcribe" && request.method === "POST") {
    for await (const _chunk of request) { /* consume multipart audio */ }
    requests += 1;
    log("compose-e2e transkun request accepted");
    return send(200, {
      schema: "pil.transkun-performance-midi",
      version: 1,
      timeUnit: "seconds",
      events: [
        { eventId: "compose-e2e-event-1", instrumentIndex: 0, pitch: 60, velocity: 80, startSeconds: 0.1, endSeconds: 0.4 },
        { eventId: "compose-e2e-event-2", instrumentIndex: 0, pitch: 62, velocity: 80, startSeconds: 0.6, endSeconds: 0.9 }
      ]
    });
  }
  if (mode === "pm2s" && request.url === "/v1/context" && request.method === "POST") {
    let body = "";
    for await (const chunk of request) body += chunk;
    const input = JSON.parse(body);
    requests += 1;
    log("compose-e2e pm2s request accepted");
    return send(200, {
      schema: "pil.pm2s-performance-context",
      version: 1,
      events: input.events,
      beatGrid: { status: "AVAILABLE", beatTimesSeconds: [0, 0.5, 1, 1.5, 2] }
    });
  }
  return send(404, { error: "not found" });
});

server.listen(8000, "0.0.0.0", () => log(`compose-e2e ${mode} fixture listening on 8000`));
