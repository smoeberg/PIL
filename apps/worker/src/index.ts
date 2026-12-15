import { createMistralAdapter } from "./mistral.js";
import { createBridgeClient } from "./bridge-client.js";
import { createMuseHttpEngine } from "./muse-http-client.js";
import { runLoop } from "./worker.js";

const bridgeUrl = process.env.MUSE_BRIDGE_URL;
const bridgeApiKey = process.env.MUSE_BRIDGE_API_KEY;
const mistralApiKey = process.env.MISTRAL_API_KEY;
const museRuntimeUrl = process.env.MUSE_RUNTIME_URL;
const model = process.env.MISTRAL_MODEL;
const intervalMs = Number(process.env.MUSE_WORKER_INTERVAL_MS ?? 5000);
const museTimeoutMs = Number(process.env.MUSE_RUNTIME_TIMEOUT_MS ?? 900000);

if (!bridgeUrl || !bridgeApiKey) {
  console.error("MUSE_BRIDGE_URL og MUSE_BRIDGE_API_KEY skal være sat.");
  process.exit(1);
}
if (!mistralApiKey) {
  console.error("MISTRAL_API_KEY skal være sat – workeren leverer ingen forslag uden den.");
  process.exit(1);
}
if (!museRuntimeUrl) {
  console.error("MUSE_RUNTIME_URL skal pege på den isolerede Python Muse-runtime.");
  process.exit(1);
}
if (!Number.isSafeInteger(intervalMs) || intervalMs < 250 ||
    !Number.isSafeInteger(museTimeoutMs) || museTimeoutMs < 1000) {
  console.error("Muse worker interval eller runtime timeout er ugyldig.");
  process.exit(1);
}

const adapter = createMistralAdapter({ apiKey: mistralApiKey, model });
const bridge = createBridgeClient({ baseUrl: bridgeUrl, apiKey: bridgeApiKey });
const muse = createMuseHttpEngine({ baseUrl: museRuntimeUrl, timeoutMs: museTimeoutMs });

console.log(`PIL Muse-worker kører mod ${bridgeUrl} med runtime ${museRuntimeUrl} og model ${adapter.model}.`);
const controller = new AbortController();
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    console.log(`Modtog ${signal} – færdiggør igangværende job og stopper.`);
    controller.abort();
  });
}
await runLoop(
  { bridge, adapter, muse, log: (message) => console.log(message), signal: controller.signal },
  intervalMs,
);
console.log("PIL Muse-worker er stoppet.");
