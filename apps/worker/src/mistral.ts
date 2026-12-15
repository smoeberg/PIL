export type MistralSuggestion = {
  suggestion: string;
  confidence?: number;
  observations: SuggestionObservation[];
};

type SuggestionObservation = {
  kind: string;
  confidence?: number;
  payload?: Record<string, unknown>;
};

export type MistralAdapter = {
  model: string;
  suggest(input: MistralSuggestInput): Promise<MistralSuggestion>;
};

export type MistralSuggestInput = {
  engineName?: string | null;
  engineVersion?: string | null;
  format?: string | null;
  durationSec?: number | null;
  audioByteSize: number;
};

export type MistralAdapterOptions = {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
};

const SYSTEM_PROMPT = [
  "Du er en erfaren klaverpædagog i en dansk kommunal musikskole.",
  "Du får metadata om en elevoptagelse, der er sendt til lydanalysen Muse.",
  "Svar KUN med gyldig JSON med præcis denne form:",
  '{"suggestion": "én konkret, opmuntrende øveanvisning på dansk (max 4000 tegn)", "confidence": 0.0-1.0, "observations": [{"kind": "kort label på fx tempo eller rytmik", "confidence": 0.0-1.0, "payload": {"objekt": "med tekniske detaljer"}}]}',
  "observationer skal være 0-5 stykker. Undgå diagnose af personen; tal kun om spillet.",
].join(" ");

export function createMistralAdapter(options: MistralAdapterOptions): MistralAdapter {
  const model = options.model ?? "mistral-small-latest";
  const base = (options.baseUrl ?? "https://api.mistral.ai/v1").replace(/\/$/, "");
  const fetchImpl = options.fetchImpl ?? fetch;

  async function callMistral(input: MistralSuggestInput, correctiveNote?: string): Promise<unknown> {
    const userLines = [
      correctiveNote ?? "",
      `Analysen ${input.engineName ?? "muse"} ${input.engineVersion ?? "(ukendt version)"} har modtaget en elevoptagelse.`,
      `Format: ${input.format ?? "ukendt"}. Varighed: ${input.durationSec ? `${Math.round(input.durationSec)} sekunder` : "ukendt"}. Filstørrelse: ${Math.round(input.audioByteSize / 1024)} kB.`,
      "Giv dit strukturerede JSON-svar.",
    ].filter(Boolean);
    const response = await fetchImpl(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${options.apiKey}`,
        "content-type": "application/json",
      },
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
      throw new Error(`Mistral API svarede ${response.status}.`);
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
    const rawObservations = Array.isArray(record.observations) ? record.observations.slice(0, 5) : [];
    const observations: SuggestionObservation[] = [];
    for (const item of rawObservations) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const observation = item as Record<string, unknown>;
      if (typeof observation.kind !== "string" || observation.kind.length === 0 || observation.kind.length > 80) continue;
      const payload =
        observation.payload && typeof observation.payload === "object" && !Array.isArray(observation.payload)
          ? (observation.payload as Record<string, unknown>)
          : undefined;
      observations.push({
        kind: observation.kind,
        confidence:
          typeof observation.confidence === "number" && observation.confidence >= 0 && observation.confidence <= 1
            ? observation.confidence
            : undefined,
        payload,
      });
    }
    return { suggestion: suggestion.trim(), confidence, observations };
  }

  return {
    model,
    async suggest(input) {
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const raw = await callMistral(
            input,
            attempt === 0 ? undefined : "Dit forrige svar var ikke gyldig JSON. Svar KUN med gyldig JSON.",
          );
          return parseSuggestion(raw);
        } catch (error) {
          lastError = error;
        }
      }
      throw new Error(
        `Mistral-adapteren kunne ikke frembringe et struktureret forslag efter to forsøg: ${
          lastError instanceof Error ? lastError.message : String(lastError)
        }`,
      );
    },
  };
}
