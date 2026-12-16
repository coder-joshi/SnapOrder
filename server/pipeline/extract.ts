import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

export const RawLineSchema = z.object({
  text: z.string(),
  legibility: z.number().min(0).max(1),
});

export type RawLine = z.infer<typeof RawLineSchema>;

export const ExtractionResultSchema = z.object({
  rawLines: z.array(RawLineSchema),
});

export type ExtractionResult = z.infer<typeof ExtractionResultSchema>;

export interface ExtractionService {
  extract(imageBuffer: Buffer, mimeType?: string): Promise<ExtractionResult>;
}

export const EXTRACTION_RESPONSE_JSON_SCHEMA = {
  type: "object",
  properties: {
    rawLines: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: {
            type: "string",
            description: "Exact verbatim transcription of one line from the list.",
          },
          legibility: {
            type: "number",
            description: "Legibility confidence from 0 (completely unreadable) to 1 (crystal clear).",
          },
        },
        required: ["text", "legibility"],
      },
    },
  },
  required: ["rawLines"],
} as const;

export const TRANSCRIPTION_SYSTEM_INSTRUCTION = [
  "You are a verbatim OCR transcriber for handwritten or printed grocery shopping lists.",
  "Transcribe ONLY what is written in the image, one entry per line.",
  "Rules:",
  "- Keep exact spelling, typos, abbreviations, numbers, and units as written.",
  "- Do NOT correct spelling, expand abbreviations, or guess products.",
  "- Mark any illegible word or character sequence as [?].",
  "- Return a legibility score from 0 to 1 for each line.",
  "- Return JSON matching the schema.",
].join("\n");

export interface GeminiClientLike {
  interactions: {
    create(params: {
      model: string;
      system_instruction?: string;
      input: Array<
        | { type: "text"; text: string }
        | { type: "image"; data: string; mime_type: string }
      >;
      response_format: {
        type: "text";
        mime_type: "application/json";
        schema: Record<string, unknown>;
      };
      store?: boolean;
    }): Promise<{ output_text?: string | null }>;
  };
}

export interface GeminiExtractionOptions {
  apiKey?: string;
  model?: string;
  client?: GeminiClientLike;
}

export class GeminiExtractionService implements ExtractionService {
  private readonly client: GeminiClientLike;
  private readonly model: string;

  constructor(options: GeminiExtractionOptions = {}) {
    const model = options.model ?? process.env.VISION_MODEL ?? "gemini-3.8-flash";
    if (!model) {
      throw new Error("VISION_MODEL is required");
    }
    this.model = model;

    if (options.client) {
      this.client = options.client;
    } else {
      const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error("GEMINI_API_KEY is required for GeminiExtractionService");
      }
      this.client = new GoogleGenAI({ apiKey }) as unknown as GeminiClientLike;
    }
  }

  async extract(
    imageBuffer: Buffer,
    mimeType = "image/jpeg",
  ): Promise<ExtractionResult> {
    if (imageBuffer.length === 0) {
      throw new Error("Image buffer is empty");
    }

    const interaction = await this.client.interactions.create({
      model: this.model,
      system_instruction: TRANSCRIPTION_SYSTEM_INSTRUCTION,
      input: [
        {
          type: "text",
          text: "Transcribe every line from this shopping list image verbatim.",
        },
        {
          type: "image",
          data: imageBuffer.toString("base64"),
          mime_type: mimeType,
        },
      ],
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: EXTRACTION_RESPONSE_JSON_SCHEMA as unknown as Record<string, unknown>,
      },
      store: false,
    });

    const rawText = interaction.output_text;
    if (!rawText) {
      throw new Error("Vision model returned empty output");
    }

    const parsedJson: unknown = JSON.parse(rawText);
    return ExtractionResultSchema.parse(parsedJson);
  }
}

export class FakeExtractionService implements ExtractionService {
  private readonly result: ExtractionResult;

  constructor(result: ExtractionResult) {
    this.result = result;
  }

  async extract(
    _imageBuffer: Buffer,
    _mimeType?: string,
  ): Promise<ExtractionResult> {
    return ExtractionResultSchema.parse(this.result);
  }
}
