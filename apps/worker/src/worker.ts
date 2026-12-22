import type { BridgeClient, BridgeObservationInput, BridgeScoreSnapshot } from "./bridge-client.js";
import type { MistralAdapter } from "./mistral.js";

export type MuseObservation = {
  kind: string;
  anchor?: Record<string, unknown>;
  confidence?: number;
  payload?: Record<string, unknown>;
};

// Muse-motoren analyserer rå lyd og producerer de musikalske observationer,
// der er det eneste gyldige evidensgrundlag for et AI-forslag.
export type MuseEngine = {
  analyze(input: { audio: Buffer; scoreSnapshot: BridgeScoreSnapshot }): Promise<MuseObservation[]>;
};

export type WorkerOptions = {
  bridge: BridgeClient;
  adapter: MistralAdapter | null;
  muse?: MuseEngine | null;
  log?: (message: string) => void;
  signal?: AbortSignal;
};

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

export type RunOnceResult = {
  seen: number;
  completed: number;
  failed: number;
};

export async function runOnce(options: WorkerOptions): Promise<RunOnceResult> {
  const { bridge, adapter, log } = options;
  const jobs = await bridge.listPendingJobs();
  let completed = 0;
  let failed = 0;

  for (const job of jobs) {
    try {
      await bridge.claimJob(job.id);
    } catch {
      continue;
    }
    try {
      await bridge.setPhase(job.id, "TRANSCRIBING");
      const audio = await bridge.downloadAudio(job.id);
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
      await bridge.setPhase(job.id, "ALIGNING");
      const scoreSnapshot = await bridge.getScoreSnapshot(job.id);
      if (scoreSnapshot.jobId !== job.id) {
        throw new Error("Bridge score snapshot tilhører et andet analysejob.");
      }
      await bridge.setPhase(job.id, "ANALYZING");
      const observations = await options.muse.analyze({ audio, scoreSnapshot });

      let observationIds: string[] = [];
      if (observations.length === 0) {
        // A successful analysis may still be inconclusive. Complete it as an abstention:
        // never ask Mistral to invent guidance when Muse supplied no validated evidence.
        await bridge.setPhase(job.id, "ABSTAINED");
        await bridge.completeJob(job.id);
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
      observationIds = await bridge.postObservations(job.id, observationInputs);

      if (!adapter) {
        throw new Error("Mistral-adapteren er ikke konfigureret (MISTRAL_API_KEY mangler).");
      }
      const suggestion = await adapter.suggest({
        engineName: job.engineName,
        engineVersion: job.engineVersion,
        observations,
      });

      await bridge.postInterpretation(job.id, {
        suggestion: suggestion.suggestion,
        modelVersion: `mistral:${adapter.model}`,
        promptVersion: "muse-observationer-v1",
        confidence: suggestion.confidence,
        observationIds: observationIds.length > 0 ? observationIds : undefined,
      });
      await bridge.setPhase(job.id, "COMPLETED");
      await bridge.completeJob(job.id);
      completed += 1;
      log?.(`Job ${job.id} færdigt med ${observationIds.length} observation(er).`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await bridge.setPhase(job.id, "RETRYING").catch(() => undefined);
      await bridge.setPhase(job.id, "FAILED").catch(() => undefined);
      failed += 1;
      log?.(`Job ${job.id} fejlede: ${message}`);
      await bridge.failJob(job.id, message).catch(() => undefined);
    }
  }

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
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
