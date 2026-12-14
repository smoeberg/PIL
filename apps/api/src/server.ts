import "./env.js";
import { buildServer } from "./app.js";

const app = await buildServer();

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    app.log.info({ signal }, "Lukker serveren ned.");
    app
      .close()
      .then(() => process.exit(0))
      .catch((error) => {
        app.log.error(error);
        process.exit(1);
      });
  });
}

try {
  await app.listen({ port: Number(process.env.API_PORT ?? 4000), host: "0.0.0.0" });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
