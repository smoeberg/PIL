import type { BridgeClient, BridgeObservationInput, BridgeScoreSnapshot } from "./bridge-client.js";
import type { MistralAdapter } from "./mistral.js";
import { isTemporaryFailure } from "./errors.js";

export type MuseObservation = {
  kind: string;
  anchor?: Record<string, unknown>;
  confidence?: number;
  payload?: Record<string, unknown>;
};

// Muse-motoren analyserer rå lyd og producerer de musikalske observationer,
// der er det eneste gyldige evidensgrundlag for et AI-forslag.
export type MuseEngine = {
  analyze(input: { audio: Buffer; scoreSnapshot: BridgeScoreSnapshot; signal?: AbortSignal }): Promise<MuseObservation[]>;
};

export type WorkerOptions = {
  bridge: BridgeClient;
  adapter: MistralAdapter | null;
  muse?: MuseEngine | null;
  log?: (message: string) => void;
  signal?: AbortSignal;
  heartbeatIntervalMs?: number;
  concurrency?: number;
};

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

export type RunOnceResult = {
  seen: number;
  completed: number;
  failed: number;
};

export async function runOnce(options: WorkerOptions): Promise<RunOnceResult> {
  const { bridge, adapter, log } = options;
  const jobs = await bridge.listPendingJobs(options.signal);
  let completed = 0;
  let failed = 0;

  const concurrency = Math.max(1, Math.min(4, Math.floor(options.concurrency ?? 1)));
  let nextJobIndex = 0;
  const processNext = async () => {
    for (;;) {
      if (options.signal?.aborted) return;
      const index = nextJobIndex++;
      if (index >= jobs.length) return;
      const job = jobs[index];
    let leaseToken: string;
    try {
      leaseToken = await bridge.claimJob(job.id, options.signal);
    } catch {
      continue;
    }
    let leaseLost = false;
    let heartbeatInFlight: Promise<void> | null = null;
    const heartbeatTimer = setInterval(() => {
      if (heartbeatInFlight || leaseLost || options.signal?.aborted) return;
      heartbeatInFlight = bridge.renewLease(job.id, leaseToken, options.signal)
        .catch(() => { leaseLost = true; })
        .finally(() => { heartbeatInFlight = null; });
    }, options.heartbeatIntervalMs ?? 10_000);
    const stopHeartbeat = async () => {
      clearInterval(heartbeatTimer);
      await heartbeatInFlight;
    };
    const assertLease = () => {
      if (options.signal?.aborted) {
        throw options.signal.reason instanceof Error ? options.signal.reason : new DOMException("Worker shutdown", "AbortError");
      }
      if (leaseLost) throw new Error("Worker lease mistet; jobbet må ikke længere behandles eller skrives.");
    };
    try {
      assertLease();
      await bridge.setPhase(job.id, "TRANSCRIBING", leaseToken, options.signal);
      const audio = await bridge.downloadAudio(job.id, leaseToken, options.signal);
      if (audio.byteLength === 0) {
        throw new Error("Lydfilen er tom.");
      }
      if (audio.byteLength > MAX_AUDIO_BYTES) {
        throw new Error("Lydfilen er større end 25 MB.");
      }
      if (!options.muse) {
        throw new Error(
          "Muse-motoren er ikke koblet på – jobbet kan ikke behandles evidensbaseret (se docs/architecture/muse-integration.md).",
        );
      }
      await bridge.setPhase(job.id, "ALIGNING", leaseToken, options.signal);
      const scoreSnapshot = await bridge.getScoreSnapshot(job.id, leaseToken, options.signal);
      if (scoreSnapshot.jobId !== job.id) {
        throw new Error("Bridge score snapshot tilhører et andet analysejob.");
      }
      await bridge.setPhase(job.id, "ANALYZING", leaseToken, options.signal);
      const observations = await options.muse.analyze({ audio, scoreSnapshot, signal: options.signal });
      assertLease();

      let observationIds: string[] = [];
      if (observations.length === 0) {
        // A successful analysis may still be inconclusive. Complete it as an abstention:
        // never ask Mistral to invent guidance when Muse supplied no validated evidence.
        await bridge.setPhase(job.id, "ABSTAINED", leaseToken, options.signal);
        await bridge.completeJob(job.id, leaseToken, options.signal);
        await stopHeartbeat();
        completed += 1;
        log?.(`Job ${job.id} afsluttet uden forslag: Muse fandt ingen validerede observationer og afstod.`);
        continue;
      }

      const observationInputs: BridgeObservationInput[] = observations.map((observation) => ({
        kind: observation.kind,
        anchor: observation.anchor,
        confidence: observation.confidence,
        payload: observation.payload,
      }));
      observationIds = await bridge.postObservations(job.id, observationInputs, leaseToken, options.signal);

      if (!adapter) {
        throw new Error("Mistral-adapteren er ikke konfigureret (MISTRAL_API_KEY mangler).");
      }
      const suggestion = await adapter.suggest({
        engineName: job.engineName,
        engineVersion: job.engineVersion,
        observations,
      }, options.signal);

      assertLease();
      await bridge.postInterpretation(job.id, {
        suggestion: suggestion.suggestion,
        modelVersion: `mistral:${adapter.model}`,
        promptVersion: "muse-observationer-v1",
        confidence: suggestion.confidence,
        observationIds: observationIds.length > 0 ? observationIds : undefined,
      }, leaseToken, options.signal);
      // The status endpoint performs the COMPLETED phase transition atomically.
      // Advancing the phase first would make COMPLETED -> COMPLETED invalid.
      await bridge.completeJob(job.id, leaseToken, options.signal);
      await stopHeartbeat();
      completed += 1;
      log?.(`Job ${job.id} færdigt med ${observationIds.length} observation(er).`);
    } catch (error) {
      await stopHeartbeat();
      const message = error instanceof Error ? error.message : String(error);
      if (options.signal?.aborted) {
        log?.(`Job ${job.id} afbrudt ved worker shutdown; jobbet efterlades til lease recovery.`);
        continue;
      }
      if (!leaseLost) {
        if (isTemporaryFailure(error)) {
          await bridge.retryJob(job.id, message, leaseToken, options.signal).catch(() => undefined);
        } else {
          // The status endpoint atomically sets both status and phase to FAILED.
          // Pre-setting FAILED would make that terminal transition reject itself.
          await bridge.failJob(job.id, message, leaseToken, options.signal).catch(() => undefined);
        }
      }
      failed += 1;
      log?.(`Job ${job.id} fejlede: ${message}`);
    }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, () => processNext()));

  return { seen: jobs.length, completed, failed };
}

export async function runLoop(
  options: WorkerOptions,
  intervalMs: number,
  lifecycle?: {
    onCycleStart?: () => void;
    onCycleComplete?: () => void;
    onCycleError?: (error: unknown) => void;
  },
): Promise<void> {
  for (;;) {
    if (options.signal?.aborted) return;
    lifecycle?.onCycleStart?.();
    try {
      await runOnce(options);
      lifecycle?.onCycleComplete?.();
    } catch (error) {
      lifecycle?.onCycleError?.(error);
      options.log?.(error instanceof Error ? error.message : String(error));
    }
    if (options.signal?.aborted) return;
    if (!options.signal) {
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
      continue;
    }
    await new Promise<void>((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", finish);
        resolve();
      };
      const timer = setTimeout(finish, intervalMs);
      options.signal?.addEventListener("abort", finish, { once: true });
    });
  }
}
