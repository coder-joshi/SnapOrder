import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EXTRACTION_RESPONSE_JSON_SCHEMA,
  TRANSCRIPTION_SYSTEM_INSTRUCTION,
} from "./extract.ts";
import { OllamaExtractionService } from "./ollamaExtract.ts";

describe("OllamaExtractionService", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("sends base64 image, system instruction, and format schema, and returns validated rawLines", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          message: {
            role: "assistant",
            content: JSON.stringify({
              rawLines: [
                { text: "2x maggi", legibility: 0.94 },
                { text: "atta [?]", legibility: 0.45 },
              ],
            }),
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const service = new OllamaExtractionService({
      host: "http://localhost:11434/",
      model: "llama3.2-vision",
    });

    const img = Buffer.from("fake-image-bytes");
    const result = await service.extract(img, "image/png");

    expect(result).toEqual({
      rawLines: [
        { text: "2x maggi", legibility: 0.94 },
        { text: "atta [?]", legibility: 0.45 },
      ],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:11434/api/chat");
    expect(init.method).toBe("POST");

    const body = JSON.parse(String(init.body));
    expect(body.model).toBe("llama3.2-vision");
    expect(body.stream).toBe(false);
    expect(body.options).toEqual({ temperature: 0 });
    expect(body.format).toEqual(EXTRACTION_RESPONSE_JSON_SCHEMA);
    expect(body.messages).toEqual([
      {
        role: "system",
        content: TRANSCRIPTION_SYSTEM_INSTRUCTION,
      },
      {
        role: "user",
        content: "Transcribe every line from this shopping list image verbatim.",
        images: [img.toString("base64")],
      },
    ]);
  });

  it("throws a clear error when message.content is invalid JSON", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            message: { role: "assistant", content: "{not-valid-json" },
          }),
          { status: 200 },
        ),
      ),
    );

    const service = new OllamaExtractionService({ model: "llama3.2-vision" });
    await expect(service.extract(Buffer.from("img"))).rejects.toThrow(
      /not valid JSON/i,
    );
  });

  it("throws a clear error when legibility is missing or invalid", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            message: {
              role: "assistant",
              content: JSON.stringify({
                rawLines: [{ text: "2x maggi" }],
              }),
            },
          }),
          { status: 200 },
        ),
      ),
    );

    const service = new OllamaExtractionService({ model: "llama3.2-vision" });
    await expect(service.extract(Buffer.from("img"))).rejects.toThrow(
      /ExtractionResultSchema validation/i,
    );
  });

  it("throws a clear error with pull hint on HTTP 404 (model not found)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response("model 'llama3.2-vision' not found", { status: 404 }),
      ),
    );

    const service = new OllamaExtractionService({ model: "llama3.2-vision" });
    await expect(service.extract(Buffer.from("img"))).rejects.toThrow(
      /ollama pull llama3\.2-vision/i,
    );
  });

  it("throws a clear error on timeout", async () => {
    vi.useFakeTimers();

    const fetchMock = vi.fn().mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("The operation was aborted");
            err.name = "AbortError";
            reject(err);
          });
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const service = new OllamaExtractionService({
      model: "llama3.2-vision",
      timeoutMs: 500,
    });

    const promise = service.extract(Buffer.from("img"));
    const assertion = expect(promise).rejects.toThrow(/timed out after 500ms/i);
    await vi.advanceTimersByTimeAsync(500);
    await assertion;
  });
});
