import { createServer, type Server } from "node:http";

export function startWorkerHealthServer(options: {
  service: string;
  port: number;
  isHealthy: () => boolean;
}): Server {
  const server = createServer((request, response) => {
    if (request.method !== "GET" || request.url !== "/healthz") {
      response.writeHead(404).end();
      return;
    }
    const healthy = options.isHealthy();
    response.writeHead(healthy ? 200 : 503, { "content-type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ status: healthy ? "ok" : "unavailable", service: options.service }));
  });
  server.listen(options.port, "0.0.0.0");
  return server;
}
