# Codebase Analysis: SnapOrder

> Analyzed: 2026-12-16 | Mode: Standard | Scope: 20 read / 68 total files (10 test files, 69 tests passing)

## 1. Executive Summary
SnapOrder is a grocery shopping-list OCR-to-order web application that converts handwritten or printed list photos into structured, catalog-matched orders. A React 19 + Vite 7 frontend uploads list images to an Express 5 + TypeScript backend, which uses Google Gemini Vision (`@google/genai`) for verbatim line transcription, a deterministic parser + Fuse.js fuzzy matcher + variant/quantity resolver, and a rule-based auto-confirmation policy with JSONL audit logging. There is no database: orders live in an in-memory `Map` and the product catalog is loaded from `server/data/catalog.json`. Code health is strong on the backend/pipeline (strict TypeScript, Zod contracts, 69 passing Vitest unit/integration tests), with main gaps around production static serving, in-memory persistence, missing `.env.example`, and zero client tests.

## 2. High-Level Architecture
```mermaid
flowchart LR
  User["User Browser (React 19 + Vite)"] -->|"POST /api/orders (multipart image)"| Express["Express 5 API (server/app.ts)"]
  User -->|"GET/PATCH/DELETE/POST /api/orders/:id/*"| Express
  Express -->|"SHA-256 dedupe & CRUD"| Store["In-Memory OrderStore"]
  Express -->|"read once at boot"| Catalog["JsonCatalogRepository (catalog.json)"]
  Express -->|"runOrderPipeline()"| Extract["GeminiExtractionService (@google/genai)"]
  Extract -->|"rawLines[]"| Pipeline["parseLine -> matchProduct (Fuse.js) -> resolveLine"]
  Pipeline -->|"Order (DRAFT)"| Policy["Policy Engine (decide)"]
  Policy -->|"append JSONL"| Audit["JsonlAuditLogger (policy-audit.jsonl)"]
```
**Key nodes:**
- `server/index.ts` -> boots `JsonCatalogRepository`, `GeminiExtractionService`, `createApp`
- `server/app.ts:createApp` -> HTTP routes, Multer upload, SHA-256 dedupe, policy shadow/auto-confirm
- `server/pipeline/buildOrder.ts:runOrderPipeline` -> `extract` -> `parseLine` -> `matchProduct` -> `resolveLine`
- `server/orders/gate.ts:canConfirm` & `server/orders/mutations.ts:applyEdit|removeLine` -> confirmation gate & draft edits
- `client/src/App.tsx:App` & `client/src/api.ts` -> upload & line-by-line review UI

## 3. Tech Stack Matrix
| Layer | Technology | Version | Evidence |
|---|---|---|---|
| Frontend | React + Vite | `^19.3.1` / `^7.3.8` | `client/src/main.tsx`, `vite.config.ts` |
| Backend | Express + Node (ESM TS) | `^5.3.0` / Node `--env-file-if-exists` | `server/app.ts`, `package.json:L8` |
| Vision OCR | `@google/genai` | `^3.10.0` | `server/pipeline/extract.ts:L1` |
| Fuzzy Match | `fuse.js` | `^7.5.0` | `server/pipeline/match.ts:L1` |
| Validation | `zod` | `^3.24.2` | `shared/schemas.ts:L1` |
| Testing | `vitest` | `^3.0.8` | `vitest.config.ts` |
| Language | TypeScript | `^5.8.2` | `tsconfig.json` |

## 3a. Dependency Breakdown
| Package | Version | What it is | Used for in this repo | Evidence (`file`, count) |
|---|---|---|---|---|
| `@google/genai` | `^3.10.0` | Official Google Gemini JS SDK | Vision OCR via `client.interactions.create` | `server/pipeline/extract.ts` (1 file) |
| `express` | `^5.3.0` | Node.js HTTP web framework | REST API routing, JSON parsing, error middleware | `server/app.ts` (1 file) |
| `fuse.js` | `^7.5.0` | Lightweight fuzzy-search library | Product name + alias matching (`limit: 3`) | `server/pipeline/match.ts` (1 file) |
| `multer` | `^2.5.0` | Multipart/form-data middleware | In-memory image upload (`10MB` limit) | `server/app.ts` (1 file) |
| `react` / `react-dom` | `^19.3.1` | UI component library & DOM renderer | Upload & order review SPA | `client/src/*.tsx` (5 files) |
| `zod` | `^3.24.2` | Runtime schema validation & TS inference | Shared domain schemas, API body & eval validation | `shared/schemas.ts`, `server/app.ts`, `server/pipeline/extract.ts`, `eval/metrics.ts` (4 files) |

**Dev tooling (grouped):** `typescript` (`^5.8.2`) + `@types/*` (`express`, `multer`, `node`, `react`, `react-dom`) for `tsc --noEmit` (`tsconfig.json`, `client/tsconfig.json`); `vite` (`^7.3.8`) + `@vitejs/plugin-react` (`^5.2.0`) for dev server & `/api` proxy (`vite.config.ts`); `vitest` (`^3.0.8`) for unit/integration tests (`vitest.config.ts`).
**Unused / suspicious:** `0` unused runtime deps, `0` missing from `package.json`.

## 4. Repository Map
```text
SnapOrder/
├── client/             # React 19 + Vite SPA (UploadScreen, LineCard, ReviewFooter, api.ts)
├── server/             # Express 5 API, catalog, order store/gate/mutations, pipeline, policy
│   ├── catalog/        # JsonCatalogRepository loading server/data/catalog.json
│   ├── data/           # Static catalog.json & append-only policy-audit.jsonl
│   ├── orders/         # OrderStore (in-memory), canConfirm gate, applyEdit/removeLine
│   ├── pipeline/       # Gemini extract -> parseLine -> matchProduct -> resolveLine
│   └── policy/         # Auto-confirm rule engine (decide) & JsonlAuditLogger
├── shared/             # Zod schemas & TS types shared between client and server
├── eval/               # Offline OCR/pipeline evaluation runner, ground-truth, cache, metrics
└── docs/               # Product/design docs (BRIEF, SPEC, TOKENS, WIREFRAMES, etc.)
```

## 5. Entry Points & Bootstrapping
| Entry | File:Symbol | Trigger | Boots |
|---|---|---|---|
| Backend server | `server/index.ts` | `npm run dev:server` | `JsonCatalogRepository`, `GeminiExtractionService`, `createApp`, `app.listen(3001)` |
| Frontend SPA | `client/src/main.tsx` | `npm run dev:client` (Vite) | `createRoot(#root)` -> `<App />` -> `fetchCatalog()` |
| Eval CLI | `eval/run.ts:main` | `npm run eval` | Loads `eval/images` + `eval/ground-truth` + `eval/cache`, runs pipeline + sweep |

**Init sequence (server):**
1. `server/index.ts:L5-L7` reads `PORT` (default `3001`), instantiates `JsonCatalogRepository` (sync `readFileSync` on `catalog.json`) and `GeminiExtractionService` (requires `GEMINI_API_KEY`).
2. `server/index.ts:L9` calls `createApp({ catalogRepo, extractor })` (`server/app.ts:L55`), initializing `OrderStore`, `DEFAULT_POLICY_CONFIG`, `createDefaultPolicyRules`, `JsonlAuditLogger`, `multer` (`memoryStorage`, 10MB), and `express.json()`.
3. `server/index.ts:L11` binds HTTP listener.

## 6. Data Layer & State
```mermaid
erDiagram
  Order ||--o{ OrderLine : contains
  OrderLine ||--|| ParsedLine : has
  OrderLine ||--o{ Candidate : ranks
  OrderLine ||--o| ResolvedLine : resolves_to
  OrderLine ||--o| Clarification : prompts
  Product ||--|{ Variant : offers
  ResolvedLine }o--|| Product : references
  ResolvedLine }o--|| Variant : references
```
- **Persistence:** None. `OrderStore` (`server/orders/store.ts:L3-L5`) holds `orders: Map<string, Order>` and `imageHashToOrderId: Map<string, string>` in process memory.
- **Catalog:** `JsonCatalogRepository` (`server/catalog/repository.ts:L21-L27`) parses `server/data/catalog.json` against `CatalogSchema` once at startup and indexes `productById` and `variantById`.
- **Audit Log:** `JsonlAuditLogger` (`server/policy/audit.ts:L34-L43`) appends one JSON line per `POST /api/orders` to `server/data/policy-audit.jsonl` (or `POLICY_AUDIT_LOG_PATH`).
- **Client State:** Local React `useState` in `client/src/App.tsx:L17-L22` (`catalog`, `order`, `gate`, `uploading`, `busy`, `error`).

## 7. API Surface
| Method | Path / Group | Auth | Handler (`file:symbol`) | Notes |
|---|---|---|---|---|
| `GET` | `/api/health` | None | `server/app.ts:L73` | Returns `{ ok: true }` |
| `GET` | `/api/catalog` | None | `server/app.ts:L77` | Returns `Product[]` from `catalogRepo.all()` |
| `POST` | `/api/orders` | None | `server/app.ts:L81` | Multipart `image` (10MB max); SHA-256 dedupe (`200` cached / `201` new `Order`) |
| `GET` | `/api/orders/:id` | None | `server/app.ts:L141` | Returns `{ order, gate }` or `404` |
| `PATCH` | `/api/orders/:id/lines/:lineId` | None | `server/app.ts:L153` | Validates `LineEditBodySchema`; sets line `EDITED`/`USER` (`409` if confirmed) |
| `DELETE` | `/api/orders/:id/lines/:lineId` | None | `server/app.ts:L190` | Removes line, recomputes total/summary (`409` if confirmed) |
| `POST` | `/api/orders/:id/confirm` | None | `server/app.ts:L213` | Checks `canConfirm`; `409` with `blockingLineIds` or `200` `CONFIRMED`/`USER` |

## 8. Critical End-to-End Workflows
### 8.1 Image Upload -> OCR -> Resolution -> Policy Shadow/Auto-Confirm
```mermaid
sequenceDiagram
  participant C as Client (api.ts)
  participant A as Express (app.ts)
  participant E as GeminiExtractionService
  participant P as Pipeline (parse/match/resolve)
  participant Pol as Policy (decide + audit)
  C->>A: POST /api/orders (multipart image)
  A->>A: SHA-256 hash -> check OrderStore
  alt Cache miss
    A->>E: extract(buffer, mimeType)
    E-->>A: rawLines[{ text, legibility }]
    A->>P: buildOrderFromLines(rawLines, catalog)
    P-->>A: Order (state: DRAFT)
    A->>Pol: decide(order, policyRules) + auditLogger.log()
    opt AUTO_CONFIRM_ENABLED=true & decision=AUTO_CONFIRM
      A->>A: set state=CONFIRMED, confirmationSource=AUTO
    end
    A->>A: store.setWithImageHash(order, hash)
    A-->>C: 201 Order
  end
  C->>A: GET /api/orders/:id
  A-->>C: 200 { order, gate }
```
- **Trace:** `client/src/api.ts:uploadOrderImage` -> `server/app.ts:L81` -> `server/pipeline/buildOrder.ts:runOrderPipeline` -> `extract.ts:extract` -> `parse.ts:parseLine` -> `match.ts:matchProduct` -> `resolve.ts:resolveLine` -> `policy.ts:decide` -> `audit.ts:buildAuditEntry`.
- **Guards & Side Effects:** `resolveLine` (`server/pipeline/resolve.ts:L114-L215`) enforces `MIN_LEGIBILITY` (`0.55`), `MIN_SCORE` (`0.5`), `MARGIN` (`0.1`), variant match, and explicit qty (never defaults to `1`). Policy runs 9 rules (`AUTO_THRESHOLD: 0.85`, `MIN_LEGIBILITY: 0.75`, `MAX_ORDER_TOTAL: 5000`, `MAX_QTY_PER_LINE: 20`, no duplicate products, all variants in stock).

### 8.2 Line Clarification / Edit & Confirmation Gate
- **Trace:** `client/src/App.tsx:handleEdit|handleRemove|handleConfirm` -> `PATCH/DELETE /api/orders/:id/lines/:lineId` -> `server/orders/mutations.ts:applyEdit|removeLine` -> `server/orders/gate.ts:canConfirm` -> `POST /api/orders/:id/confirm`.
- **Guards & Side Effects:** `applyEdit` and `removeLine` reject `state !== "DRAFT"` with `409`. `canConfirm` requires `lines.length > 0` and every line `MATCHED` or `EDITED` with a valid `(productId, variantId)` in `catalogRepo` and `qty > 0`.

## 9. Integrations, Infrastructure & Setup
- **External services:** Google Gemini API (`@google/genai` `interactions.create`, default model `gemini-3.8-flash`).
- **Env vars:**
  | Name | Purpose | Used in | Required? |
  |---|---|---|---|
  | `GEMINI_API_KEY` | Auth for `GoogleGenAI` client | `server/pipeline/extract.ts:L95` | Yes (runtime OCR) |
  | `VISION_MODEL` | Override Gemini model | `server/pipeline/extract.ts:L86`, `eval/run.ts:L127` | No (`gemini-3.8-flash`) |
  | `PORT` | Express listen port | `server/index.ts:L5` | No (`3001`) |
  | `AUTO_CONFIRM_ENABLED` | Enable live auto-confirm (`"true"`) | `server/app.ts:L62` | No (`false`, shadow mode) |
  | `POLICY_AUDIT_LOG_PATH` | Override JSONL audit file path | `server/app.ts:L65` | No (`server/data/policy-audit.jsonl`) |
- **Quickstart:** `npm run dev:server` (port 3001) + `npm run dev:client` (port 5173, proxies `/api`). Tests: `npm test` (`vitest run`). Typecheck: `npm run typecheck`.

## 10. Gotchas & Non-Obvious Coupling
- **Shadow mode by default (`server/app.ts:L61-L62, L111-L131`):** Unless `AUTO_CONFIRM_ENABLED=true`, `POST /api/orders` logs `AUTO_CONFIRM` to `policy-audit.jsonl` and stdout but leaves `order.state = "DRAFT"`.
- **Ambiguous trailing numbers (`server/pipeline/parse.ts:L155-L164`):** A trailing number without `sizePhrase` or `qty` (e.g., `"sugar 1"`) is intentionally stripped from `productPhrase` and leaves both `qty` and `sizePhrase` as `null`, forcing `NEEDS_CLARIFICATION`.
- **SHA-256 image cache (`server/app.ts:L91-L98`):** Re-uploading identical image bytes returns `200` with the existing `Order` (including prior edits/confirmations) instead of creating a new draft.
- **No static serving (`server/app.ts`, `package.json`):** `npm run build:client` builds `dist/client`, but Express has no `express.static` fallback or `start` script.

## 11. Bugs, Security Risks, Tech Debt & Unknowns
| Type | Severity | Location (`file:line`) | Description |
|---|---|---|---|
| Security | High | `server/app.ts:L81-L241` | No authentication, authorization, or rate limiting on `/api/orders*` (unbounded paid Gemini API calls + anyone with `orderId` can mutate/confirm). |
| Bug / Risk | Medium | `server/app.ts:L66-L69, L243-L251` | `multer` lacks a `fileFilter` for image MIME types, and `MulterError` (e.g. >10MB upload) falls through to `500` instead of `400`/`413`. |
| Tech Debt | Medium | `server/orders/store.ts:L3-L5` | In-memory `Map` loses all orders on restart and breaks horizontal scaling. |
| Doc Mismatch | Medium | Repo root | `.env` exists but `.env.example` is missing; env vars are only discoverable by grepping source. |
| Tech Debt | Low | `client/src/api.ts:L45-L52` | `uploadOrderImage` performs two requests (`POST /api/orders` then `GET /api/orders/:id`) because `POST` returns `Order` instead of `{ order, gate }`. |
| Bug / Coupling | Low | `server/policy/policy.ts:L100` | `ALL_VARIANTS_IN_STOCK` looks up `catalogRepo.getVariant(variantId)` by `variantId` alone, assuming global uniqueness across products. |
| Bug / Coupling | Low | `server/pipeline/resolve.ts:L17` | `normalizeVariantSize` regex omits `ltrs\|liter\|liters\|litre\|litres\|mls` supported by `server/pipeline/parse.ts:L13-L21`. |
| Tech Debt | Low | `server/pipeline/extract.ts:L99` | Casts `new GoogleGenAI(...) as unknown as GeminiClientLike`, bypassing SDK type checking on `interactions.create`. |
| Unknown / Gap | Low | `vitest.config.ts:L7` | `client/**/*.test.ts` is configured, but zero client/UI tests exist. |

## 12. Recommended First Fixes & Coverage
- **Top 3 Actionable Fixes:**
  1. Add `.env.example` documenting `GEMINI_API_KEY`, `VISION_MODEL`, `PORT`, `AUTO_CONFIRM_ENABLED`, and `POLICY_AUDIT_LOG_PATH`.
  2. Add `multer` `fileFilter` (allow `image/*` only) + explicit `MulterError` handling (`400`/`413`) in `server/app.ts`.
  3. Add rate limiting / basic auth or session scoping on `/api/orders*` before any public deployment, and persist `OrderStore` to SQLite/JSON if durability across restarts is needed.
- **Coverage:** Fully read (`20`) | Pattern-matched / export-scanned (`8`: `store.ts`, `repository.ts`, `audit.ts`, `eval/run.ts`, `eval/metrics.ts`, `LineCard.tsx`, `ReviewFooter.tsx`, `UploadScreen.tsx`) | Skipped (`40`: test files, `docs/*`, `eval/images/*`, `eval/cache/*`, `eval/ground-truth/*`, `catalog.json`, `policy-audit.jsonl`, lock/config).
