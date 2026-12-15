import type { BridgeClient, BridgeObservationInput } from "./bridge-client.js";
import type { MistralAdapter, MistralSuggestInput } from "./mistral.js";

export type WorkerOptions = {
  bridge: BridgeClient;
  adapter: MistralAdapter | null;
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
      const audio = await bridge.downloadAudio(job.id);
      if (audio.byteLength === 0) {
        throw new Error("Lydfilen er tom.");
      }
      if (audio.byteLength > MAX_AUDIO_BYTES) {
        throw new Error("Lydfilen er større end 25 MB.");
      }
      if (!adapter) {
        throw new Error("Mistral-adapteren er ikke konfigureret (MISTRAL_API_KEY mangler).");
      }
      const input: MistralSuggestInput = {
        engineName: job.engineName,
        engineVersion: job.engineVersion,
        audioByteSize: audio.byteLength,
      };
      const suggestion = await adapter.suggest(input);

      let observationIds: string[] = [];
      if (suggestion.observations.length > 0) {
        const observationInputs: BridgeObservationInput[] = suggestion.observations.map((observation) => ({
          kind: observation.kind,
          confidence: observation.confidence,
          payload: observation.payload,
        }));
        observationIds = await bridge.postObservations(job.id, observationInputs);
      }

      await bridge.postInterpretation(job.id, {
        suggestion: suggestion.suggestion,
        modelVersion: `mistral:${adapter.model}`,
        promptVersion: "klaverpædagog-json-v1",
        confidence: suggestion.confidence,
        observationIds: observationIds.length > 0 ? observationIds : undefined,
      });
      await bridge.completeJob(job.id);
      completed += 1;
      log?.(`Job ${job.id} færdigt med ${observationIds.length} observation(er).`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failed += 1;
      log?.(`Job ${job.id} fejlede: ${message}`);
      await bridge.failJob(job.id, message).catch(() => undefined);
    }
  }

  return { seen: jobs.length, completed, failed };
}

export async function runLoop(options: WorkerOptions, intervalMs: number): Promise<void> {
  for (;;) {
    if (options.signal?.aborted) return;
    try {
      await runOnce(options);
    } catch (error) {
      options.log?.(error instanceof Error ? error.message : String(error));
    }
    if (options.signal?.aborted) return;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}
