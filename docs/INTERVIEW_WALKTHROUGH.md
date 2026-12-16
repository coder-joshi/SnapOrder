# SnapOrder — Interview Walkthrough

## A. 30-Second Pitch & Architecture

SnapOrder turns a photo of a handwritten grocery list into a verified, priced order without ever silently guessing an unclear item. A **vision LLM (`GeminiExtractionService`)** only transcribes what is written on the paper and scores how legible each line is; every step after that—parsing quantities/sizes, fuzzy-matching against the catalog, checking ambiguity thresholds, and blocking unsafe confirmations—is **deterministic code**. If anything is unreadable, missing a size/quantity, or ambiguous between two products, the server forces human clarification and blocks order confirmation with HTTP `409` until resolved.

```mermaid
flowchart LR
  P["Photo Upload<br/>(Deterministic: multer)"] --> E["Extract<br/>(AI: Gemini Vision LLM)"]
  E --> PA["Parse<br/>(Deterministic: regex)"]
  PA --> M["Match<br/>(Deterministic: Fuse.js)"]
  M --> R["Resolve<br/>(Deterministic: thresholds)"]
  R --> B["Build Order<br/>(Deterministic: totals + summary)"]
  B --> UI["Review UI<br/>(React: LineCard + ReviewFooter)"]
  UI --> G["Gate Check<br/>(Deterministic: canConfirm)"]
  G --> C["Confirm Order<br/>(POST /api/orders/:id/confirm)"]
```

---

## B. OCR Deep Dive

### 1. What "OCR" Means Here: `[vision LLM]` vs `[classic OCR]`

- **Analogy:** `[classic OCR]` (like Tesseract) is like a strict typist tracing individual letter shapes on a grid; `[vision LLM]` (like Gemini) is like a human reader looking at the whole note in context to read messy handwriting and return structured lines.
- **Proper definition:** Classic OCR segments an image into characters/words using geometric and statistical pattern recognition to output raw text strings. A Vision LLM encodes the entire image into visual tokens inside a multimodal transformer and generates structured text conditioned on both the image and a system instruction.

---

### 2. Exact Flow in `server/pipeline/extract.ts`

1. **Image upload** (`createApp` in `server/app.ts`): `multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } })` puts the uploaded file into `req.file.buffer` (max 10 MB).
2. **Resize / compress**: **Not implemented** — the raw `imageBuffer` is passed straight through.
3. **Base64 + model call** (`GeminiExtractionService.extract` in `server/pipeline/extract.ts`): checks `imageBuffer.length === 0`, converts to base64, and calls `this.client.interactions.create(...)` using `process.env.VISION_MODEL ?? "gemini-3.8-flash"`.
4. **Structured JSON -> `rawLines[]`**: checks `interaction.output_text`, runs `JSON.parse(rawText)`, and validates with `ExtractionResultSchema.parse(parsedJson)`.

```ts
// server/pipeline/extract.ts — GeminiExtractionService.extract()
const model = options.model ?? process.env.VISION_MODEL ?? "gemini-3.8-flash";
...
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
```

- `store: false` tells the Gemini Interactions API not to store the interaction server-side.
- `GeminiExtractionService` reads `process.env.GEMINI_API_KEY` (and `process.env.VISION_MODEL`, defaulting to `"gemini-3.8-flash"`).

---

### 3. The Real Prompt & Line-by-Line Reasons

From `TRANSCRIPTION_SYSTEM_INSTRUCTION` in `server/pipeline/extract.ts`:

```text
You are a verbatim OCR transcriber for handwritten or printed grocery shopping lists.
Transcribe ONLY what is written in the image, one entry per line.
Rules:
- Keep exact spelling, typos, abbreviations, numbers, and units as written.
- Do NOT correct spelling, expand abbreviations, or guess products.
- Mark any illegible word or character sequence as [?].
- Return a legibility score from 0 to 1 for each line.
- Return JSON matching the schema.
```

User turn text (`GeminiExtractionService.extract`):
```text
Transcribe every line from this shopping list image verbatim.
```

Why each line exists:
- **"You are a verbatim OCR transcriber..."** -> Frames the model as a transcription tool, not a shopping assistant.
- **"Transcribe ONLY what is written in the image, one entry per line."** -> Prevents splitting one item across entries or inventing extra lines.
- **"Keep exact spelling, typos, abbreviations, numbers, and units as written."** -> Preserves tokens like `"PG biscuit"`, `"1 ltr"`, or `"maggie"` so our `[matcher]` (`Fuse.js`) and `[parser]` (`parseLine`) handle them deterministically.
- **"Do NOT correct spelling, expand abbreviations, or guess products."** -> Stops the `[model]` from silently turning an unclear word into the wrong catalog item.
- **"Mark any illegible word or character sequence as [?]."** -> Gives a visible marker for smudged/unreadable text instead of hallucinating letters.
- **"Return a legibility score from 0 to 1 for each line."** -> Feeds `extractionConfidence` into `[resolver]` (`resolveLine`) so low-legibility lines are flagged `UNREADABLE_TEXT`.
- **"Return JSON matching the schema."** -> Reinforces the `response_format` JSON schema constraint.

---

### 4. The Real Output Schema

Defined in `EXTRACTION_RESPONSE_JSON_SCHEMA` and validated at runtime by `ExtractionResultSchema` (`server/pipeline/extract.ts`):

```ts
// server/pipeline/extract.ts
export const RawLineSchema = z.object({
  text: z.string(),
  legibility: z.number().min(0).max(1),
});

export const ExtractionResultSchema = z.object({
  rawLines: z.array(RawLineSchema),
});
```

- `rawLines`: array of extracted list entries.
- `text` (`string`): exact verbatim transcription of one line from the list.
- `legibility` (`number`, `0` to `1`): model's legibility confidence (`0` = completely unreadable, `1` = crystal clear).
- **Why `legibility` is included:** Without `legibility`, downstream deterministic code cannot tell whether `"2 Amul Milk"` was crystal clear or barely readable. `resolveLine` (`server/pipeline/resolve.ts`) uses it to gate unreadable lines before trusting any fuzzy match.

---

### 5. Why the Model Only Transcribes (Never Sees the Catalog)

- **No silent guessing:** If the `[model]` saw `catalog.json`, it could silently map an unclear word to a plausible product with no audit trail or score margin.
- **Deterministic matching & pricing:** `[parser]` (`parseLine`), `[matcher]` (`matchProduct` via `Fuse.js`), and `[resolver]` (`resolveLine`) run deterministically on `rawLines[]`, so identical text always produces identical candidates, scores, and prices.
- **Testability:** Because `ExtractionService` is a tiny interface (`extract(imageBuffer, mimeType)`), tests inject `FakeExtractionService` (`server/pipeline/extract.ts`) with fixed `rawLines[]` to test the entire pipeline and API (`server/pipeline/pipeline.test.ts`, `server/orders.test.ts`) offline and deterministically.
- **Easy provider swap:** Swapping Gemini for another vision model only requires implementing `ExtractionService`.

---

### 6. How `legibility` Flows Into `confidence.overall` and Decisions

1. In `buildOrderFromLines` (`server/pipeline/buildOrder.ts`), `raw.legibility` is passed as `extractionConfidence` to `parseLine`.
2. In `resolveLine` (`server/pipeline/resolve.ts`), **step 1** checks legibility first:
   ```ts
   if (parsed.extractionConfidence < config.MIN_LEGIBILITY) {
     return makeLine({
       status: "NEEDS_CLARIFICATION",
       reasons: ["UNREADABLE_TEXT"],
       ...
     });
   }
   ```
   With `DEFAULT_PIPELINE_CONFIG` (`server/pipeline/config.ts`), `MIN_LEGIBILITY = 0.55`.
3. `computeOverallConfidence` (`server/pipeline/resolve.ts`) combines extraction and match confidence:
   ```ts
   const match = candidates[0]?.score ?? 0;
   let marginPenalty = 0;
   if (candidates.length >= 2) {
     const gap = candidates[0].score - candidates[1].score;
     if (gap < config.MARGIN) {
       marginPenalty = config.MARGIN - gap;
     }
   }
   const overall = Math.max(
     0,
     Math.min(1, Number((Math.min(extraction, match) - marginPenalty).toFixed(4))),
   );
   ```
   Using `Math.min(extraction, match)` means a weak extraction drags down `confidence.overall` even if the text happens to fuzzy-match a product strongly.
4. In Phase 2 policy (`createDefaultPolicyRules` in `server/policy/policy.ts`), `LEGIBILITY_ABOVE_THRESHOLD` requires `extractionConfidence >= 0.75` (`DEFAULT_POLICY_CONFIG.MIN_LEGIBILITY`) and `CONFIDENCE_ABOVE_THRESHOLD` requires `confidence.overall >= 0.85` (`DEFAULT_POLICY_CONFIG.AUTO_THRESHOLD`) before an order could ever be `AUTO_CONFIRM`.

---

### 7. Reliability Handling (What Exists vs What Doesn't)

| Mechanism | Status in Code | Where |
| --- | --- | --- |
| Upload size limit | **Implemented:** 10 MB (`10 * 1024 * 1024`) | `createApp` (`server/app.ts`) |
| Empty image check | **Implemented:** throws `"Image buffer is empty"` | `GeminiExtractionService.extract` (`server/pipeline/extract.ts`) |
| Empty output / JSON / schema check | **Implemented:** throws on empty `output_text`; `JSON.parse` + `ExtractionResultSchema.parse` | `GeminiExtractionService.extract` (`server/pipeline/extract.ts`) |
| Extraction / order caching | **Implemented:** SHA-256 `imageHash` in `orderStore.getByImageHash` returns cached `Order` (200); `eval/run.ts` caches `rawLines` to `eval/cache/<name>.json` | `createApp` (`server/app.ts`), `loadCases` (`eval/run.ts`) |
| API timeouts | **Not implemented** | — |
| Retries / backoff | **Not implemented** | — |
| Image resize / compression | **Not implemented** | — |
| MIME type allowlist | **Not implemented** (defaults to `"image/jpeg"` if missing) | `createApp` (`server/app.ts`) |

---

### 8. Real Limitations & Mitigations

1. **Model may still autocorrect typos:** Even with `"Do NOT correct spelling"`, LLMs have a strong language prior.
   - *Current mitigation:* Explicit negative rule in `TRANSCRIPTION_SYSTEM_INSTRUCTION`; `eval/run.ts` measures `extractionAccuracy` via Levenshtein similarity.
   - *Next:* Add few-shot examples of misspelled handwritten lines in the prompt.
2. **Cursive / low-light failures:** Slanted cursive or dim lighting lowers accuracy or produces `[?]`.
   - *Current mitigation:* `legibility < 0.55` triggers `NEEDS_CLARIFICATION` (`UNREADABLE_TEXT`).
   - *Next:* Client-side image quality check / contrast normalization before upload.
3. **Crossed-out text:** A scribbled-out line might still be transcribed.
   - *Current mitigation:* None in prompt; user can delete any line via `DELETE /api/orders/:id/lines/:lineId` (`removeLine` in `server/orders/mutations.ts`).
   - *Next:* Add explicit instruction to ignore struck-through/crossed-out items.
4. **Hallucinated / extra lines:** In `eval/report.md`, `synthetic-block-caps` had 1 extra line (`1 OREO 120G` matched as an extra line -> `1` silent-wrong).
   - *Current mitigation:* User reviews all lines on the review screen before confirming.
   - *Next:* Grounding check / bounding-box or line-count verification.
5. **Cost & latency:** Every new image calls the remote Gemini API.
   - *Current mitigation:* SHA-256 `imageHash` dedup in `OrderStore` (`server/app.ts`) and `eval/cache/` (`eval/run.ts`); default model is Flash-class (`gemini-3.8-flash`).
   - *Next:* Add request timeout, retry with exponential backoff, and resize large phone photos before upload.
6. **Non-determinism:** LLM outputs can vary slightly across runs.
   - *Current mitigation:* Structured JSON schema + deterministic downstream pipeline + `eval/cache/` for reproducible evals.
   - *Next:* Pin `temperature: 0` if supported by the Interactions API call.

---

### 9. Why Gemini / Vision LLM Instead of Tesseract or Google Vision OCR

- **Why Vision LLM:** Handwritten shop orders have messy cursive, slanted lines, mixed units (`"2x"`, `"500gm"`), and uneven lighting. Tesseract struggles heavily on unsegmented handwriting without heavy preprocessing, and classic OCR only gives raw text without a per-line semantic `legibility` score.
- **When classic OCR is better:** Clean, high-DPI, printed receipts or typed PDFs where deterministic speed, zero API cost, and offline execution matter.
- **How I'd compare them:** Implement `TesseractExtractionService implements ExtractionService`, run both through `eval/run.ts` (`eval/metrics.ts`) on the same `/eval/images` set, and compare `extractionAccuracy`, `silentWrongRate`, and latency.

---

### 10. Concept Notes

- **Use case:** Unstructured, messy handwritten lists where layout and handwriting vary wildly.
- **Where it fails:** Tiny/blurry text, heavy glare, crossed-out lines, or when the model's language prior overrides a weird brand name.
- **When to use:** Handwriting, mixed layouts, low-volume/moderate-volume photos where accuracy on messy input beats per-call cost.
- **When NOT to use:** Clean printed forms/barcodes (use classic OCR/barcode scanner), strict offline/air-gapped environments, or ultra-high-throughput batch scans with tight latency SLAs.

---

## C. Rest of the Pipeline

1. **Parser** (`parseLine` in `server/pipeline/parse.ts`)
   - *Input:* `rawText` + `extractionConfidence`.
   - *Output:* `ParsedLine` (`productPhrase`, `sizePhrase`, `qty`, `unitPhrase`).
   - *Key rules:* Strips list markers (`1.`, `-`), extracts `2x`/`x2` multipliers, extracts size+unit (`SIZE_UNIT_MAP`: `kg`, `g`, `l`, `ml`), extracts qty+count unit (`COUNT_UNIT_MAP`: `pkt`, `dozen`, `box`, etc.), handles trailing bare numbers (qty only if `sizePhrase` is already known; otherwise stripped as ambiguous), handles leading bare numbers as qty.
   - *Example:* `"2 Parle G 100g"` -> `productPhrase: "Parle G"`, `sizePhrase: "100g"`, `qty: 2`.

2. **Matcher** (`matchProduct` in `server/pipeline/match.ts`)
   - *Input:* `ParsedLine` + `Catalog`.
   - *Output:* Top 3 `Candidate[]` (`productId`, `score` in `0..1`).
   - *Key rules:* Lowercases and strips punctuation (`normalizeForMatch`), searches `normalizedName` and `normalizedAliases` (both weight `1`) with `Fuse.js` (`threshold: 0.6`, `ignoreLocation: false`, `limit: 3`), converts Fuse distance to similarity via `1 - fuseScore`.
   - *Example:* `"Parle G"` -> `[{ productId: "parle-g", score: 1 }, { productId: "britannia-marie-gold", score: 0.7267 }, { productId: "real-mango-juice", score: 0.3962 }]`.

3. **Resolver** (`resolveLine` in `server/pipeline/resolve.ts`)
   - *Input:* `ParsedLine`, `Candidate[]`, `Catalog`, `PipelineConfig` (`server/pipeline/config.ts`: `MIN_SCORE = 0.5`, `MARGIN = 0.1`, `MIN_LEGIBILITY = 0.55`).
   - *Output:* `OrderLine` with `status`, `reasons`, `confidence`, `resolved`, `clarification`.
   - *Key rules:* Checks in order: (1) `extractionConfidence < 0.55` -> `UNREADABLE_TEXT`; (2) `!top || top.score < 0.5` -> `NOT_IN_CATALOG`; (3) `top.score - second.score < 0.1` -> `AMBIGUOUS_TOP2`; (4) `matchVariant` (exact size match, `"dozen"` -> `12`, or single-variant product; else `MISSING_SIZE` / `SIZE_NOT_AVAILABLE`); (5) `qty === null` -> `MISSING_QTY` (never defaults to `1`).
   - *Example:* `"1 Maggi"` -> `MATCHED` product `maggi-masala-noodles` (`score: 1`), but multiple variants -> `NEEDS_CLARIFICATION` (`MISSING_SIZE`).

4. **Order Builder** (`buildOrderFromLines` / `runOrderPipeline` in `server/pipeline/buildOrder.ts`)
   - *Input:* `rawLines[]`, `Catalog`, `PipelineConfig`.
   - *Output:* `Order` (`state: "DRAFT"`, `lines`, `total`, `summary`).
   - *Key rules:* Runs `parseLine` -> `matchProduct` -> `resolveLine` per line, sums `resolved.lineTotal`, counts statuses into `summary`.

5. **Review UI** (`App.tsx`, `UploadScreen.tsx`, `LineCard.tsx`, `ReviewFooter.tsx` in `client/src/`)
   - *Key rules:* `UploadScreen` posts multipart `image` to `POST /api/orders`. `LineCard` renders status badges (`Matched`, `Needs clarification`, `Not on list`, `Edited`) and inline clarification/edit controls. `ReviewFooter` shows `matched + edited` count, total in `₹`, a `"N lines need attention"` scroll button, and disables `Confirm` when `!gate.ok`.

6. **Gate** (`canConfirm` in `server/orders/gate.ts`)
   - *Input:* `Order`, `CatalogRepository`.
   - *Output:* `{ ok: boolean, blockingLineIds: string[] }`.
   - *Key rules:* Returns `ok: true` only if `order.lines.length > 0` and every line is `MATCHED` or `EDITED` with a valid `productId`, `variantId` in catalog, and `qty > 0`.

7. **Edit Flow** (`applyEdit`, `removeLine` in `server/orders/mutations.ts`)
   - *Key rules:* `PATCH /api/orders/:id/lines/:lineId` validates `productId`, `variantId`, `qty > 0`, sets `status: "EDITED"`, `source: "USER"`, `reasons: ["USER_EDITED"]`, recomputes `total` and `summary`. `DELETE /api/orders/:id/lines/:lineId` removes an unwanted/not-on-list line. Both reject edits if `order.state !== "DRAFT"` (`409`).

8. **Catalog + Aliases** (`JsonCatalogRepository` in `server/catalog/repository.ts`, `server/data/catalog.json`)
   - *Key rules:* Loads `catalog.json` at startup, validates with `CatalogSchema`, indexes `productById` and `variantById`. Each product has `aliases[]` (e.g. `parle-g` has `["parle g", "parleG", "PG biscuit", "parle glucose"]`) and `variants[]` with prices.

9. **Eval Harness** (`eval/run.ts`, `eval/metrics.ts`, `eval/report.md`)
   - *Key rules:* Runs images in `eval/images/` against `eval/ground-truth/*.json`, caches extraction in `eval/cache/*.json`, aligns lines by Levenshtein similarity (`rawTextSimilarity`), and reports `extractionAccuracy`, `matchAccuracy`, `statusAccuracy`, `silentWrongRate`, and `overAskingRate`.

10. **Phase 2 Policy** (`createDefaultPolicyRules`, `decide` in `server/policy/policy.ts`, `JsonlAuditLogger` in `server/policy/audit.ts`)
    - *Key rules:* Evaluates 9 rules (`GATE_PASSES`, `ALL_LINES_MATCHED`, `NO_NOT_ON_LIST`, `CONFIDENCE_ABOVE_THRESHOLD` >= `0.85`, `LEGIBILITY_ABOVE_THRESHOLD` >= `0.75`, `MAX_ORDER_TOTAL` <= `5000`, `MAX_QTY_PER_LINE` <= `20`, `NO_DUPLICATE_PRODUCTS`, `ALL_VARIANTS_IN_STOCK`). Runs in **shadow mode** by default (`AUTO_CONFIRM_ENABLED !== "true"`), logging to `policy-audit.jsonl` while keeping `order.state = "DRAFT"`.

---

## D. Worked Example (End-to-End)

Using real image `eval/images/synthetic-cursive.png` (19,638 bytes) and its cached extraction `eval/cache/synthetic-cursive.json`:

1. **RAW Extraction (`rawLines[]`):**
   - `line-1`: `"2 Parle G 100g"` (`legibility: 1`)
   - `line-2`: `"1 Amul Butter 500g"` (`legibility: 1`)
   - `line-3`: `"1 Maggi"` (`legibility: 1`)
   - `line-4`: `"Amul Milk 1L"` (`legibility: 1`)
   - `line-5`: `"2 Dragon Fruit"` (`legibility: 1`)

2. **Parsed (`parseLine`):**
   - `line-1`: `productPhrase: "Parle G"`, `sizePhrase: "100g"`, `qty: 2`
   - `line-2`: `productPhrase: "Amul Butter"`, `sizePhrase: "500g"`, `qty: 1`
   - `line-3`: `productPhrase: "Maggi"`, `sizePhrase: null`, `qty: 1`
   - `line-4`: `productPhrase: "Amul Milk"`, `sizePhrase: "1l"`, `qty: null`
   - `line-5`: `productPhrase: "Dragon Fruit"`, `sizePhrase: null`, `qty: 2`

3. **Top 3 Match Candidates (`matchProduct`):**
   - `line-1`: `parle-g (1)`, `britannia-marie-gold (0.7267)`, `real-mango-juice (0.3962)`
   - `line-2`: `amul-butter (1)`, `amul-pure-ghee (0.4123)`, `amul-fresh-paneer (0.399)`
   - `line-3`: `maggi-masala-noodles (1)`, `britannia-marie-gold (0.7291)`, `india-gate-basmati-rice (0.576)`
   - `line-4`: `amul-taaza-milk (1)`, `amul-gold-milk (0.718)`, `amul-fresh-paneer (0.4845)`
   - `line-5`: `real-mango-juice (0.3204)`, `fortune-mustard-oil (0.1398)`, `dettol-original-soap (0.1261)`

4. **Resolved Status, Reasons, Confidence (`resolveLine`):**
   - `line-1`: `MATCHED` -> `parle-g-100g`, `qty: 2`, `₹10 * 2 = ₹20` (`overall: 1`)
   - `line-2`: `MATCHED` -> `amul-butter-500g`, `qty: 1`, `₹285 * 1 = ₹285` (`overall: 1`)
   - `line-3`: `NEEDS_CLARIFICATION` (`["MISSING_SIZE"]`, `overall: 1`) -> asks `"Which size for Maggi 2-Minute Masala Noodles?"`
   - `line-4`: `NEEDS_CLARIFICATION` (`["MISSING_QTY"]`, `overall: 1`) -> asks `"How many 1L of Amul Taaza Toned Milk?"`
   - `line-5`: `NOT_ON_LIST` (`["NOT_IN_CATALOG"]`, `overall: 0.3204` because `0.3204 < 0.5`)

5. **Final Order & Gate (`buildOrderFromLines` + `canConfirm`):**
   - `total`: `₹305` (`20 + 285`)
   - `summary`: `matched: 2, needsClarification: 2, notOnList: 1, edited: 0, totalLines: 5`
   - `gate`: `ok: false`, `blockingLineIds: ["line-3", "line-4", "line-5"]`

---

## E. Why No Silent Guessing

Every uncertainty is explicitly surfaced in `resolveLine` (`server/pipeline/resolve.ts`):
- `parsed.extractionConfidence < 0.55` -> `NEEDS_CLARIFICATION` (`UNREADABLE_TEXT`)
- `!top || top.score < 0.5` -> `NOT_ON_LIST` (`NOT_IN_CATALOG`)
- `top.score - second.score < 0.1` -> `NEEDS_CLARIFICATION` (`AMBIGUOUS_TOP2`)
- Multiple variants & no matching size -> `NEEDS_CLARIFICATION` (`MISSING_SIZE` / `SIZE_NOT_AVAILABLE`)
- `parsed.qty === null` -> `NEEDS_CLARIFICATION` (`MISSING_QTY`, never defaults to `1`)

And the server enforces the gate in `POST /api/orders/:id/confirm` (`server/app.ts`):
```ts
const gate = canConfirm(order, deps.catalogRepo);
if (!gate.ok) {
  res.status(409).json({
    error: "Order has unresolved lines and cannot be confirmed",
    ok: false,
    blockingLineIds: gate.blockingLineIds,
  });
  return;
}
```

---

## F. Honest Limitations & Future Improvements

- **In-memory store:** `OrderStore` (`server/orders/store.ts`) loses orders on server restart; next step is SQLite/Postgres persistence.
- **No timeouts/retries or image compression:** Large camera photos aren't resized before sending to Gemini, and API calls have no timeout/retry wrapper.
- **Small eval set:** `eval/images` currently has 3 synthetic images (and 1 untracked `MockImg_1.jpeg`); needs more real phone photos of handwritten lists.
- **Extra/hallucinated lines:** `eval/report.md` shows 1 extra line on `synthetic-block-caps` (`14.3%` silent-wrong rate on that synthetic run); needs tighter prompt/post-processing.
- **Fuzzy-only matching:** `Fuse.js` struggles on semantic synonyms not in `aliases[]`; could add token/embedding fallback gated by `MARGIN`.

---

## G. 20 Likely Interview Questions & Short Answers

1. **Why use Gemini Vision instead of Tesseract?**
   Handwritten grocery notes have cursive, slanted lines, and mixed units where Tesseract fails without heavy segmentation; Gemini reads the whole image contextually and outputs structured JSON with per-line `legibility`.
2. **Why not let Gemini pick the product from `catalog.json` directly?**
   To prevent silent guessing and keep matching deterministic, testable (`FakeExtractionService`), and auditable with exact `Fuse.js` scores and margin checks.
3. **What model does your code use, and how is it configured?**
   `GeminiExtractionService` (`server/pipeline/extract.ts`) reads `process.env.VISION_MODEL`, defaulting to `"gemini-3.8-flash"`, with `process.env.GEMINI_API_KEY`.
4. **How do you prevent the LLM from "fixing" typos into the wrong product?**
   `TRANSCRIPTION_SYSTEM_INSTRUCTION` explicitly says: `"Keep exact spelling, typos, abbreviations, numbers, and units as written"` and `"Do NOT correct spelling, expand abbreviations, or guess products."`
5. **What happens if the handwriting is unreadable?**
   The prompt asks the model to mark illegible sequences as `[?]` and return `legibility` (`0..1`). If `legibility < 0.55` (`MIN_LEGIBILITY` in `config.ts`), `resolveLine` forces `NEEDS_CLARIFICATION` with `UNREADABLE_TEXT`.
6. **How do you know the model didn't hallucinate a line?**
   Right now, we don't have automated bounding-box verification; we mitigate it by showing every line in the Review UI and measuring extra lines in `eval/metrics.ts` (`extraActualLines`).
7. **What if the model returns invalid JSON or misses fields?**
   `GeminiExtractionService.extract` uses `response_format` with `EXTRACTION_RESPONSE_JSON_SCHEMA`, then runs `JSON.parse(rawText)` and `ExtractionResultSchema.parse(parsedJson)` (Zod). Invalid output throws and Express returns HTTP `500`.
8. **Do you resize or compress images before sending to Gemini?**
   Not implemented yet; `multer` enforces a 10 MB limit (`server/app.ts`) and passes the raw buffer as base64.
9. **How do you handle timeouts and retries on the Gemini API?**
   Not implemented yet; currently a failed call surfaces as a `500` error. Adding an `AbortController` timeout and exponential backoff is next.
10. **What about cost and latency?**
    We default to Flash-class (`gemini-3.8-flash`), set `store: false`, and cache identical uploads by SHA-256 `imageHash` in `OrderStore` (`server/app.ts`) so re-uploads don't hit the API.
11. **How would you swap Gemini for another vision provider?**
    Implement the 1-method `ExtractionService` interface (`server/pipeline/extract.ts`) and pass it into `createApp({ catalogRepo, extractor })` (`server/app.ts`).
12. **When would classic OCR (Tesseract) be better than a Vision LLM?**
    For clean, high-DPI printed receipts or typed forms where offline execution, zero per-call cost, and deterministic character recognition matter.
13. **How do you measure OCR and end-to-end accuracy?**
    `eval/run.ts` and `eval/metrics.ts` align extracted lines to `eval/ground-truth/*.json` via Levenshtein similarity and track `extractionAccuracy`, `matchAccuracy`, `silentWrongRate`, and `overAskingRate`.
14. **How does `legibility` affect the final confidence score?**
    `computeOverallConfidence` (`server/pipeline/resolve.ts`) takes `Math.min(extraction, match) - marginPenalty`, so low legibility caps `confidence.overall`.
15. **What happens when `qty` is missing, like `"Amul Milk 1L"`?**
    `resolveLine` never defaults `qty` to `1`; it sets `NEEDS_CLARIFICATION` with `MISSING_QTY` and offers quick-pick options (`1, 2, 3, 5`).
16. **How do you handle two similar products in the catalog?**
    If `top.score - second.score < 0.1` (`MARGIN` in `config.ts`), `resolveLine` flags `AMBIGUOUS_TOP2` and asks the user to pick from the top 3 candidates.
17. **What if an item isn't in the catalog at all?**
    If `top.score < 0.5` (`MIN_SCORE` in `config.ts`), it's marked `NOT_ON_LIST` (`NOT_IN_CATALOG`) and blocks confirmation until the user maps it or removes it.
18. **How is the confirmation gate enforced on the backend?**
    `POST /api/orders/:id/confirm` (`server/app.ts`) runs `canConfirm(order, catalogRepo)` (`server/orders/gate.ts`) and returns HTTP `409` with `blockingLineIds` if any line is unresolved.
19. **What is the Phase 2 auto-confirm policy?**
    `server/policy/policy.ts` runs 9 safety checks (including `overall >= 0.85`, `legibility >= 0.75`, `total <= 5000`, `qty <= 20`, no duplicates, all in stock) in shadow mode by default, logging to `policy-audit.jsonl`.
20. **How do you test the pipeline without burning API credits?**
    Unit and API tests inject `FakeExtractionService` (`server/pipeline/extract.ts`), and `eval/run.ts` caches Gemini responses in `eval/cache/*.json`.
