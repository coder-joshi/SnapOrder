# SnapOrder

Handwritten & printed grocery list OCR-to-order pipeline.

## Setup

1. Copy `.env.example` to `.env` and configure your extractor provider.
2. Start the server: `npm run dev:server`
3. Start the client: `npm run dev:client`

## Run fully local with Ollama

You can run vision extraction 100% locally with no API key and no internet connection using [Ollama](https://ollama.com).

1. **Install Ollama** from [ollama.com/download](https://ollama.com/download) and start it (`ollama serve`).
2. **Pull a vision model** (`qwen2.5vl:7b`):

   ```bash
   ollama pull qwen2.5vl:7b
   ```

3. **Set environment variables** in `.env`:

   ```env
   EXTRACTOR_PROVIDER=ollama
   OLLAMA_HOST=http://localhost:11434
   OLLAMA_MODEL=qwen2.5vl:7b
   OLLAMA_TIMEOUT_MS=300000
   ```

4. **Start the server**:

   ```bash
   npm run dev:server
   ```

   On boot, the server checks `GET /api/tags` to verify Ollama is running and `OLLAMA_MODEL` is pulled, then logs the active provider and model.

## Evaluate Qwen

With Ollama running and the model pulled, run `npm run eval -- --provider=ollama --refresh`. The evaluator writes model-specific extraction caches under `eval/cache` and updates `eval/report.md`. Remove `--refresh` to reuse cached results.
