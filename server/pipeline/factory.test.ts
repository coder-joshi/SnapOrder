import { afterEach, describe, expect, it, vi } from "vitest";
import { GeminiExtractionService } from "./extract.ts";
import { createExtractor, verifyOllamaReady } from "./factory.ts";
import { OllamaExtractionService } from "./ollamaExtract.ts";

describe("createExtractor", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("defaults to gemini when EXTRACTOR_PROVIDER is unset", () => {
    const handle = createExtractor({
      GEMINI_API_KEY: "test-key",
      VISION_MODEL: "gemini-3.8-flash",
    });

    expect(handle.provider).toBe("gemini");
    expect(handle.model).toBe("gemini-3.8-flash");
    expect(handle.service).toBeInstanceOf(GeminiExtractionService);
  });

  it("creates OllamaExtractionService when EXTRACTOR_PROVIDER=ollama", () => {
    const handle = createExtractor({
      EXTRACTOR_PROVIDER: "ollama",
      OLLAMA_MODEL: "llama3.2-vision",
      OLLAMA_HOST: "http://localhost:11434",
    });

    expect(handle.provider).toBe("ollama");
    expect(handle.model).toBe("llama3.2-vision");
    expect(handle.service).toBeInstanceOf(OllamaExtractionService);
  });

  it("throws when EXTRACTOR_PROVIDER=ollama without OLLAMA_MODEL", () => {
    expect(() =>
      createExtractor({
        EXTRACTOR_PROVIDER: "ollama",
      }),
    ).toThrow(/OLLAMA_MODEL is required/i);
  });

  it("throws on unknown EXTRACTOR_PROVIDER", () => {
    expect(() =>
      createExtractor({
        EXTRACTOR_PROVIDER: "anthropic",
      }),
    ).toThrow(/Unknown EXTRACTOR_PROVIDER "anthropic"/i);
  });

  it("verifyOllamaReady passes when model is pulled (including :latest) and fails fast when missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            models: [{ name: "llama3.2-vision:latest" }],
          }),
          { status: 200 },
        ),
      ),
    );

    await expect(
      verifyOllamaReady("http://localhost:11434", "llama3.2-vision"),
    ).resolves.toBeUndefined();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            models: [{ name: "qwen2.5:7b" }],
          }),
          { status: 200 },
        ),
      ),
    );

    await expect(
      verifyOllamaReady("http://localhost:11434", "llama3.2-vision"),
    ).rejects.toThrow(/Run: ollama pull llama3\.2-vision/i);
  });
});
