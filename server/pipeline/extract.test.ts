import { describe, expect, it, vi } from "vitest";
import {
  FakeExtractionService,
  GeminiExtractionService,
  type GeminiClientLike,
} from "./extract.ts";

describe("ExtractionService", () => {
  it("FakeExtractionService returns validated rawLines", async () => {
    const fake = new FakeExtractionService({
      rawLines: [
        { text: "Parle G 2 box", legibility: 0.95 },
        { text: "atta [?]", legibility: 0.4 },
      ],
    });

    const res = await fake.extract(Buffer.from("dummy"));
    expect(res.rawLines).toHaveLength(2);
    expect(res.rawLines[0]).toEqual({ text: "Parle G 2 box", legibility: 0.95 });
  });

  it("GeminiExtractionService sends image + structured JSON schema without catalog", async () => {
    const createMock = vi.fn().mockResolvedValue({
      output_text: JSON.stringify({
        rawLines: [{ text: "2x maggi", legibility: 0.92 }],
      }),
    });
    const mockClient: GeminiClientLike = {
      interactions: { create: createMock },
    };

    const service = new GeminiExtractionService({
      client: mockClient,
      model: "gemini-3.8-flash",
    });

    const img = Buffer.from("fake-image-bytes");
    const result = await service.extract(img, "image/png");

    expect(result).toEqual({
      rawLines: [{ text: "2x maggi", legibility: 0.92 }],
    });
    expect(createMock).toHaveBeenCalledTimes(1);

    const callArg = createMock.mock.calls[0][0];
    expect(callArg.model).toBe("gemini-3.8-flash");
    expect(callArg.store).toBe(false);
    expect(callArg.response_format).toMatchObject({
      type: "text",
      mime_type: "application/json",
    });
    expect(callArg.system_instruction).toContain("Transcribe ONLY");
    expect(callArg.system_instruction).toContain("[?]");
    expect(callArg.input).toEqual([
      {
        type: "text",
        text: "Transcribe every line from this shopping list image verbatim.",
      },
      {
        type: "image",
        data: img.toString("base64"),
        mime_type: "image/png",
      },
    ]);
  });

  it("reads VISION_MODEL from env var", async () => {
    const prev = process.env.VISION_MODEL;
    process.env.VISION_MODEL = "gemini-4-argon";
    try {
      const createMock = vi.fn().mockResolvedValue({
        output_text: JSON.stringify({ rawLines: [] }),
      });
      const service = new GeminiExtractionService({
        client: { interactions: { create: createMock } },
      });

      await service.extract(Buffer.from("img"));
      expect(createMock.mock.calls[0][0].model).toBe("gemini-4-argon");
    } finally {
      if (prev === undefined) {
        delete process.env.VISION_MODEL;
      } else {
        process.env.VISION_MODEL = prev;
      }
    }
  });

  it("throws on empty buffer or invalid JSON output", async () => {
    const createMock = vi.fn().mockResolvedValue({ output_text: "not-json" });
    const service = new GeminiExtractionService({
      client: { interactions: { create: createMock } },
      model: "gemini-3.8-flash",
    });

    await expect(service.extract(Buffer.alloc(0))).rejects.toThrow(/empty/i);
    await expect(service.extract(Buffer.from("img"))).rejects.toThrow();
  });
});
