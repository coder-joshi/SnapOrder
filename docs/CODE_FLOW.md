# SnapOrder — Code Flow Guide

## A. Big Picture

SnapOrder turns a photo of a handwritten grocery list into a verified, priced order.  
The `[extractor (GeminiExtractionService)]` is the **only AI step**—it transcribes text and scores legibility (`0..1`).  
Every step after that—parsing quantities/sizes, fuzzy-matching the catalog, checking ambiguity, and gating confirmation—is **deterministic TypeScript**.  
If any line is unreadable, missing a size/quantity, or ambiguous, the server forces human review and blocks confirmation with HTTP `409`.

```mermaid
flowchart LR
  C["Client (React App.tsx)"] -->|"POST /api/orders (multipart image)"| API["Express API (server/app.ts)"]
  API -->|"AI: base64 image"| EX["Extractor (GeminiExtractionService)"]
  EX -->|"rawLines[]"| PA["Parser (parseLine)"]
  PA -->|"ParsedLine"| MA["Matcher (Fuse.js)"]
  MA -->|"Top 3 Candidates"| RE["Resolver (resolveLine)"]
  RE -->|"OrderLine[]"| BO["Order Builder (buildOrderFromLines)"]
  BO -->|"Order + Policy Shadow Log"| ST["OrderStore (in-memory Map)"]
  ST -->|"JSON Order + Gate"| C
```

---

## B. Boot Sequence (`npm run dev:server` & `npm run dev:client`)

```ts
// server/index.ts:1-13
const port = Number(process.env.PORT ?? 3001);
const catalogRepo = new JsonCatalogRepository();
const extractor = new GeminiExtractionService();

const app = createApp({ catalogRepo, extractor });

app.listen(port, () => {
  console.log(`SnapOrder server listening on http://localhost:${port}`);
});
```

1. **Backend (`npm run dev:server` -> `server/index.ts:1-13`):**
   - `JsonCatalogRepository` (`server/catalog/repository.ts:21-45`) reads `server/data/catalog.json`, validates it with `CatalogSchema`, and builds `productById` and `variantById` maps.
   - `GeminiExtractionService` (`server/pipeline/extract.ts:81-101`) reads `VISION_MODEL` (default `"gemini-3.8-flash"`) and `GEMINI_API_KEY`.
   - `createApp` (`server/app.ts:55-69`) creates an in-memory `OrderStore`, loads Phase 2 `policyRules`, sets up `JsonlAuditLogger`, and configures `multer` (`memoryStorage`, 10 MB limit).
   - Express listens on `http://localhost:3001`.

```ts
// vite.config.ts:4-15
export default defineConfig({
  root: "client",
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:3001", changeOrigin: true },
    },
  },
});
```

2. **Frontend (`npm run dev:client` -> `vite.config.ts:4-15`):**
   - Vite serves `client/` on `http://localhost:5173`.
   - Any browser `fetch("/api/...")` is proxied to `http://localhost:3001`.
   - On mount, `[client (App.tsx:24-30)]` calls `fetchCatalog()` (`client/src/api.ts:36-39`) to load products for dropdowns.

---

## C. Trace 1: Photo Upload -> `"1 Maggi"` -> Review UI

We trace `"1 Maggi"` from `eval/images/synthetic-cursive.png` (cached in `eval/cache/synthetic-cursive.json`).

### 1. Client Upload (`UploadScreen.tsx` -> `api.ts`)

```ts
// client/src/api.ts:41-53
export async function uploadOrderImage(file: File): Promise<OrderWithGate> {
  const form = new FormData();
  form.append("image", file);

  const createRes = await fetch("/api/orders", { method: "POST", body: form });
  const order = await parseJson<Order>(createRes);

  const gateRes = await fetch(`/api/orders/${encodeURIComponent(order.orderId)}`);
  return parseJson<OrderWithGate>(gateRes);
}
```

- User picks a photo in `UploadScreen` (`client/src/components/UploadScreen.tsx:12-18`), triggering `handleUpload` (`client/src/App.tsx:32-44`).
- `uploadOrderImage` sends `multipart/form-data` with field `"image"` to `POST /api/orders`, then fetches `GET /api/orders/:id` to get `{ order, gate }`.

### 2. Server Entry (`POST /api/orders` in `server/app.ts:81-108`)

```ts
// server/app.ts:86-98
if (!req.file) {
  res.status(400).json({ error: "Image file is required (field: image)" });
  return;
}
const imageHash = createHash("sha256").update(req.file.buffer).digest("hex");
const existing = orderStore.getByImageHash(imageHash);
if (existing) {
  res.status(200).json(existing);
  return;
}
```

- **Multer** (`server/app.ts:66-69`): parses multipart upload into `req.file.buffer` (max 10 MB).
- **SHA-256 cache** (`server/app.ts:91-98`): hashes `req.file.buffer`. If already seen in `OrderStore`, returns the cached `Order` (`200`) without calling Gemini.
- **Image resize/compression:** **Not implemented** (raw buffer goes straight to extractor).

> **Concept: Content-Hash Caching (SHA-256)**
> - **Analogy:** Like checking a coat-check ticket number before making a new coat.
> - **Definition:** Hashing the raw file bytes to produce a fixed-length fingerprint used as a cache key.
> - **Use case:** Avoiding duplicate paid API calls when a user re-uploads the same photo.
> - **Where it fails:** Re-saving or slightly cropping the same photo changes its bytes and misses the cache.
> - **When to use:** Idempotent expensive operations (vision/LLM calls).
> - **When NOT to use:** When you need perceptual similarity across re-compressed photos.

### 3. Pipeline (`runOrderPipeline` in `server/pipeline/buildOrder.ts:58-78`)

#### Step 3a: Extract (`GeminiExtractionService.extract` in `server/pipeline/extract.ts:103-140`)

```ts
// server/pipeline/extract.ts:111-139
const interaction = await this.client.interactions.create({
  model: this.model,
  system_instruction: TRANSCRIPTION_SYSTEM_INSTRUCTION,
  input: [
    { type: "text", text: "Transcribe every line from this shopping list image verbatim." },
    { type: "image", data: imageBuffer.toString("base64"), mime_type: mimeType },
  ],
  response_format: {
    type: "text",
    mime_type: "application/json",
    schema: EXTRACTION_RESPONSE_JSON_SCHEMA as unknown as Record<string, unknown>,
  },
  store: false,
});
```

- **Input:** `Buffer` + `mimeType`.
- **Output:** `{ rawLines: [{ text: string, legibility: number }] }`.
- **Real value for `"1 Maggi"`:** `{ text: "1 Maggi", legibility: 1 }`.

> **Concept: Vision LLM with Structured Output**
> - **Analogy:** A human reader who reads a messy note and fills out a strict form instead of writing a paragraph.
> - **Definition:** A multimodal transformer that reads image + text instructions and outputs JSON constrained to a JSON Schema.
> - **Use case:** Messy handwriting, slanted lines, mixed units.
> - **Where it fails:** Blurry text, crossed-out lines, or LLM autocorrecting weird spellings.
> - **When to use:** Unstructured handwritten photos.
> - **When NOT to use:** Clean printed barcodes/PDFs where classic OCR is faster and free.

#### Step 3b: Parse (`parseLine` in `server/pipeline/parse.ts:69-186`)

```ts
// server/pipeline/parse.ts:167-175
const leadingNumRe = /^(\d+(?:\.\d+)?)\s+/;
const leadingNumMatch = text.match(leadingNumRe);
if (leadingNumMatch && qty === null) {
  qty = Number(leadingNumMatch[1]);
  text = text.slice(leadingNumMatch[0].length).trim();
}
const productPhrase = text.replace(/\s+/g, " ").trim();
```

- **Input:** `"1 Maggi"`, `{ lineId: "line-3", extractionConfidence: 1 }`.
- **Output (`ParsedLine`):** `{ lineId: "line-3", rawText: "1 Maggi", productPhrase: "Maggi", sizePhrase: null, qty: 1, unitPhrase: null, extractionConfidence: 1 }`.

> **Concept: Deterministic Regex Parsing**
> - **Analogy:** A cookie-cutter that always stamps out the same shapes from a string.
> - **Definition:** Rule-based pattern matching that splits numbers, size units (`kg`, `g`, `l`, `ml`), and count units (`pkt`, `dozen`) from the product name.
> - **Use case:** Turning `"2x tata namak 1kg"` into structured `qty`, `sizePhrase`, and `productPhrase`.
> - **Where it fails:** Unusual phrasing not covered by the regexes (e.g. `"half kilo"`).
> - **When to use:** Predictable, testable extraction of units/numbers.
> - **When NOT to use:** Free-form sentences with complex grammar.

#### Step 3c: Match (`matchProduct` in `server/pipeline/match.ts:32-63`)

```ts
// server/pipeline/match.ts:43-62
const fuse = new Fuse(docs, {
  keys: [
    { name: "normalizedName", weight: 1 },
    { name: "normalizedAliases", weight: 1 },
  ],
  includeScore: true,
  ignoreLocation: false,
  threshold: 0.6,
});
const results = fuse.search(query, { limit: 3 });
return results.map((result) => ({
  productId: result.item.id,
  score: Number(Math.max(0, Math.min(1, 1 - (result.score ?? 1))).toFixed(4)),
}));
```

- **Input:** `productPhrase: "Maggi"`, `Catalog` (from `catalog.json`).
- **Output:** Top 3 `Candidate[]` with similarity `1 - fuseScore`.
- **Real value:** `[{ productId: "maggi-masala-noodles", score: 1 }, { productId: "britannia-marie-gold", score: 0.7291 }, { productId: "india-gate-basmati-rice", score: 0.576 }]`.

> **Concept: Fuzzy String Matching (`Fuse.js`)**
> - **Analogy:** A spell-checker that ranks the closest dictionary words by edit distance.
> - **Definition:** Approximate string matching (Bitap algorithm) that scores how close a query is to product names and aliases.
> - **Use case:** Matching `"maggie"` or `"ashirvad atta"` to catalog items.
> - **Where it fails:** True synonyms not listed in `aliases[]` (e.g. `"soda"` vs `"cola"`).
> - **When to use:** Small-to-medium catalogs with known typos and aliases.
> - **When NOT to use:** Semantic search across thousands of unaliased SKUs.

#### Step 3d: Resolve (`resolveLine` in `server/pipeline/resolve.ts:89-233`)

```ts
// server/pipeline/resolve.ts:178-198
const { variant, reason: variantReason } = matchVariant(product, parsed);
if (!variant && variantReason) {
  const reasons: ReasonCode[] = [variantReason];
  if (parsed.qty === null) reasons.push("MISSING_QTY");
  ...
  return makeLine({
    status: "NEEDS_CLARIFICATION",
    reasons,
    resolved: null,
    clarification: { question, options: variantOptions(product) },
  });
}
```

- **Input:** `ParsedLine`, `Candidate[]`, `Catalog`, `DEFAULT_PIPELINE_CONFIG` (`server/pipeline/config.ts:7-11`).
- **Real value for `"1 Maggi"`:** `maggi-masala-noodles` has 3 variants (`70g`, `280g`, `560g`) and `sizePhrase` is `null`, so `matchVariant` returns `MISSING_SIZE` -> `status: "NEEDS_CLARIFICATION"`, `confidence: { extraction: 1, match: 1, overall: 1 }`.

> **Concept: Confidence & Margin Gating**
> - **Analogy:** A cautious cashier who asks "small or large?" instead of guessing.
> - **Definition:** Deterministic threshold rules (`MIN_SCORE`, `MARGIN`, `MIN_LEGIBILITY`) that route uncertain lines to `NEEDS_CLARIFICATION` or `NOT_ON_LIST`.
> - **Use case:** Preventing wrong items from silently entering an order.
> - **Where it fails:** If thresholds are too strict, users get too many questions (`overAskingRate`).
> - **When to use:** Any user-facing order or financial workflow.
> - **When NOT to use:** Purely exploratory search where approximate results are fine.

### 4. Order Built (`buildOrderFromLines` in `server/pipeline/buildOrder.ts:21-56`)

- Sums `line.resolved?.lineTotal ?? 0` into `order.total` (`305` for `synthetic-cursive.png`).
- Counts statuses into `order.summary` (`{ matched: 2, needsClarification: 2, notOnList: 1, edited: 0, totalLines: 5 }`) with `state: "DRAFT"`.

### 5. Policy Decide + Audit Log (`server/app.ts:110-131`, `server/policy/policy.ts:36-122`)

- Calls `decide(order, policyRules)` and writes an entry via `JsonlAuditLogger` (`server/policy/audit.ts`).
- Runs in **shadow mode** by default (`AUTO_CONFIRM_ENABLED !== "true"`): logs `[policy:shadow]` to console/JSONL, keeps `state: "DRAFT"`.

### 6. Store & Respond (`server/app.ts:133-134`)

- `orderStore.setWithImageHash(order, imageHash)` saves the order in `OrderStore` (`server/orders/store.ts:20-23`).
- Sends `201` JSON `Order` to client.

### 7. Client Renders (`LineCard.tsx` & `ReviewFooter.tsx`)

- `LineCard` (`client/src/components/LineCard.tsx:24-48`): `line.status` picks the badge (`Matched`, `Needs clarification`, `Not on list`, `Edited`); `line.clarification` renders quick-pick option buttons.
- `ReviewFooter` (`client/src/components/ReviewFooter.tsx:17-60`): `order.summary.matched + order.summary.edited` drives `"2 of 5 lines matched"`, `order.total` shows `₹305`, and `gate.ok` disables the **Confirm** button when `false`.

---

## D. Trace 2: User Fixes `"1 Maggi"` (Edit Flow)

1. User clicks `70g (₹14)` on `LineCard` -> calls `handleEdit` (`client/src/App.tsx:46-62`).
2. `editOrderLine` (`client/src/api.ts:55-69`) sends `PATCH /api/orders/:id/lines/line-3` with `{ productId: "maggi-masala-noodles", variantId: "maggi-70g", qty: 1 }`.
3. `server/app.ts:153-188` validates payload with `LineEditBodySchema`, then calls `applyEdit` (`server/orders/mutations.ts:47-111`).
4. `applyEdit` checks `order.state === "DRAFT"`, verifies `productId`/`variantId` in `catalogRepo`, sets `status: "EDITED"`, `source: "USER"`, `reasons: ["USER_EDITED"]`, `lineTotal: 14`, and recomputes `total` and `summary`.
5. Server stores updated order and returns `{ order, gate: canConfirm(...) }`. Client updates React state and re-renders.

---

## E. Trace 3: Confirm Order (`POST /api/orders/:id/confirm`)

1. User clicks **Confirm** -> `handleConfirm` (`client/src/App.tsx:79-95`) -> `confirmOrder` (`client/src/api.ts:84-92`) -> `POST /api/orders/:id/confirm`.
2. Server (`server/app.ts:213-241`) runs `canConfirm(order, deps.catalogRepo)` (`server/orders/gate.ts:40-56`).
3. If any line is not `MATCHED`/`EDITED` or lacks a valid `productId`/`variantId`/`qty > 0`, `canConfirm` returns `{ ok: false, blockingLineIds }` and the server returns **HTTP `409`**.
4. If `gate.ok === true`, the server sets `state: "CONFIRMED"`, `confirmationSource: "USER"` and returns **HTTP `200`**.
5. **Why re-check on the server when the UI button is disabled?** Anyone can call `POST /api/orders/:id/confirm` directly via `curl` or stale client state; the server is the source of truth for order integrity.

---

## F. Where Does Each Decision Happen?

| Decision | File : Function (Lines) | Threshold / Config Value | Example |
| --- | --- | --- | --- |
| Unreadable text | `server/pipeline/resolve.ts:resolveLine` (`114-130`) | `MIN_LEGIBILITY = 0.55` (`config.ts:10`) | `legibility: 0.4` -> `UNREADABLE_TEXT` |
| Not on list | `server/pipeline/resolve.ts:resolveLine` (`134-141`) | `MIN_SCORE = 0.5` (`config.ts:8`) | `"2 Dragon Fruit"` (`score: 0.3204`) -> `NOT_IN_CATALOG` |
| Ambiguous top 2 | `server/pipeline/resolve.ts:resolveLine` (`145-165`) | `MARGIN = 0.1` (`config.ts:9`) | `top - second < 0.1` -> `AMBIGUOUS_TOP2` |
| Size not available | `server/pipeline/resolve.ts:matchVariant` (`29-42`) | Exact variant size match | `"Maggi 999g"` -> `SIZE_NOT_AVAILABLE` |
| Missing size | `server/pipeline/resolve.ts:matchVariant` (`54-58`) | `variants.length > 1` & no `sizePhrase` | `"1 Maggi"` -> `MISSING_SIZE` |
| Missing qty | `server/pipeline/resolve.ts:resolveLine` (`201-215`) | `parsed.qty === null` | `"Amul Milk 1L"` -> `MISSING_QTY` |
| Matched | `server/pipeline/resolve.ts:resolveLine` (`221-232`) | All checks pass | `"2 Parle G 100g"` -> `MATCHED` |
| Edited | `server/orders/mutations.ts:applyEdit` (`89-102`) | Valid `productId`, `variantId`, `qty > 0` | User picks `70g` for Maggi -> `EDITED` |
| Auto-confirm | `server/policy/policy.ts:decide` (`36-122`) | `AUTO_THRESHOLD: 0.85`, `MIN_LEGIBILITY: 0.75`, `MAX_ORDER_TOTAL: 5000`, `MAX_QTY_PER_LINE: 20` | Shadow-logged (`AUTO_CONFIRM` or `REQUIRE_REVIEW`) |

---

## G. Data Shapes Cheat Sheet (`shared/schemas.ts`)

1. **`ParsedLine`** (`shared/schemas.ts:51-59`):
```json
{
  "lineId": "line-3",
  "rawText": "1 Maggi",
  "productPhrase": "Maggi",
  "sizePhrase": null,
  "qty": 1,
  "unitPhrase": null,
  "extractionConfidence": 1
}
```
Fields: `lineId` (unique per order), `rawText` (verbatim OCR text), `productPhrase` (text left for matcher), `sizePhrase`/`qty`/`unitPhrase` (parsed numbers/units), `extractionConfidence` (`legibility` from Gemini).

2. **`OrderLine`** (`shared/schemas.ts:107-118`):
```json
{
  "lineId": "line-3",
  "rawText": "1 Maggi",
  "parsed": { "...": "..." },
  "candidates": [{ "productId": "maggi-masala-noodles", "score": 1 }],
  "resolved": null,
  "confidence": { "extraction": 1, "match": 1, "overall": 1 },
  "status": "NEEDS_CLARIFICATION",
  "reasons": ["MISSING_SIZE"],
  "clarification": { "question": "Which size for Maggi 2-Minute Masala Noodles?", "options": ["..."] },
  "source": "AUTO"
}
```
Fields: `candidates` (top 3 from Fuse.js), `resolved` (`null` until matched/edited), `confidence` (`extraction`, `match`, `overall`), `status` & `reasons` (why it passed or blocked), `clarification` (UI prompt), `source` (`AUTO` or `USER`).

3. **`Order`** (`shared/schemas.ts:140-148`):
```json
{
  "orderId": "trace-synthetic-cursive",
  "imageRef": "synthetic-cursive.png",
  "lines": ["..."],
  "total": 305,
  "summary": { "matched": 2, "needsClarification": 2, "notOnList": 1, "edited": 0, "totalLines": 5 },
  "state": "DRAFT"
}
```
Fields: `total` (sum of `resolved.lineTotal` in `₹`), `summary` (counts by status), `state` (`DRAFT` or `CONFIRMED`).

---

## H. Files to Read First (In Order)

1. `shared/schemas.ts` — All core data types (`ParsedLine`, `OrderLine`, `Order`) and Zod schemas.
2. `server/pipeline/config.ts` — The 3 pipeline thresholds (`MIN_SCORE`, `MARGIN`, `MIN_LEGIBILITY`).
3. `server/pipeline/extract.ts` — Gemini Vision prompt, JSON schema, and `ExtractionService` interface.
4. `server/pipeline/parse.ts` — Regex rules that split qty, size, and product phrase.
5. `server/pipeline/match.ts` — `Fuse.js` fuzzy matching against `catalog.json` names + aliases.
6. `server/pipeline/resolve.ts` — Decision tree that produces `MATCHED`, `NEEDS_CLARIFICATION`, or `NOT_ON_LIST`.
7. `server/orders/gate.ts` & `server/app.ts` — Server routes, SHA-256 cache, and `409` confirm gate.
8. `client/src/App.tsx` — React state flow connecting `UploadScreen`, `LineCard`, and `ReviewFooter`.

---

## I. 10 Check-Your-Understanding Questions

1. What does `multer` do in `POST /api/orders`, and what is the upload size limit?
2. Why does `server/app.ts` compute a SHA-256 hash of `req.file.buffer`?
3. Does the Gemini model ever see `server/data/catalog.json`? Why or why not?
4. What happens in `parseLine` when a line has a trailing bare number with no size, like `"sugar 1"`?
5. How does `matchProduct` convert a `Fuse.js` score into a `0..1` similarity score?
6. In `resolveLine`, why does `"1 Maggi"` become `NEEDS_CLARIFICATION` even though `match` score is `1`?
7. What happens if `qty` is missing (`"Amul Milk 1L"`)—does the app default it to `1`?
8. How is `confidence.overall` calculated when `extraction = 0.8`, `top = 0.9`, `second = 0.85`?
9. Why does `POST /api/orders/:id/confirm` re-run `canConfirm()` if the UI Confirm button is already disabled?
10. What happens if Gemini hallucinates an extra line that wasn't on the paper?

<details>
<summary>Answers (click to reveal)</summary>

1. `multer` (`memoryStorage()`) parses `multipart/form-data` into `req.file.buffer` in RAM, capped at `10 * 1024 * 1024` (10 MB) (`server/app.ts:66-69`).
2. To cache orders by image content in `OrderStore` (`server/app.ts:91-98`) so re-uploading the exact same image returns `200` without calling Gemini again.
3. No. Keeping the catalog out of the prompt prevents silent guessing, keeps matching deterministic via `Fuse.js`, and lets tests use `FakeExtractionService`.
4. `parseLine` (`server/pipeline/parse.ts:151-164`) strips `"1"` from `productPhrase` and leaves `qty = null` and `sizePhrase = null` because it's ambiguous.
5. `similarity = Math.max(0, Math.min(1, 1 - fuseScore))` (`server/pipeline/match.ts:57`).
6. `maggi-masala-noodles` has 3 variants (`70g`, `280g`, `560g`) and `sizePhrase` is `null`, so `matchVariant` returns `MISSING_SIZE` (`server/pipeline/resolve.ts:54-58`).
7. No—`resolveLine` (`server/pipeline/resolve.ts:201-215`) never defaults `qty` to `1`; it forces `NEEDS_CLARIFICATION` (`MISSING_QTY`).
8. `marginPenalty = 0.1 - (0.9 - 0.85) = 0.05`; `overall = min(0.8, 0.9) - 0.05 = 0.75` (`server/pipeline/resolve.ts:69-87`).
9. Clients can be bypassed (`curl`, stale state); the server is the source of truth and returns HTTP `409` with `blockingLineIds` (`server/app.ts:220-228`).
10. It goes through `parseLine -> matchProduct -> resolveLine` like any other line. If it matches a catalog item with size+qty, it can become a silent-wrong `MATCHED` line (as seen in `eval/report.md` for `synthetic-block-caps`), so the user must catch and delete it on the Review UI.

</details>
