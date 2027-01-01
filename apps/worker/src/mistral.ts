import { HttpRequestError, isTemporaryFailure } from "./errors.js";

export type MistralSuggestion = {
  suggestion: string;
  confidence?: number;
};

export type MuseObservationInput = {
  kind: string;
  confidence?: number;
  payload?: Record<string, unknown>;
};

export type MistralAdapter = {
  model: string;
  suggest(input: MistralSuggestInput, signal?: AbortSignal): Promise<MistralSuggestion>;
};

export type MistralSuggestInput = {
  engineName?: string | null;
  engineVersion?: string | null;
  observations: MuseObservationInput[];
};

export type MistralAdapterOptions = {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
};

const SYSTEM_PROMPT = [
  "Du er en erfaren klaverpædagog i en dansk kommunal musikskole.",
  "Du får strukturerede musikalske observationer fra lydanalysen Muse. Du skal kun fortolke dem – aldrig opfinde nye musikalske fund.",
  "Svar KUN med gyldig JSON med præcis denne form:",
  '{"suggestion": "én konkret, opmuntrende øveanvisning på dansk (max 4000 tegn)", "confidence": 0.0-1.0}',
  "Undgå diagnose af personen; tal kun om spillet. Hvis observationerne er modstridende eller tynde, skal du angive lav konfidens.",
].join(" ");

export function createMistralAdapter(options: MistralAdapterOptions): MistralAdapter {
  const model = options.model.trim();
  if (model.length === 0) {
    throw new Error("Mistral-adapteren kræver en eksplicit model (MISTRAL_MODEL) – ingen standardalias.");
  }
  const timeoutMs = options.timeoutMs ?? 60_000;
  const base = (options.baseUrl ?? "https://api.mistral.ai/v1").replace(/\/$/, "");
  const fetchImpl = options.fetchImpl ?? fetch;

  async function callMistral(input: MistralSuggestInput, correctiveNote?: string, parentSignal?: AbortSignal): Promise<unknown> {
    const observationLines = input.observations.map(
      (observation) =>
        `- ${observation.kind} (konfidens: ${observation.confidence ?? "ukendt"}): ${JSON.stringify(observation.payload ?? {})}`,
    );
    const userLines = [
      correctiveNote ?? "",
      `Analysen ${input.engineName ?? "muse"} ${input.engineVersion ?? "(ukendt version)"} har produceret ${input.observations.length} musikalsk(e) observation(er):`,
      ...observationLines,
      "Giv dit strukturerede JSON-svar.",
    ].filter(Boolean);
    const signal = parentSignal
      ? AbortSignal.any([parentSignal, AbortSignal.timeout(timeoutMs)])
      : AbortSignal.timeout(timeoutMs);
    const response = await fetchImpl(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${options.apiKey}`,
        "content-type": "application/json",
      },
      signal,
      body: JSON.stringify({
        model,
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userLines.join("\n") },
        ],
      }),
    });
    if (!response.ok) {
      throw new HttpRequestError(`Mistral API svarede ${response.status}.`, response.status);
    }
    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== "string" || content.length === 0) {
      throw new Error("Mistral API returnerede intet indhold.");
    }
    return JSON.parse(content);
  }

  function parseSuggestion(raw: unknown): MistralSuggestion {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      throw new Error("Mistral-svar er ikke et objekt.");
    }
    const record = raw as Record<string, unknown>;
    const suggestion = record.suggestion;
    if (typeof suggestion !== "string" || suggestion.trim().length === 0 || suggestion.length > 4000) {
      throw new Error("Mistral-svar mangler en gyldig 'suggestion'-tekst.");
    }
    const confidence =
      typeof record.confidence === "number" && record.confidence >= 0 && record.confidence <= 1
        ? record.confidence
        : undefined;
    return { suggestion: suggestion.trim(), confidence };
  }

  return {
    model,
    async suggest(input, signal) {
      if (input.observations.length === 0) {
        throw new Error("Ingen Muse-observationer at fortolke – et forslag uden musikalsk evidens afvises.");
      }
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const raw = await callMistral(
            input,
            attempt === 0 ? undefined : "Dit forrige svar var ikke gyldig JSON. Svar KUN med gyldig JSON.",
            signal,
          );
          return parseSuggestion(raw);
        } catch (error) {
          lastError = error;
          // Retry only malformed model output. Network, HTTP, timeout and caller
          // cancellation failures must return immediately to the worker retry policy.
          if (signal?.aborted || error instanceof HttpRequestError || isTemporaryFailure(error)) {
            throw error;
          }
        }
      }
      if (lastError instanceof HttpRequestError) {
        throw new HttpRequestError(
          `Mistral-adapteren kunne ikke frembringe et struktureret forslag efter to forsøg: ${lastError.message}`,
          lastError.status,
        );
      }
      if (isTemporaryFailure(lastError)) {
        throw lastError;
      }
      throw new Error(
        `Mistral-adapteren kunne ikke frembringe et struktureret forslag efter to forsøg: ${
          lastError instanceof Error ? lastError.message : String(lastError)
        }`,
      );
    },
  };
}
