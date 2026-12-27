# SnapOrder

SnapOrder turns photos of handwritten or printed grocery lists into reviewable orders for grocery shoppers.

## Problem

A photo of a shopping list can contain unclear names, sizes, or quantities. Entering each item manually takes time, and guessing can produce the wrong order. SnapOrder matches extracted lines to a catalog and lets the user resolve uncertain items before confirming.

## Key features

- Upload a grocery list image and review it alongside extracted lines.
- Extract text with Gemini or a local Ollama vision model.
- Parse quantities and sizes, then match product names and aliases against the catalog.
- Review clarification prompts, edit product variants and quantities, or remove lines.
- Show a cart total and allow confirmation when all remaining lines are resolved.
- Record policy decisions in a JSONL audit log. Automatic confirmation is disabled by default.

## Tech stack

| Choice | Purpose |
| --- | --- |
| React and Vite | Build the review interface and run the local client server. |
| Express and Multer | Serve the API and accept image uploads. |
| TypeScript and Zod | Share types and validate catalog, extraction, and order data. |
| Fuse.js | Rank catalog names and aliases by approximate match. |
| Gemini and Ollama | Provide alternative vision extraction backends. |
| Vitest | Run tests for the pipeline, API, and supporting logic. |

## Architecture

```mermaid
flowchart LR
  UI[React client] --> API[Express API]
  API --> Extract[Gemini or Ollama]
  Extract --> Pipeline[Parse and match]
  Catalog[JSON catalog] --> Pipeline
  Pipeline --> Order[Order store]
  API --> Order
  API --> Policy[Policy and audit log]
  API --> UI
```

The extractor returns text and legibility scores. The pipeline resolves lines against the catalog, and the API returns the order for review.

## Getting started

### Prerequisites

- Node.js 24 and npm.
- A Gemini API key for the default provider, or Ollama with a vision model for local extraction.

### Install

```bash
npm ci
cp .env.example .env
```

For Gemini, replace the dummy `GEMINI_API_KEY` in `.env` with your own key. Choose a model available to your account through `VISION_MODEL`.

For Ollama, start Ollama if it is not already running and pull the model.

```bash
ollama serve
```

In another terminal, run `ollama pull qwen2.5vl:7b`. Set `EXTRACTOR_PROVIDER=ollama` in `.env` and keep the Ollama settings from the example.

### Environment variables

The root [`.env.example`](.env.example) contains dummy configuration values. Keep your actual key in the local `.env` file.

| Variable | Purpose | Default or example |
| --- | --- | --- |
| `EXTRACTOR_PROVIDER` | Select `gemini` or `ollama`. | `gemini` |
| `GEMINI_API_KEY` | Key required for Gemini extraction. | `dummy-gemini-key` |
| `VISION_MODEL` | Gemini model name. | `gemini-3.8-flash` |
| `OLLAMA_HOST` | Ollama server address. | `http://localhost:11434` |
| `OLLAMA_MODEL` | Pulled model name, required for Ollama. | `qwen2.5vl:7b` |
| `OLLAMA_TIMEOUT_MS` | Extraction timeout in milliseconds. | `300000` in the example |
| `PORT` | Express listening port. | `3001` |
| `AUTO_CONFIRM_ENABLED` | Enable automatic confirmation when all policy rules pass. | `false` |
| `POLICY_AUDIT_LOG_PATH` | Override the audit file location. | `server/data/policy-audit.jsonl` by default |

### Run

Start the API and client in separate terminals from the project root.

```bash
npm run dev:server
```

```bash
npm run dev:client
```

Open `http://localhost:5173` and choose a list image. The Vite proxy forwards API requests to port 3001. If you change `PORT`, update the proxy target in `vite.config.ts` too.

### Checks and evaluation

```bash
npm test
npm run typecheck
npm run build:client
```

To evaluate extraction with Ollama, run `npm run eval -- --provider=ollama` after configuring the model. Add `--refresh` to rerun extraction instead of reusing cached results. Evaluation writes caches under `eval/cache` and updates `eval/report.md`.

## Folder structure

```text
client/src/         React screens, components, and API calls
server/             Express app and entry point
server/pipeline/    Extraction, parsing, matching, and resolution
server/catalog/     JSON catalog repository
server/data/        Catalog and default audit log location
server/orders/      Order storage, edits, and confirmation checks
server/policy/      Policy rules and audit logging
shared/             Shared schemas and types
eval/               Evaluation runner, images, ground truth, and caches
scripts/            Pipeline trace commands
```

## API endpoints

The current API does not require authentication.

| Method | Route | Purpose | Auth needed |
| --- | --- | --- | --- |
| GET | `/api/health` | Check that the API responds. | No |
| GET | `/api/catalog` | List products and variants. | No |
| POST | `/api/orders` | Upload a multipart `image` and create or retrieve an order. | No |
| GET | `/api/orders/:id` | Get an order and its confirmation status. | No |
| PATCH | `/api/orders/:id/lines/:lineId` | Set a line's product, variant, and quantity. | No |
| DELETE | `/api/orders/:id/lines/:lineId` | Remove a line from a draft. | No |
| POST | `/api/orders/:id/confirm` | Confirm a resolved order. | No |

## Engineering decisions and challenges

- **Separate extraction from resolution.** Vision models transcribe text and estimate legibility. Catalog matching and quantity parsing run in code so the same extracted lines can be tested without a model call.
- **Keep uncertainty visible.** Low legibility, close matches, missing sizes, and missing quantities produce review states. The confirmation check requires at least one resolved line and no unresolved lines.
- **Evaluate policy before enabling automatic confirmation.** By default, policy decisions are logged in shadow mode. Rules consider confidence, totals, quantities, duplicate products, and stock when available.

## Known limitations and next steps

- Orders and image deduplication live in memory and disappear when the server restarts. Persistent storage is a next step.
- The catalog comes from a local JSON file. A catalog management workflow could support updates without editing the file.
- The app has no account system or payment flow. Confirmation currently changes the order state in the running server.
