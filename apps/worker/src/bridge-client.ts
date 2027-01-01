import { createHash } from "node:crypto";
import { HttpRequestError } from "./errors.js";

export type BridgeJob = {
  id: string;
  audioAssetId: string;
  engineName: string | null;
  engineVersion: string | null;
  status: string;
  phase: string;
  createdAt: string;
};

export type BridgeScoreSnapshot = {
  schema: "pil.analysis-score-snapshot";
  version: 1;
  jobId: string;
  basePieceVersionId: string;
  studentScoreLayerRevisionId: string;
  studentLayerRevision: number;
  studentLayerContent: Record<string, unknown>;
  measures: unknown[];
  baseScoreEvents: unknown[];
};

export type BridgeJobPhase =
  | "QUEUED"
  | "RUNNING"
  | "TRANSCRIBING"
  | "ALIGNING"
  | "ANALYZING"
  | "RETRYING"
  | "ABSTAINED"
  | "COMPLETED"
  | "FAILED";

export type BridgeObservationInput = {
  kind: string;
  anchor?: Record<string, unknown>;
  confidence?: number;
  payload?: Record<string, unknown>;
};

export type BridgeInterpretationInput = {
  suggestion: string;
  modelVersion?: string;
  promptVersion?: string;
  confidence?: number;
  observationIds?: string[];
};

export type BridgeClient = {
  listPendingJobs(signal?: AbortSignal): Promise<BridgeJob[]>;
  claimJob(id: string, signal?: AbortSignal): Promise<string>;
  renewLease(id: string, leaseToken: string, signal?: AbortSignal): Promise<void>;
  setPhase(id: string, phase: BridgeJobPhase, leaseToken: string, signal?: AbortSignal): Promise<void>;
  downloadAudio(id: string, leaseToken: string, signal?: AbortSignal): Promise<Buffer>; 
  getScoreSnapshot(id: string, leaseToken: string, signal?: AbortSignal): Promise<BridgeScoreSnapshot>;
  postObservations(id: string, observations: BridgeObservationInput[], leaseToken: string, signal?: AbortSignal): Promise<string[]>;
  postInterpretation(id: string, input: BridgeInterpretationInput, leaseToken: string, signal?: AbortSignal): Promise<void>;
  completeJob(id: string, leaseToken: string, signal?: AbortSignal): Promise<void>;
  failJob(id: string, error: string, leaseToken: string, signal?: AbortSignal): Promise<void>;
  retryJob(id: string, error: string, leaseToken: string, signal?: AbortSignal): Promise<void>;
};

export type BridgeClientOptions = {
  baseUrl: string;
  apiKey: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export function createBridgeClient(options: BridgeClientOptions): BridgeClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const base = options.baseUrl.replace(/\/$/, "");
  const timeoutMs = options.timeoutMs ?? 30_000;

  const request = async (
    method: string,
    path: string,
    body?: unknown,
    leaseToken?: string,
    extraHeaders?: Record<string, string>,
    parentSignal?: AbortSignal,
  ): Promise<{ status: number; json: unknown; bytes: Buffer | null }> => {
    const signal = parentSignal
      ? AbortSignal.any([parentSignal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs);
    const response = await fetchImpl(`${base}${path}`, {
      method,
      headers: {
        "x-api-key": options.apiKey,
        ...(leaseToken ? { "x-worker-lease-token": leaseToken } : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
    if (response.headers.get("content-type")?.includes("application/json")) {
      return { status: response.status, json: await response.json(), bytes: null };
    }
    return { status: response.status, json: null, bytes: Buffer.from(await response.arrayBuffer()) };
  };

  const requireOk = async (method: string, path: string, body?: unknown, leaseToken?: string, extraHeaders?: Record<string, string>, signal?: AbortSignal): Promise<{ status: number; json: unknown }> => {
    const result = await request(method, path, body, leaseToken, extraHeaders, signal);
    if (result.status < 200 || result.status >= 300) {
      const message =
        result.json && typeof result.json === "object" && "error" in result.json
          ? String((result.json as { error: unknown }).error)
          : `HTTP ${result.status}`;
      throw new HttpRequestError(`Bridge ${method} ${path} fejlede: ${message}`, result.status);
    }
    return { status: result.status, json: result.json };
  };

  return {
    async listPendingJobs(signal) {
      const { json } = await requireOk("GET", "/bridge/analysis-jobs?status=PENDING", undefined, undefined, undefined, signal);
      return Array.isArray(json) ? (json as BridgeJob[]) : [];
    },
    async claimJob(id, signal) {
      const { json } = await requireOk("POST", `/bridge/analysis-jobs/${id}/claim`, undefined, undefined, undefined, signal);
      if (!json || typeof json !== "object" || typeof (json as { leaseToken?: unknown }).leaseToken !== "string") throw new Error("Bridge claim returned no lease token.");
      return (json as { leaseToken: string }).leaseToken;
    },
    async renewLease(id, leaseToken, signal) {
      await requireOk("PATCH", `/bridge/analysis-jobs/${id}/lease`, undefined, leaseToken, undefined, signal);
    },
    async setPhase(id, phase, leaseToken, signal) {
      await requireOk("PATCH", `/bridge/analysis-jobs/${id}/phase`, { phase }, leaseToken, undefined, signal);
    },
    async downloadAudio(id, leaseToken, signal) {
      const result = await request("GET", `/bridge/analysis-jobs/${id}/audio`, undefined, leaseToken, undefined, signal);
      if (result.status < 200 || result.status >= 300 || !result.bytes) {
        const message =
          result.json && typeof result.json === "object" && "error" in result.json
            ? String((result.json as { error: unknown }).error)
            : `HTTP ${result.status}`;
        throw new HttpRequestError(`Bridge GET audio fejlede: ${message}`, result.status);
      }
      return result.bytes;
    },
    async getScoreSnapshot(id, leaseToken, signal) {
      const { json } = await requireOk("GET", `/bridge/analysis-jobs/${id}/score-snapshot`, undefined, leaseToken, undefined, signal);
      if (!json || typeof json !== "object" ||
          (json as { schema?: unknown }).schema !== "pil.analysis-score-snapshot" ||
          (json as { version?: unknown }).version !== 1) {
        throw new Error("Bridge score snapshot har et ugyldigt schema.");
      }
      return json as BridgeScoreSnapshot;
    },
    async postObservations(id, observations, leaseToken, signal) {
      const idempotencyKey = createHash("sha256").update(JSON.stringify({ jobId: id, observations })).digest("hex");
      const { json } = await requireOk("POST", `/bridge/analysis-jobs/${id}/observations`, { observations }, leaseToken, { "idempotency-key": idempotencyKey }, signal);
      return Array.isArray(json) ? json.map((item) => String((item as { id: string }).id)) : [];
    },
    async postInterpretation(id, input, leaseToken, signal) {
      await requireOk("POST", `/bridge/analysis-jobs/${id}/interpretations`, input, leaseToken, undefined, signal);
    },
    async completeJob(id, leaseToken, signal) {
      await requireOk("PATCH", `/bridge/analysis-jobs/${id}/status`, { status: "COMPLETED" }, leaseToken, undefined, signal);
    },
    async failJob(id, error, leaseToken, signal) {
      await requireOk("PATCH", `/bridge/analysis-jobs/${id}/status`, { status: "FAILED", error }, leaseToken, undefined, signal);
    },
    async retryJob(id, error, leaseToken, signal) {
      await requireOk("POST", `/bridge/analysis-jobs/${id}/retry`, { error }, leaseToken, undefined, signal);
    },
  };
}
