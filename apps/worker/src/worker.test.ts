import assert from "node:assert/strict";
import test from "node:test";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { createBridgeClient, type BridgeJob, type BridgeScoreSnapshot } from "./bridge-client.js";
import { createMistralAdapter } from "./mistral.js";
import { runLoop, runOnce } from "./worker.js";
import { createMusePipelineEngine } from "./muse-pipeline.js";

type StubState = {
  jobs: (BridgeJob & { error?: string | null })[];
  audio: Map<string, Buffer>;
  observations: Map<string, { id: string; kind: string }[]>;
  interpretations: { jobId: string; suggestion: string; observationIds?: string[]; modelVersion?: string }[];
  claimCount: Map<string, number>;
  scoreSnapshot: BridgeScoreSnapshot;
};

function stubBridge(state: StubState): Promise<Server> {
  const server = createServer((request, response) => {
    void handle(request, response);
  });

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? "/", "http://localhost");
    const parts = url.pathname.split("/").filter(Boolean);
    const send = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.headers["x-api-key"] !== "test-key") {
      return send(401, { error: "Invalid bridge API key." });
    }

    if (url.pathname === "/bridge/analysis-jobs" && request.method === "GET") {
      return send(200, state.jobs.filter((job) => job.status === "PENDING"));
    }

    if (parts[0] === "bridge" && parts[1] === "analysis-jobs" && parts.length >= 3) {
      const job = state.jobs.find((item) => item.id === parts[2]);
      if (!job) return send(404, { error: "Analysis job not found." });
      if (request.method === "POST" && parts.length === 4 && parts[3] === "claim") {
        const count = (state.claimCount.get(job.id) ?? 0) + 1;
        state.claimCount.set(job.id, count);
        if (job.status !== "PENDING") return send(409, { error: "Analysis job is not claimable." });
        job.status = "RUNNING";
        job.phase = "RUNNING";
        return send(200, { id: job.id, status: job.status, phase: job.phase, leaseToken: "test-worker-lease-token-00000001" });
      }
      if (request.method === "PATCH" && parts.length === 4 && parts[3] === "lease") {
        return send(200, { id: job.id, leaseUntil: new Date(Date.now() + 60_000).toISOString() });
      }
      if (request.method === "PATCH" && parts.length === 4 && parts[3] === "phase") {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString()) as { phase: string };
        if (job.status !== "RUNNING") return send(409, { error: "Analysis job must be RUNNING." });
        job.phase = body.phase;
        return send(200, { id: job.id, status: job.status, phase: job.phase });
      }
      if (request.method === "GET" && parts.length === 4 && parts[3] === "score-snapshot") {
        return send(200, state.scoreSnapshot);
      }
      if (request.method === "GET" && parts.length === 4 && parts[3] === "audio") {
        const bytes = state.audio.get(job.audioAssetId);
        if (!bytes) return send(404, { error: "No file has been uploaded for this audio asset." });
        response.writeHead(200, { "content-type": "audio/webm" });
        return response.end(bytes);
      }
      if (request.method === "POST" && parts.length === 4 && parts[3] === "observations") {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString()) as { observations: { kind: string }[] };
        const created = body.observations.map((observation, index) => ({
          id: `obs-${job.id.slice(0, 4)}-${index}`,
          kind: observation.kind,
        }));
        state.observations.set(job.id, created);
        return send(201, created);
      }
      if (request.method === "POST" && parts.length === 4 && parts[3] === "interpretations") {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString()) as {
          suggestion: string;
          observationIds?: string[];
          modelVersion?: string;
        };
        state.interpretations.push({ jobId: job.id, ...body });
        return send(201, { id: "interpretation-1", ...body });
      }
      if (request.method === "POST" && parts.length === 4 && parts[3] === "retry") {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString()) as { error?: string };
        if (job.status !== "RUNNING") return send(409, { error: "Analysis job must be RUNNING." });
        const attempts = state.claimCount.get(job.id) ?? 1;
        if (attempts >= 3) {
          job.status = "FAILED";
          job.phase = "FAILED";
          job.error = `Midlertidig fejl efter ${attempts} forsøg (maks 3): ${body.error ?? ""}`;
        } else {
          job.status = "PENDING";
          job.phase = "QUEUED";
          job.error = body.error ?? null;
        }
        return send(200, { id: job.id, status: job.status, attempts });
      }
      if (request.method === "PATCH" && parts.length === 4 && parts[3] === "status") {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk as Buffer);
        const body = JSON.parse(Buffer.concat(chunks).toString()) as { status: string; error?: string };
        if (job.status !== "RUNNING") return send(409, { error: "Analysis job must be claimed as RUNNING." });
        job.status = body.status;
        job.phase = body.status === "COMPLETED" && job.phase === "ABSTAINED" ? "ABSTAINED" : body.status;
        job.error = body.error ?? null;
        return send(200, { id: job.id, status: job.status });
      }
    }
    return send(404, { error: "Not found." });
  }

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function baseUrl(server: Server): string {
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return `http://127.0.0.1:${address.port}`;
}

function jobId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function assetId(index: number): string {
  return `aaaaaaaa-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

test("mistral-adapteren fortolker Muse-observationer og sender struktureret output videre", async () => {
  const calls: { body: string }[] = [];
  const fetchImpl = (async (_url: RequestInfo, init?: RequestInit) => {
    calls.push({ body: String(init?.body) });
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                suggestion: "Øv overgangen i halv tempo med metronom.",
                confidence: 0.82,
                observations: [{ kind: "skal ignoreres – mistral producerer ikke observationer" }],
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;

  const adapter = createMistralAdapter({ apiKey: "test", model: "mistral-small-latest", fetchImpl });
  const result = await adapter.suggest({
    engineName: "muse",
    engineVersion: "0.1",
    observations: [{ kind: "tempo", confidence: 0.7, payload: { bpm: 92 } }],
  });

  assert.equal(result.suggestion, "Øv overgangen i halv tempo med metronom.");
  assert.equal(result.confidence, 0.82);
  assert.equal("observations" in result, false);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].body.includes('"json_object"'));
  assert.ok(calls[0].body.includes("tempo"));
  assert.ok(calls[0].body.includes("92"));
});

test("mistral-adapteren afviser forslag uden Muse-observationer", async () => {
  const adapter = createMistralAdapter({ apiKey: "test", model: "mistral-small-latest" });
  await assert.rejects(
    adapter.suggest({ engineName: "muse", engineVersion: "0.1", observations: [] }),
    /uden musikalsk evidens/,
  );
});

test("mistral-adapteren forsøger igen ved ugyldigt svar og fejler efter to forsøg", async () => {
  let calls = 0;
  const fetchImpl = (async () => {
    calls += 1;
    return new Response(
      JSON.stringify({ choices: [{ message: { content: "ikke json" } }] }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;

  const adapter = createMistralAdapter({ apiKey: "test", model: "mistral-small-latest", fetchImpl });
  await assert.rejects(
    adapter.suggest({ observations: [{ kind: "tempo", confidence: 0.7 }] }),
    /efter to forsøg/,
  );
  assert.equal(calls, 2);
});

test("runOnce kører hele forløbet: claim, lyd, adapter, observationer, fortolkning og COMPLETED", async () => {
  const state: StubState = {
    jobs: [
      {
        id: jobId(1),
        audioAssetId: assetId(1),
        engineName: "muse",
        engineVersion: "0.1",
        status: "PENDING",
        phase: "QUEUED",
        createdAt: new Date().toISOString(),
      },
    ],
    audio: new Map([[assetId(1), Buffer.from("optagelsesdata")]]),
    observations: new Map(),
    interpretations: [],
    claimCount: new Map(),
    scoreSnapshot: {
      schema: "pil.analysis-score-snapshot",
      version: 1,
      jobId: jobId(1),
      basePieceVersionId: "piece-version-1",
      studentScoreLayerRevisionId: "student-revision-1",
      studentLayerRevision: 3,
      studentLayerContent: { schema: "pil.score-layer-content", version: 1, entries: [{ id: "student-correction" }] },
      measures: [{ number: 1 }],
      baseScoreEvents: [{ id: "score-event-1", effectivePitch: "C4" }],
    },
  };
  const server = await stubBridge(state);

  const logs: string[] = [];
  const bridge = createBridgeClient({ baseUrl: baseUrl(server), apiKey: "test-key" });
  let receivedSnapshot: BridgeScoreSnapshot | undefined;
  const muse = {
    analyze: async (input: { audio: Buffer; scoreSnapshot: BridgeScoreSnapshot }) => {
      receivedSnapshot = input.scoreSnapshot;
      return [{ kind: "rytme", confidence: 0.6, payload: { liggende: true } }];
    },
  };
  const adapter = createMistralAdapter({
    apiKey: "test",
    model: "mistral-small-latest",
    fetchImpl: (async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  suggestion: "Arbejd med jævn rytme i venstre hånd.",
                  confidence: 0.75,
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch,
  });

  const result = await runOnce({ bridge, adapter, muse, log: (message) => logs.push(message) });
  assert.deepEqual(result, { seen: 1, completed: 1, failed: 0 });
  const job = state.jobs[0];
  assert.equal(job.status, "COMPLETED");
  assert.equal(job.phase, "COMPLETED");
  assert.equal(state.claimCount.get(job.id), 1);
  assert.deepEqual(receivedSnapshot, state.scoreSnapshot);
  assert.equal(receivedSnapshot?.studentLayerRevision, 3);
  assert.equal(receivedSnapshot?.baseScoreEvents[0] && (receivedSnapshot.baseScoreEvents[0] as { effectivePitch: string }).effectivePitch, "C4");
  assert.equal(state.observations.get(job.id)?.length, 1);
  assert.equal(state.observations.get(job.id)?.[0].kind, "rytme");
  assert.equal(state.interpretations.length, 1);
  assert.equal(state.interpretations[0].suggestion, "Arbejd med jævn rytme i venstre hånd.");
  assert.deepEqual(state.interpretations[0].observationIds, state.observations.get(job.id)?.map((item) => item.id));
  assert.equal(state.interpretations[0].modelVersion, "mistral:mistral-small-latest");
  await new Promise((resolve) => server.close(resolve));
});

test("runOnce markerer jobbet som FAILED uden Muse-motor, forslag kræver musikalsk evidens", async () => {
  const state: StubState = {
    jobs: [
      {
        id: jobId(4),
        audioAssetId: assetId(4),
        engineName: "muse",
        engineVersion: "0.1",
        status: "PENDING",
        phase: "QUEUED",
        createdAt: new Date().toISOString(),
      },
    ],
    audio: new Map([[assetId(4), Buffer.from("optagelsesdata")]]),
    observations: new Map(),
    interpretations: [],
    claimCount: new Map(),
    scoreSnapshot: {
      schema: "pil.analysis-score-snapshot",
      version: 1,
      jobId: jobId(4),
      basePieceVersionId: "piece-version-1",
      studentScoreLayerRevisionId: "student-revision-1",
      studentLayerRevision: 3,
      studentLayerContent: { schema: "pil.score-layer-content", version: 1, entries: [{ id: "student-correction" }] },
      measures: [{ number: 1 }],
      baseScoreEvents: [{ id: "score-event-1", effectivePitch: "C4" }],
    },
  };
  const server = await stubBridge(state);

  const bridge = createBridgeClient({ baseUrl: baseUrl(server), apiKey: "test-key" });
  const adapter = createMistralAdapter({ apiKey: "test", model: "mistral-small-latest" });

  const result = await runOnce({ bridge, adapter, muse: null });
  assert.deepEqual(result, { seen: 1, completed: 0, failed: 1 });
  const job = state.jobs[0];
  assert.equal(job.status, "FAILED");
  assert.equal(job.phase, "FAILED");
  assert.match(job.error ?? "", /Muse-motoren er ikke koblet på/);
  assert.equal(state.observations.size, 0);
  assert.equal(state.interpretations.length, 0);
  await new Promise((resolve) => server.close(resolve));
});

test("runOnce markerer jobbet som FAILED med fejlbesked når adapteren fejler, og springer allerede claimede jobs over", async () => {
  const state: StubState = {
    jobs: [
      {
        id: jobId(2),
        audioAssetId: assetId(2),
        engineName: "muse",
        engineVersion: "0.1",
        status: "PENDING",
        phase: "QUEUED",
        createdAt: new Date().toISOString(),
      },
      {
        id: jobId(3),
        audioAssetId: assetId(3),
        engineName: "muse",
        engineVersion: "0.1",
        status: "RUNNING",
        phase: "RUNNING",
        createdAt: new Date().toISOString(),
      },
    ],
    audio: new Map([[assetId(2), Buffer.from("data")]]),
    observations: new Map(),
    interpretations: [],
    claimCount: new Map(),
    scoreSnapshot: {
      schema: "pil.analysis-score-snapshot",
      version: 1,
      jobId: jobId(2),
      basePieceVersionId: "piece-version-1",
      studentScoreLayerRevisionId: "student-revision-1",
      studentLayerRevision: 3,
      studentLayerContent: { schema: "pil.score-layer-content", version: 1, entries: [{ id: "student-correction" }] },
      measures: [{ number: 1 }],
      baseScoreEvents: [{ id: "score-event-1", effectivePitch: "C4" }],
    },
  };
  const server = await stubBridge(state);

  const bridge = createBridgeClient({ baseUrl: baseUrl(server), apiKey: "test-key" });
  const muse = {
    analyze: async () => [{ kind: "tempo", confidence: 0.8 }],
  };
  const adapter = createMistralAdapter({
    apiKey: "test",
    model: "mistral-small-latest",
    fetchImpl: (async () =>
      new Response("{}", { status: 400, headers: { "content-type": "application/json" } })) as unknown as typeof fetch,
  });

  const result = await runOnce({ bridge, adapter, muse });
  assert.deepEqual(result, { seen: 1, completed: 0, failed: 1 });
  const failedJob = state.jobs.find((job) => job.id === jobId(2));
  assert.equal(failedJob?.status, "FAILED");
  assert.match(failedJob?.error ?? "", /Mistral API svarede 400/);
  assert.equal(state.interpretations.length, 0);

  const runWithoutAdapter = await runOnce({ bridge, adapter: null });
  assert.equal(runWithoutAdapter.failed, 0);
  await new Promise((resolve) => server.close(resolve));
});



test("runOnce genkøer jobbet ved midlertidig Mistral-fejl i stedet for at fejle det", async () => {
  const state: StubState = {
    jobs: [{
      id: jobId(7),
      audioAssetId: assetId(7),
      engineName: "muse",
      engineVersion: "0.1",
      status: "PENDING",
      phase: "QUEUED",
      createdAt: new Date().toISOString(),
    }],
    audio: new Map([[assetId(7), Buffer.from("data")]]),
    observations: new Map(),
    interpretations: [],
    claimCount: new Map(),
    scoreSnapshot: {
      schema: "pil.analysis-score-snapshot",
      version: 1,
      jobId: jobId(7),
      basePieceVersionId: "piece-version-1",
      studentScoreLayerRevisionId: "student-revision-1",
      studentLayerRevision: 1,
      studentLayerContent: { schema: "pil.score-layer-content", version: 1, entries: [] },
      measures: [],
      baseScoreEvents: [],
    },
  };
  const server = await stubBridge(state);
  const bridge = createBridgeClient({ baseUrl: baseUrl(server), apiKey: "test-key" });
  const muse = { analyze: async () => [{ kind: "tempo", confidence: 0.8 }] };
  const adapter = createMistralAdapter({
    apiKey: "test",
    model: "mistral-small-latest",
    fetchImpl: (async () =>
      new Response("{}", { status: 503, headers: { "content-type": "application/json" } })) as unknown as typeof fetch,
  });

  const result = await runOnce({ bridge, adapter, muse });
  assert.deepEqual(result, { seen: 1, completed: 0, failed: 1 });
  const retriedJob = state.jobs.find((job) => job.id === jobId(7));
  assert.equal(retriedJob?.status, "PENDING");
  assert.equal(retriedJob?.phase, "QUEUED");
  assert.match(retriedJob?.error ?? "", /Mistral API svarede 503/);
  assert.equal(state.interpretations.length, 0);
  await new Promise((resolve) => server.close(resolve));
});

test("runOnce markerer jobbet som FAILED når midlertidige fejl har nået maksimum forsøg", async () => {
  const state: StubState = {
    jobs: [{
      id: jobId(8),
      audioAssetId: assetId(8),
      engineName: "muse",
      engineVersion: "0.1",
      status: "PENDING",
      phase: "QUEUED",
      createdAt: new Date().toISOString(),
    }],
    audio: new Map([[assetId(8), Buffer.from("data")]]),
    observations: new Map(),
    interpretations: [],
    claimCount: new Map([[jobId(8), 2]]),
    scoreSnapshot: {
      schema: "pil.analysis-score-snapshot",
      version: 1,
      jobId: jobId(8),
      basePieceVersionId: "piece-version-1",
      studentScoreLayerRevisionId: "student-revision-1",
      studentLayerRevision: 1,
      studentLayerContent: { schema: "pil.score-layer-content", version: 1, entries: [] },
      measures: [],
      baseScoreEvents: [],
    },
  };
  const server = await stubBridge(state);
  const bridge = createBridgeClient({ baseUrl: baseUrl(server), apiKey: "test-key" });
  const muse = { analyze: async () => [{ kind: "tempo", confidence: 0.8 }] };
  const adapter = createMistralAdapter({
    apiKey: "test",
    model: "mistral-small-latest",
    fetchImpl: (async () =>
      new Response("{}", { status: 503, headers: { "content-type": "application/json" } })) as unknown as typeof fetch,
  });

  const result = await runOnce({ bridge, adapter, muse });
  assert.deepEqual(result, { seen: 1, completed: 0, failed: 1 });
  const failedJob = state.jobs.find((job) => job.id === jobId(8));
  assert.equal(failedJob?.status, "FAILED");
  assert.match(failedJob?.error ?? "", /maks 3/);
  await new Promise((resolve) => server.close(resolve));
});

test("runOnce afslutter uden forslag når Muse afstår uden validerede observationer", async () => {
  const state: StubState = {
    jobs: [{
      id: jobId(5),
      audioAssetId: assetId(5),
      engineName: "muse",
      engineVersion: "0.1",
      status: "PENDING",
      phase: "QUEUED",
      createdAt: new Date().toISOString(),
    }],
    audio: new Map([[assetId(5), Buffer.from("optagelsesdata")]]),
    observations: new Map(),
    interpretations: [],
    claimCount: new Map(),
    scoreSnapshot: {
      schema: "pil.analysis-score-snapshot",
      version: 1,
      jobId: jobId(5),
      basePieceVersionId: "piece-version-1",
      studentScoreLayerRevisionId: "student-revision-1",
      studentLayerRevision: 3,
      studentLayerContent: { schema: "pil.score-layer-content", version: 1, entries: [] },
      measures: [{ number: 1 }],
      baseScoreEvents: [{ id: "score-event-1", effectivePitch: "C4" }],
    },
  };
  const server = await stubBridge(state);
  const bridge = createBridgeClient({ baseUrl: baseUrl(server), apiKey: "test-key" });
  const result = await runOnce({
    bridge,
    adapter: null,
    muse: { analyze: async () => [] },
  });
  assert.deepEqual(result, { seen: 1, completed: 1, failed: 0 });
  assert.equal(state.jobs[0].status, "COMPLETED");
  assert.equal(state.jobs[0].phase, "ABSTAINED");
  assert.equal(state.observations.size, 0);
  assert.equal(state.interpretations.length, 0);
  await new Promise((resolve) => server.close(resolve));
});


test("integrated worker flow calls both runtime HTTP endpoints and completes as abstention without Mistral", async () => {
  const state: StubState = {
    jobs: [{
      id: jobId(6),
      audioAssetId: assetId(6),
      engineName: "muse",
      engineVersion: "0.1",
      status: "PENDING",
      phase: "QUEUED",
      createdAt: new Date().toISOString(),
    }],
    audio: new Map([[assetId(6), Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x00, 0x00, 0x00, 0x00])]]),
    observations: new Map(),
    interpretations: [],
    claimCount: new Map(),
    scoreSnapshot: {
      schema: "pil.analysis-score-snapshot",
      version: 1,
      jobId: jobId(6),
      basePieceVersionId: "piece-version-1",
      studentScoreLayerRevisionId: "student-revision-1",
      studentLayerRevision: 3,
      studentLayerContent: { schema: "pil.score-layer-content", version: 1, entries: [] },
      measures: [{
        id: "measure-1",
        partId: "P1",
        index: 1,
        sourceNumber: "1",
        duration: { numerator: 4, denominator: 1 },
        staffIds: ["staff-1"],
        voiceIds: ["voice-1"],
        noteCount: 2,
      }],
      baseScoreEvents: [
        {
          id: "score-event-1",
          partId: "P1",
          measureId: "measure-1",
          staffId: "staff-1",
          voiceId: "voice-1",
          onset: { numerator: 0, denominator: 1 },
          duration: { numerator: 1, denominator: 1 },
          pitch: { step: "C", alter: 0, octave: 4 },
          effectivePitch: { step: "C", alter: 0, octave: 4 },
          isRest: false,
          isGrace: false,
          isChordTone: false,
          tieStart: false,
          tieStop: false,
        },
        {
          id: "score-event-2",
          partId: "P1",
          measureId: "measure-1",
          staffId: "staff-1",
          voiceId: "voice-1",
          onset: { numerator: 1, denominator: 1 },
          duration: { numerator: 1, denominator: 1 },
          pitch: { step: "D", alter: 0, octave: 4 },
          effectivePitch: { step: "D", alter: 0, octave: 4 },
          isRest: false,
          isGrace: false,
          isChordTone: false,
          tieStart: false,
          tieStop: false,
        },
      ],
    },
  };
  const bridgeServer = await stubBridge(state);
  const runtimeCalls: string[] = [];
  const transcription = {
    schema: "pil.transkun-performance-midi",
    version: 1,
    timeUnit: "seconds",
    pitchConvention: "midi-note-number",
    confidence: null,
    confidenceStatus: "not-provided-by-transkun-checkpoint",
    events: [
      { eventId: "transkun:0:0", instrumentIndex: 0, pitch: 60, velocity: 80, startSeconds: 0, endSeconds: 0.4 },
      { eventId: "transkun:0:1", instrumentIndex: 0, pitch: 62, velocity: 80, startSeconds: 0.5, endSeconds: 0.9 },
    ],
    controlChanges: [],
  };
  const runtimeServer = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    runtimeCalls.push(request.url ?? "");
    response.setHeader("content-type", "application/json");
    if (request.url === "/v1/transcribe") {
      response.writeHead(200);
      response.end(JSON.stringify(transcription));
      return;
    }
    if (request.url === "/v1/context") {
      const body = JSON.parse(Buffer.concat(chunks).toString()) as { events: { eventId: string }[] };
      response.writeHead(200);
      response.end(JSON.stringify({
        schema: "pil.pm2s-performance-context",
        version: 1,
        events: body.events.map((event) => ({ eventId: event.eventId, sequenceIndex: 0, beatProbability: 0.8 })),
        beatGrid: {
          status: "AVAILABLE",
          reason: null,
          beatTimesSeconds: [0, 0.5, 1],
          beatAnchors: [],
          downbeatTimesSeconds: [],
          downbeatAnchors: [],
        },
      }));
      return;
    }
    response.writeHead(404);
    response.end(JSON.stringify({ error: "Not found" }));
  });
  await new Promise<void>((resolve) => runtimeServer.listen(0, "127.0.0.1", resolve));
  const runtimeAddress = runtimeServer.address();
  assert.ok(runtimeAddress && typeof runtimeAddress === "object");
  const runtimeBase = `http://127.0.0.1:${runtimeAddress.port}`;
  const bridge = createBridgeClient({ baseUrl: baseUrl(bridgeServer), apiKey: "test-key" });
  const muse = createMusePipelineEngine({
    transkunUrl: runtimeBase,
    pm2sUrl: runtimeBase,
    runtimeApiKey: "test-runtime-key",
  });

  try {
    const result = await runOnce({ bridge, adapter: null, muse });
    assert.deepEqual(result, { seen: 1, completed: 1, failed: 0 });
    assert.equal(state.jobs[0].status, "COMPLETED");
    assert.equal(state.jobs[0].phase, "ABSTAINED");
    assert.equal(state.claimCount.get(jobId(6)), 1);
    assert.deepEqual(runtimeCalls, ["/v1/transcribe", "/v1/context"]);
    assert.equal(state.observations.size, 0);
    assert.equal(state.interpretations.length, 0);
  } finally {
    await Promise.all([
      new Promise<void>((resolve, reject) => bridgeServer.close((error) => error ? reject(error) : resolve())),
      new Promise<void>((resolve, reject) => runtimeServer.close((error) => error ? reject(error) : resolve())),
    ]);
  }
});


test("runOnce cancels active Muse work on shutdown without marking the job failed or retrying it", async () => {
  const id = jobId(91);
  const state: StubState = {
    jobs: [{
      id,
      audioAssetId: assetId(91),
      engineName: "muse",
      engineVersion: "0.1",
      status: "PENDING",
      phase: "QUEUED",
      createdAt: new Date().toISOString(),
    }],
    audio: new Map([[assetId(91), Buffer.from("audio")]]),
    observations: new Map(),
    interpretations: [],
    claimCount: new Map(),
    scoreSnapshot: {
      schema: "pil.analysis-score-snapshot",
      version: 1,
      jobId: id,
      basePieceVersionId: "piece-version-1",
      studentScoreLayerRevisionId: "revision-1",
      studentLayerRevision: 1,
      studentLayerContent: { schema: "pil.score-layer-content", version: 1, entries: [] },
      measures: [],
      baseScoreEvents: [],
    },
  };
  const server = await stubBridge(state);
  const controller = new AbortController();
  const bridge = createBridgeClient({ baseUrl: baseUrl(server), apiKey: "test-key" });
  const muse = {
    analyze: async ({ signal }: { audio: Buffer; scoreSnapshot: BridgeScoreSnapshot; signal?: AbortSignal }) =>
      new Promise<never>((_resolve, reject) => {
        assert.ok(signal, "Worker must pass its shutdown signal to the Muse engine.");
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        setTimeout(() => controller.abort(new DOMException("Worker shutdown", "AbortError")), 10);
      }),
  };

  try {
    const result = await runOnce({ bridge, adapter: null, muse, signal: controller.signal });
    assert.deepEqual(result, { seen: 1, completed: 0, failed: 0 });
    assert.equal(state.jobs[0]?.status, "RUNNING", "Cancelled work is left for lease recovery, not marked failed.");
    assert.equal(state.jobs[0]?.phase, "ANALYZING");
    assert.equal(state.interpretations.length, 0);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});


test("runLoop wakes immediately when shutdown is requested during the polling delay", async () => {
  const controller = new AbortController();
  const startedAt = Date.now();
  let cycles = 0;
  await runLoop(
    {
      bridge: {
        listPendingJobs: async () => [],
        claimJob: async () => "lease",
        renewLease: async () => undefined,
        setPhase: async () => undefined,
        downloadAudio: async () => Buffer.alloc(0),
        getScoreSnapshot: async () => { throw new Error("No jobs expected during shutdown polling test."); },
        postObservations: async () => [],
        postInterpretation: async () => undefined,
        completeJob: async () => undefined,
        failJob: async () => undefined,
        retryJob: async () => undefined,
      },
      adapter: null,
      signal: controller.signal,
    },
    60_000,
    {
      onCycleComplete: () => {
        cycles += 1;
        setTimeout(() => controller.abort(), 10);
      },
    },
  );
  assert.equal(cycles, 1);
  assert.ok(Date.now() - startedAt < 1_000, "Shutdown must not wait for the full polling interval.");
});
