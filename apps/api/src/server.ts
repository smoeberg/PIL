import "./env.js";
import { buildServer } from "./app.js";

const app = await buildServer();

try {
  await app.listen({ port: Number(process.env.API_PORT ?? 4000), host: "0.0.0.0" });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
