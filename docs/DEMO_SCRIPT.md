# SnapOrder — 5-Minute Live Demo Script

## Pre-Demo Setup (Before the Call)
1. Start backend & frontend in two terminals:
   ```bash
   npm run dev:server   # Express API on http://localhost:3001
   npm run dev:client   # Vite React UI on http://localhost:5173
   ```
2. Open `http://localhost:5173` in the browser and have a terminal ready at repo root (`e:\CODING\SnapOrder`).
3. Keep `eval/images/synthetic-cursive.png` (or your prepared handwritten photo with a typo, a missing size, and a not-on-list item) ready to upload.

---

## Minute-by-Minute Plan

### 0:00 – 0:45 | 1. Pitch & Upload (`UploadScreen.tsx`)
- **Click:** Show `UploadScreen` -> click **Take Photo / Choose Image** -> select the demo image (`eval/images/synthetic-cursive.png` or your handwritten photo).
- **Say:**
  > "SnapOrder turns a handwritten grocery list photo into a verified order. The key idea is **no silent guessing**: Gemini Vision only transcribes what's written and scores legibility. Every match, price, and safety check after that is deterministic TypeScript."

### 0:45 – 2:30 | 2. The "Wow" Path on the Review Screen (`LineCard.tsx` + `ReviewFooter.tsx`)
Point out each line type on the Review UI:

1. **Matched / Typo-tolerant line** (e.g., `2 Parle G 100g` or a misspelled alias like `maggie` -> `Maggi 2-Minute Masala Noodles`):
   - **Say:** "Gemini kept the raw spelling verbatim—it didn't see the catalog. `Fuse.js` matched it against `catalog.json` aliases deterministically."
2. **Missing Size** (e.g., `1 Maggi` -> `Needs clarification`, reason `MISSING_SIZE`):
   - **Click:** Pick a size option (e.g., `70g (₹14)`). Watch the badge flip to `Edited`, the line total update, and `ReviewFooter` decrement `"lines need attention"`.
   - **Say:** "Because Maggi has 3 pack sizes (`70g`, `280g`, `560g`), `resolveLine` refuses to guess `70g` and asks the user."
3. **Missing Quantity** (e.g., `Amul Milk 1L` -> `Needs clarification`, reason `MISSING_QTY`):
   - **Click:** Pick quantity `1` (or `2`).
   - **Say:** "It never defaults missing quantity to `1`—it blocks until confirmed."
4. **Not-on-list item** (e.g., `2 Dragon Fruit` -> `Not on list`, reason `NOT_IN_CATALOG`):
   - **Click:** Click **Remove** (calls `DELETE /api/orders/:id/lines/:lineId`) or map it manually.
   - **Say:** "Top match score was `0.3204`, below `MIN_SCORE = 0.5`, so it's flagged `NOT_ON_LIST`."
5. **Confirm Gate (`ReviewFooter.tsx` -> `POST /api/orders/:id/confirm`):**
   - **Say:** "Notice the **Confirm** button stayed disabled while any line was unresolved. Even if someone bypassed the UI, `canConfirm()` on the server returns HTTP `409`."
   - **Click:** Click **Confirm Order** once all lines are `Matched` or `Edited` -> order transitions to `CONFIRMED`.

### 2:30 – 4:15 | 3. Under the Hood (`scripts/demo-trace.ts`)
- **Run in terminal:**
  ```bash
  npm run demo:trace -- eval/images/synthetic-cursive.png
  ```
- **Walk through the 7 printed stages:**
  1. **Image info:** size + MIME type.
  2. **RAW extraction output:** exact JSON (`rawLines[]` with `text` and `legibility`). Point out that no product IDs or prices exist here.
  3. **Parsed fields:** `productPhrase`, `sizePhrase`, `qty` from `parseLine()`.
  4. **Top 3 match candidates:** `Fuse.js` similarity scores (`1 - fuseScore`) so the interviewer sees why `Dragon Fruit` (`0.3204 < 0.5`) was rejected.
  5. **Decision per line:** exact `status`, `reasons`, and `confidence` (`extraction`, `match`, `overall`).
  6. **Final order:** line totals and `₹` total.
  7. **Gate result:** `canConfirm: false` + `blockingLines`.

### 4:15 – 5:00 | 4. Eval Harness & Wrap-Up (`eval/report.md`)
- **Open/mention `eval/report.md`:**
  - **Say:** "I also built an eval harness (`npm run eval`) that tracks extraction accuracy, silent-wrong rate, and over-asking rate against ground-truth JSONs, plus a Phase 2 shadow-mode auto-confirm policy (`server/policy/policy.ts`). Happy to dive into the Gemini prompt or any part of the pipeline."

---

## Fallback Plan (If Live API Fails / Network Is Slow)
1. **For the terminal trace:** Run with `--cached` to reuse `eval/cache/synthetic-cursive.json` with zero network calls:
   ```bash
   npm run demo:trace -- eval/images/synthetic-cursive.png --cached
   ```
2. **For the UI:** If `POST /api/orders` times out or `GEMINI_API_KEY` hits quota:
   - Mention that `OrderStore` caches by SHA-256 `imageHash` for repeat uploads, and switch immediately to `npm run demo:trace -- eval/images/synthetic-cursive.png --cached` to show the exact 7-stage pipeline output.
   - Optionally run `npm test` (`74` tests across `11` files) to show the full test suite passing offline using `FakeExtractionService`.
