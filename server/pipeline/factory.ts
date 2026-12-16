import {
  GeminiExtractionService,
  type ExtractionService,
} from "./extract.ts";
import {
  DEFAULT_OLLAMA_HOST,
  DEFAULT_OLLAMA_TIMEOUT_MS,
  OllamaExtractionService,
} from "./ollamaExtract.ts";

export type ExtractorProvider = "gemini" | "ollama";

export interface ExtractorHandle {
  provider: ExtractorProvider;
  model: string;
  service: ExtractionService;
  checkReady: () => Promise<void>;
}

interface OllamaTagsResponse {
  models?: Array<{
    name?: string;
    model?: string;
  }>;
}

export async function verifyOllamaReady(
  host: string,
  model: string,
  timeoutMs = 10_000,
): Promise<void> {
  const normalizedHost = host.replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(`${normalizedHost}/api/tags`, {
      method: "GET",
      signal: controller.signal,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Ollama is not reachable at ${normalizedHost} (${message}). Start Ollama with "ollama serve" and ensure "${model}" is pulled (Run: ollama pull ${model}).`,
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(
      `Ollama health check failed at ${normalizedHost}/api/tags (HTTP ${response.status}).`,
    );
  }

  const data = (await response.json()) as OllamaTagsResponse;
  const available = (data.models ?? [])
    .map((m) => m.name ?? m.model ?? "")
    .filter(Boolean);

  const hasExact = available.includes(model);
  const hasLatest = !model.includes(":") && available.includes(`${model}:latest`);
  if (!hasExact && !hasLatest) {
    throw new Error(
      `Ollama model "${model}" is not pulled locally. Run: ollama pull ${model}`,
    );
  }
}

export function createExtractor(
  env: Record<string, string | undefined> = process.env,
): ExtractorHandle {
  const rawProvider = (env.EXTRACTOR_PROVIDER ?? "gemini").trim().toLowerCase();

  if (rawProvider === "gemini") {
    const service = new GeminiExtractionService({
      apiKey: env.GEMINI_API_KEY,
      model: env.VISION_MODEL,
    });
    return {
      provider: "gemini",
      model: service.model,
      service,
      checkReady: async () => {},
    };
  }

  if (rawProvider === "ollama") {
    const host = env.OLLAMA_HOST ?? DEFAULT_OLLAMA_HOST;
    const model = env.OLLAMA_MODEL;
    const timeoutMs = env.OLLAMA_TIMEOUT_MS
      ? Number(env.OLLAMA_TIMEOUT_MS)
      : DEFAULT_OLLAMA_TIMEOUT_MS;

    const service = new OllamaExtractionService({
      host,
      model,
      timeoutMs,
    });

    return {
      provider: "ollama",
      model: service.model,
      service,
      checkReady: () => verifyOllamaReady(service.host, service.model),
    };
  }

  throw new Error(
    `Unknown EXTRACTOR_PROVIDER "${rawProvider}". Expected "gemini" or "ollama".`,
  );
}
