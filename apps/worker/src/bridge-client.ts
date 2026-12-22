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
  listPendingJobs(): Promise<BridgeJob[]>;
  claimJob(id: string): Promise<void>;
  setPhase(id: string, phase: BridgeJobPhase): Promise<void>;
  downloadAudio(id: string): Promise<Buffer>; 
  getScoreSnapshot(id: string): Promise<BridgeScoreSnapshot>;
  postObservations(id: string, observations: BridgeObservationInput[]): Promise<string[]>;
  postInterpretation(id: string, input: BridgeInterpretationInput): Promise<void>;
  completeJob(id: string): Promise<void>;
  failJob(id: string, error: string): Promise<void>;
};

export type BridgeClientOptions = {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
};

export function createBridgeClient(options: BridgeClientOptions): BridgeClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const base = options.baseUrl.replace(/\/$/, "");

  const request = async (
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; json: unknown; bytes: Buffer | null }> => {
    const response = await fetchImpl(`${base}${path}`, {
      method,
      headers: {
        "x-api-key": options.apiKey,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.headers.get("content-type")?.includes("application/json")) {
      return { status: response.status, json: await response.json(), bytes: null };
    }
    return { status: response.status, json: null, bytes: Buffer.from(await response.arrayBuffer()) };
  };

  const requireOk = async (method: string, path: string, body?: unknown): Promise<{ status: number; json: unknown }> => {
    const result = await request(method, path, body);
    if (result.status < 200 || result.status >= 300) {
      const message =
        result.json && typeof result.json === "object" && "error" in result.json
          ? String((result.json as { error: unknown }).error)
          : `HTTP ${result.status}`;
      throw new Error(`Bridge ${method} ${path} fejlede: ${message}`);
    }
    return { status: result.status, json: result.json };
  };

  return {
    async listPendingJobs() {
      const { json } = await requireOk("GET", "/bridge/analysis-jobs?status=PENDING");
      return Array.isArray(json) ? (json as BridgeJob[]) : [];
    },
    async claimJob(id) {
      await requireOk("POST", `/bridge/analysis-jobs/${id}/claim`);
    },
    async setPhase(id, phase) {
      await requireOk("PATCH", `/bridge/analysis-jobs/${id}/phase`, { phase });
    },
    async downloadAudio(id) {
      const result = await request("GET", `/bridge/analysis-jobs/${id}/audio`);
      if (result.status < 200 || result.status >= 300 || !result.bytes) {
        const message =
          result.json && typeof result.json === "object" && "error" in result.json
            ? String((result.json as { error: unknown }).error)
            : `HTTP ${result.status}`;
        throw new Error(`Bridge GET audio fejlede: ${message}`);
      }
      return result.bytes;
    },
    async getScoreSnapshot(id) {
      const { json } = await requireOk("GET", `/bridge/analysis-jobs/${id}/score-snapshot`);
      if (!json || typeof json !== "object" ||
          (json as { schema?: unknown }).schema !== "pil.analysis-score-snapshot" ||
          (json as { version?: unknown }).version !== 1) {
        throw new Error("Bridge score snapshot har et ugyldigt schema.");
      }
      return json as BridgeScoreSnapshot;
    },
    async postObservations(id, observations) {
      const { json } = await requireOk("POST", `/bridge/analysis-jobs/${id}/observations`, { observations });
      return Array.isArray(json) ? json.map((item) => String((item as { id: string }).id)) : [];
    },
    async postInterpretation(id, input) {
      await requireOk("POST", `/bridge/analysis-jobs/${id}/interpretations`, input);
    },
    async completeJob(id) {
      await requireOk("PATCH", `/bridge/analysis-jobs/${id}/status`, { status: "COMPLETED" });
    },
    async failJob(id, error) {
      await requireOk("PATCH", `/bridge/analysis-jobs/${id}/status`, { status: "FAILED", error });
    },
  };
}
