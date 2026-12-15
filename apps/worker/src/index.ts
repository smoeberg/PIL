import { createMistralAdapter } from "./mistral.js";
import { createBridgeClient } from "./bridge-client.js";
import { runLoop } from "./worker.js";

const bridgeUrl = process.env.MUSE_BRIDGE_URL;
const bridgeApiKey = process.env.MUSE_BRIDGE_API_KEY;
const mistralApiKey = process.env.MISTRAL_API_KEY;
const model = process.env.MISTRAL_MODEL;
const intervalMs = Number(process.env.MUSE_WORKER_INTERVAL_MS ?? 5000);

if (!bridgeUrl || !bridgeApiKey) {
  console.error("MUSE_BRIDGE_URL og MUSE_BRIDGE_API_KEY skal være sat.");
  process.exit(1);
}
if (!mistralApiKey) {
  console.error("MISTRAL_API_KEY skal være sat – workeren leverer ingen forslag uden den.");
  process.exit(1);
}

const adapter = createMistralAdapter({ apiKey: mistralApiKey, model });
const bridge = createBridgeClient({ baseUrl: bridgeUrl, apiKey: bridgeApiKey });

console.log(`PIL Muse-worker kører mod ${bridgeUrl} med model ${adapter.model}.`);
console.log(
  "Bemærk: Muse-motoren er ikke koblet på endnu – analysejobs markeres FAILED med en forklaring, indtil motoren er valgt (se docs/architecture/muse-integration.md).",
);
const controller = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    console.log(`Modtog ${signal} – færdiggør igangværende job og stopper.`);
    controller.abort();
  });
}
await runLoop(
  { bridge, adapter, log: (message) => console.log(message), signal: controller.signal },
  intervalMs,
);
console.log("PIL Muse-worker er stoppet.");
