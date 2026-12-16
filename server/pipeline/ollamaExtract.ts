import {
  EXTRACTION_RESPONSE_JSON_SCHEMA,
  ExtractionResultSchema,
  TRANSCRIPTION_SYSTEM_INSTRUCTION,
  type ExtractionResult,
  type ExtractionService,
} from "./extract.ts";

export const DEFAULT_OLLAMA_HOST = "http://localhost:11434";
export const DEFAULT_OLLAMA_TIMEOUT_MS = 120_000;

export interface OllamaExtractionOptions {
  host?: string;
  model?: string;
  timeoutMs?: number;
}

interface OllamaChatResponse {
  message?: {
    role?: string;
    content?: string;
  };
  error?: string;
}

export class OllamaExtractionService implements ExtractionService {
  readonly host: string;
  readonly model: string;
  readonly timeoutMs: number;

  constructor(options: OllamaExtractionOptions = {}) {
    const rawHost = options.host ?? process.env.OLLAMA_HOST ?? DEFAULT_OLLAMA_HOST;
    this.host = rawHost.replace(/\/+$/, "");

    const model = options.model ?? process.env.OLLAMA_MODEL;
    if (!model || !model.trim()) {
      throw new Error(
        "OLLAMA_MODEL is required when using OllamaExtractionService (e.g. OLLAMA_MODEL=llama3.2-vision)",
      );
    }
    this.model = model.trim();

    const envTimeout = process.env.OLLAMA_TIMEOUT_MS
      ? Number(process.env.OLLAMA_TIMEOUT_MS)
      : undefined;
    const timeoutMs = options.timeoutMs ?? envTimeout ?? DEFAULT_OLLAMA_TIMEOUT_MS;
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      throw new Error(
        `Invalid OLLAMA_TIMEOUT_MS: expected positive number, got ${String(timeoutMs)}`,
      );
    }
    this.timeoutMs = timeoutMs;
  }

  async extract(
    imageBuffer: Buffer,
    _mimeType = "image/jpeg",
  ): Promise<ExtractionResult> {
    if (imageBuffer.length === 0) {
      throw new Error("Image buffer is empty");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    let response: Response;
    try {
      response = await fetch(`${this.host}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          stream: false,
          messages: [
            {
              role: "system",
              content: TRANSCRIPTION_SYSTEM_INSTRUCTION,
            },
            {
              role: "user",
              content: "Transcribe every line from this shopping list image verbatim.",
              images: [imageBuffer.toString("base64")],
            },
          ],
          format: EXTRACTION_RESPONSE_JSON_SCHEMA,
          options: {
            temperature: 0,
          },
        }),
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new Error(
          `Ollama extraction timed out after ${this.timeoutMs}ms (model=${this.model})`,
        );
      }
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(
        `Failed to reach Ollama at ${this.host}: ${message}`,
      );
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      if (response.status === 404) {
        throw new Error(
          `Ollama model "${this.model}" not found (HTTP 404). Run: ollama pull ${this.model}`,
        );
      }
      throw new Error(
        `Ollama API error (HTTP ${response.status}): ${errorText || response.statusText}`,
      );
    }

    let payload: OllamaChatResponse;
    try {
      payload = (await response.json()) as OllamaChatResponse;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Ollama returned non-JSON HTTP body: ${message}`);
    }

    const rawContent = payload.message?.content;
    if (typeof rawContent !== "string" || !rawContent.trim()) {
      throw new Error("Ollama returned empty message.content");
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawContent);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Ollama message.content is not valid JSON: ${message}`);
    }

    const validated = ExtractionResultSchema.safeParse(parsedJson);
    if (!validated.success) {
      const issues = validated.error.issues
        .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
        .join("; ");
      throw new Error(
        `Ollama output failed ExtractionResultSchema validation (check text and legibility in [0, 1]): ${issues}`,
      );
    }

    return validated.data;
  }
}
