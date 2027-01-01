import { createMistralAdapter } from "./mistral.js";
import { createBridgeClient } from "./bridge-client.js";
import { createMusePipelineEngine } from "./muse-pipeline.js";
import { runLoop } from "./worker.js";
import { startWorkerHealthServer } from "./health.js";

const bridgeUrl = process.env.MUSE_BRIDGE_URL;
const bridgeApiKey = process.env.MUSE_BRIDGE_API_KEY;
const mistralApiKey = process.env.MISTRAL_API_KEY;
const transkunRuntimeUrl = process.env.TRANSKUN_RUNTIME_URL;
const pm2sRuntimeUrl = process.env.PM2S_RUNTIME_URL;
const runtimeApiKey = process.env.PIL_RUNTIME_API_KEY;
const model = process.env.MISTRAL_MODEL;
const intervalMs = Number(process.env.MUSE_WORKER_INTERVAL_MS ?? 5000);
const museTimeoutMs = Number(process.env.MUSE_RUNTIME_TIMEOUT_MS ?? 900000);
const bridgeTimeoutMs = Number(process.env.MUSE_BRIDGE_TIMEOUT_MS ?? 30000);
const mistralTimeoutMs = Number(process.env.MISTRAL_TIMEOUT_MS ?? 60000);
const concurrency = Number(process.env.MUSE_WORKER_CONCURRENCY ?? 1);

if (!bridgeUrl || !bridgeApiKey) {
  console.error("MUSE_BRIDGE_URL og MUSE_BRIDGE_API_KEY skal være sat.");
  process.exit(1);
}
if (!transkunRuntimeUrl || !pm2sRuntimeUrl || !runtimeApiKey) {
  console.error("TRANSKUN_RUNTIME_URL, PM2S_RUNTIME_URL og PIL_RUNTIME_API_KEY skal være sat.");
  process.exit(1);
}
if (!Number.isSafeInteger(intervalMs) || intervalMs < 250 ||
    !Number.isSafeInteger(museTimeoutMs) || museTimeoutMs < 1000 ||
    !Number.isSafeInteger(bridgeTimeoutMs) || bridgeTimeoutMs < 1000 ||
    !Number.isSafeInteger(mistralTimeoutMs) || mistralTimeoutMs < 1000 ||
    !Number.isSafeInteger(concurrency) || concurrency < 1 || concurrency > 4) {
  console.error("Muse worker interval eller timeout er ugyldig.");
  process.exit(1);
}
if (mistralApiKey && !model) {
  console.error("MISTRAL_MODEL skal være sat eksplicit, når MISTRAL_API_KEY er sat.");
  process.exit(1);
}

const adapter = mistralApiKey && model ? createMistralAdapter({ apiKey: mistralApiKey, model, timeoutMs: mistralTimeoutMs }) : null;
const bridge = createBridgeClient({ baseUrl: bridgeUrl, apiKey: bridgeApiKey, timeoutMs: bridgeTimeoutMs });
const muse = createMusePipelineEngine({ transkunUrl: transkunRuntimeUrl, pm2sUrl: pm2sRuntimeUrl, runtimeApiKey, timeoutMs: museTimeoutMs });

console.log(`PIL Muse-worker kører mod ${bridgeUrl} med Transkun ${transkunRuntimeUrl}, PM2S ${pm2sRuntimeUrl} og model ${adapter?.model ?? "disabled (no key)"}.`);
const controller = new AbortController();
const healthStartedAt = Date.now();
let cycleStartedAt: number | null = null;
let lastSuccessfulCycleAt: number | null = null;
const healthServer = startWorkerHealthServer({
  service: "pil-muse-worker",
  port: Number(process.env.WORKER_HEALTH_PORT ?? 8080),
  isHealthy: () => {
    if (cycleStartedAt !== null) return Date.now() - cycleStartedAt <= museTimeoutMs + 60_000;
    if (lastSuccessfulCycleAt !== null) return Date.now() - lastSuccessfulCycleAt <= Math.max(60_000, intervalMs * 12);
    return Date.now() - healthStartedAt <= 60_000;
  },
});
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => {
    console.log(`Modtog ${signal} – afbryder igangværende kald og stopper worker.`);
    controller.abort();
  });
}
try {
  await runLoop(
    { bridge, adapter, muse, log: (message) => console.log(message), signal: controller.signal, concurrency },
    intervalMs,
    {
      onCycleStart: () => { cycleStartedAt = Date.now(); },
      onCycleComplete: () => { lastSuccessfulCycleAt = Date.now(); cycleStartedAt = null; },
      onCycleError: () => { cycleStartedAt = null; },
    },
  );
} finally {
  await new Promise<void>((resolve, reject) => healthServer.close((error) => error ? reject(error) : resolve()));
}
console.log("PIL Muse-worker er stoppet.");
