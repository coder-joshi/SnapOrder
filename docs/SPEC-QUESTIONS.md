# SnapOrder — Blocking Questions & Risk Log

> Ordered strictly from most critical blocker to least critical (maximum 15 questions).

---

## Contradictions

None found in [IDEA_RAW.txt](file:///e:/CODING/SnapOrder/docs/IDEA_RAW.txt).

---

## Questions (Ordered by Blocker Severity)

### 1. [NEEDS FACT] Vision model / provider (`VISION_MODEL`)
- **Who must answer**: Owner
- **Gap**: `Which vision model / provider (env var VISION_MODEL)?` — Building and testing the extraction stage (`photo -> extract (vision LLM, transcription only)`) is blocked until the target provider, SDK, and API key/env contract are known.

### 2. [NEEDS FACT] Handwritten order samples source & format
- **Who must answer**: Owner
- **Gap**: `>= 8 handwritten order images in different handwriting styles` and `Real handwriting photos vs synthetic fallback for the 8+ samples?` — Are real photos already collected, or must they be created/sourced, and what image formats/max file sizes must be accepted?

### 3. [NEEDS FACT] Catalog contents & pricing rules
- **Who must answer**: Owner
- **Gap**: `catalog of >= 50 products with sizes and prices` (`Indian kirana products, INR, aliases/abbreviations`) — Does a product list already exist, or should it be authored? Also, are prices per unit/pack/box (e.g., `Parle G 2 box`), and how do unit conversions (like `1 dozen eggs`) map to catalog prices?

### 4. [NEEDS FACT] `EDITED` status vs `canConfirm(order)` and `MATCHED`
- **Who must answer**: Owner
- **Gap**: Line statuses are `MATCHED | NEEDS_CLARIFICATION | NOT_ON_LIST | EDITED`. When a user edits a `NEEDS_CLARIFICATION` or `NOT_ON_LIST` line (or removes a `NOT_ON_LIST` line), does its status become `EDITED`, and does `canConfirm(order)` allow `EDITED` lines (or require removing/resolving `NOT_ON_LIST` lines)?

### 5. [NEEDS FACT] `NOT_ON_LIST` lines at order confirmation
- **Who must answer**: Owner
- **Gap**: `confirm the order only when every line is clear` and `Totals only count resolved lines.` — Can an order with a `NOT_ON_LIST` line be confirmed as-is (excluding it from the total), or must the user delete/replace every `NOT_ON_LIST` line before `canConfirm(order)` returns `ok`?

### 6. [NEEDS FACT] Summary metric definition (`how many lines were matched correctly`)
- **Who must answer**: Owner
- **Gap**: `Include a short summary of how many lines were matched correctly.` — Does "matched correctly" mean lines with initial status `MATCHED` (auto-matched without edits), or all resolved lines (`MATCHED` + `EDITED`) at confirmation time?

### 7. [NEEDS FACT] Non-order / blank / unreadable photos
- **Who must answer**: Owner
- **Gap**: Edge cases list `Crossed-out / illegible text, blank or non-order photo` and `Rotated, blurry, low-light photos`. What exact response/UI state should happen when 0 lines are extracted (e.g., error vs empty order vs retry prompt)?

### 8. [NEEDS FACT] Same product on multiple lines
- **Who must answer**: Owner
- **Gap**: Edge cases list `Same product on two lines`, while Phase 2 business rules list `no duplicates`. In Phase 1 (human review), should duplicate lines for the same product+size be merged, warned, or allowed?

### 9. Vague thresholds needing quantifiable numbers (`MIN_SCORE`, `MARGIN`, `MIN_LEGIBILITY`, `AUTO_THRESHOLD`)
- **Who must answer**: Owner
- **Gap**: Resolve rules use `"too low"`, `"too close"`, `"Low legibility"`, and Phase 2 uses `"stricter threshold"`, `"legibility above threshold"`. What initial numeric values (0 to 1) or tuning target should be used before the eval sweep?

### 10. Vague business rule limits (`max total`, `max qty`)
- **Who must answer**: Owner
- **Gap**: Phase 2 auto-confirm requires `business rules pass (max total, max qty, no duplicates, in stock, no not-on-list)`. What are the exact numeric limits for `max total` (INR) and `max qty`?

### 11. Vague performance/UX metrics (`work well on a phone`, `clean, scalable, not over-engineered`)
- **Who must answer**: Owner
- **Gap**: What concrete targets define `"work well on a phone"` (e.g., max upload size, target response latency, supported viewports beyond `360px`)?

### 12. [NEEDS FACT] Submission & demo hosting requirements
- **Who must answer**: Owner
- **Gap**: `Submission: via Google Form (https://forms.gle/hTRPXqv9awB1wJov9)` and `Hosting for the demo (free tier)?` — Is a live deployed URL required by the assignment, or is a GitHub repo + local run instructions sufficient? Also, what is the submission deadline?

### 13. ASSUMPTION: Currency, language, and script
- **Who must answer**: Owner
- **ASSUMPTION**: Handwritten orders are in English / Hinglish (Latin script) and prices are in `INR`, based on `Parle G 2 box`, `Surf 1kg 6`, and `Indian kirana products, INR`. Confirm if regional scripts (e.g., Devanagari) are out of scope.

### 14. ASSUMPTION: Phase 2 scope for initial build
- **Who must answer**: Owner
- **ASSUMPTION**: Phase 2 (`policy.decide`, `shadow mode`, `append-only audit log`, `idempotency by image hash`) is Milestone 5 and runs behind a `feature flag (default off)`, meaning Phase 1 review flow must be built and evaluated first. Confirm if Phase 2 must be implemented for the initial submission.

### 15. ASSUMPTION: `Order_from_a_Photo.pdf` contents
- **Who must answer**: Owner
- **ASSUMPTION**: All relevant requirements from `Order_from_a_Photo.pdf` are already captured in Section 3 of `IDEA_RAW.txt`, since `Order_from_a_Photo.pdf` is not in the workspace. Confirm if anything in the PDF is missing.

---

## Top 5 Riskiest Parts

1. **Zero silent-wrong rate vs. handwriting variability**: Achieving `silent-wrong rate = 0` across `>= 8 handwritten order images in different handwriting styles` (including rotated, blurry, low-light, crossed-out, and abbreviated lines) without ever guessing or leaking the catalog to the vision model.
2. **Vision transcription accuracy without catalog context**: Because the vision model never sees the catalog, phonetic misspellings (`"parle-gee"`), abbreviations (`"PG"`), and ambiguous numbers (`"sugar 1"`) depend heavily on transcription fidelity + deterministic alias/fuzzy matching.
3. **Ambiguous unit & pack-size pricing**: Handling mixed units (`"1 dozen eggs"`, `"2 box"`, `"1kg"`) and products with multiple sizes without silent defaults when pack/size conventions vary.
4. **Threshold calibration (`MIN_SCORE`, `MARGIN`, `MIN_LEGIBILITY`, `AUTO_THRESHOLD`)**: Too strict causes excessive `NEEDS_CLARIFICATION` friction; too loose risks silent wrong matches.
5. **Demo hosting & Vision API latency/cost on free tier**: Vision LLM calls on mobile-uploaded photos can hit free-tier timeouts, cold starts, or rate limits if image sizing/timeouts are not bounded.
