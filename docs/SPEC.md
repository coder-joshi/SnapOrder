# SnapOrder — Verbatim Specification

> Source of truth: [IDEA_RAW.txt](file:///e:/CODING/SnapOrder/docs/IDEA_RAW.txt) (`docs/IDEA-RAW.md`, `docs/vision/`, and `docs/brand/` do not exist).
> Title in raw file: `IDEA_RAW: Order from a Photo`
> Note in raw file: `Raw idea dump. Source: assignment PDF (Order_from_a_Photo.pdf) + my design decisions. Not a polished spec.`

---

## 1. Purpose and audience

- **Problem**:
  - `Small shop owners write orders on paper, in a hurry.`
  - Example provided:
    ```
    Parle G 2 box
    Surf 1kg 6
    ```
  - `A salesperson reads each line, works out what it means, and types it in again. Slow and error-prone.`
- **Purpose**:
  - `Take a photo of a handwritten order and turn it into a proper order (products, sizes, quantities, prices, total). Short names, typos, and missing details must be handled sensibly. The app must not guess; it asks when unsure.`
  - `Technical interview project, so the architecture should be clean, scalable, not over-engineered.`
  - `Design it so a later phase can skip human review (zero-intervention automation) when confidence is high and business rules pass.`

---

## 2. Users and roles

- **Small shop owners**: `Small shop owners write orders on paper, in a hurry.`
- **Salesperson**: `A salesperson reads each line, works out what it means, and types it in again.`
- **User (reviewer)**: `Ask the user when not sure (e.g. size missing). Must not guess.` / `Let the user change any line; confirm the order only when every line is clear.`
- **Note on authentication**: `No queues, microservices, auth, or ORM`

---

## 3. Pages and screens

- **Review UI**:
  - `Accept a photo of an order; work well on a phone.`
  - `Show each written line next to the chosen product, with quantity, price, and order total.`
  - `Let the user change any line; confirm the order only when every line is clear.`
  - `Include a short summary of how many lines were matched correctly.`
  - `Client: React + Vite (mobile-first, 360px)`

---

## 4. Features

### 4.1 Photo upload / order capture
Owner said: `"Accept a photo of an order; work well on a phone."`
Owner said: `"Take a photo of a handwritten order and turn it into a proper order (products, sizes, quantities, prices, total)."`

### 4.2 Vision / OCR transcription
Owner said: `"Use vision/OCR for the photo (not pdfplumber, which is for digital PDFs) plus deterministic catalog validation and confidence scoring."`
Owner said: `"Vision model only transcribes. It never picks products and never sees the catalog."`
Owner said: `"photo -> extract (vision LLM, transcription only)"`

### 4.3 Line parsing
Owner said: `"-> parse (regex/rules: product phrase, size, qty, unit)"`

### 4.4 Catalog matching
Owner said: `"Match each written line to the right product on the list and read its quantity."`
Owner said: `"-> match (fuzzy over name + aliases, top 3 candidates)"`
Owner said: `"Short names, typos, and missing details must be handled sensibly."`

### 4.5 Deterministic resolution, confidence scoring, and status assignment
Owner said: `"Matching, validation, and status are deterministic code, so they are testable and explainable."`
Owner said: `"-> resolve (thresholds -> status + reasons + confidence)"`
Owner said: `"Every line gets a status + confidence + reason codes."`

### 4.6 Order building and summary
Owner said: `"-> build order (totals, summary)"`
Owner said: `"Show each written line next to the chosen product, with quantity, price, and order total."`
Owner said: `"Include a short summary of how many lines were matched correctly."`

### 4.7 Clarification, not-on-list handling, and line editing
Owner said: `"Ask the user when not sure (e.g. size missing). Must not guess."`
Owner said: `"Say clearly when a product is not on the list."`
Owner said: `"Let the user change any line; confirm the order only when every line is clear."`

### 4.8 Order confirmation gate
Owner said: `"One pure gate function canConfirm(order) decides if an order can be confirmed. Review UI and Phase 2 automation both use it, so they can't drift apart."`
Owner said: `"Server re-checks the gate on confirm (return 409 if not ok). Never trust the client."`
Owner said: `"-> review UI -> gate -> CONFIRMED"`

### 4.9 Phase 2: Straight-through automation
Owner said: `"Design it so a later phase can skip human review (zero-intervention automation) when confidence is high and business rules pass."`
Owner said: `"Phase 2: build order -> policy.decide -> AUTO_CONFIRM or REQUIRE_REVIEW"`
Owner said: `"Plus: feature flag (default off), shadow mode first, append-only audit log, idempotency by image hash."`

---

## 5. Data and records

- **Catalog**:
  - `Data: catalog of >= 50 products with sizes and prices`
  - `Catalog sits behind a repository interface (JSON now, DB later).`
  - `Catalog: JSON (Indian kirana products, INR, aliases/abbreviations)`
  - `in stock` (referenced in Phase 2 business rules)
- **OrderLine (`OrderLine[]`)**:
  - Written line, chosen product, quantity, price
  - `Status: MATCHED | NEEDS_CLARIFICATION | NOT_ON_LIST | EDITED`
  - `Confidence: extraction, match, overall (0 to 1)`
  - `reason codes`
  - `top 3 candidates` (from fuzzy match over `name + aliases`)
  - Parsed fields: `product phrase, size, qty, unit`
- **Order**:
  - `OrderLine[]`, `order total`, `summary` (`how many lines were matched correctly`), `CONFIRMED` state
- **Handwritten order images**:
  - `>= 8 handwritten order images in different handwriting styles`
- **Phase 2 records**:
  - `append-only audit log`
  - `image hash` (for idempotency)

---

## 6. Rules and logic

### 6.1 Core pipeline & separation of concerns
- `Vision model only transcribes. It never picks products and never sees the catalog.`
- `Matching, validation, and status are deterministic code, so they are testable and explainable.`
- `Every line gets a status + confidence + reason codes.`
  - `Status: MATCHED | NEEDS_CLARIFICATION | NOT_ON_LIST | EDITED`
  - `Confidence: extraction, match, overall (0 to 1)`
- `One pure gate function canConfirm(order) decides if an order can be confirmed. Review UI and Phase 2 automation both use it, so they can't drift apart.`
- `Server re-checks the gate on confirm (return 409 if not ok). Never trust the client.`

### 6.2 Resolve rules (no silent guessing)
- `Top score too low -> NOT_ON_LIST`
- `Top two candidates too close -> NEEDS_CLARIFICATION (ambiguous)`
- `Product has multiple sizes and none given -> NEEDS_CLARIFICATION (missing size)`
- `Size given but not offered -> NEEDS_CLARIFICATION`
- `Quantity missing -> NEEDS_CLARIFICATION (never default to 1)`
- `Low legibility -> NEEDS_CLARIFICATION`
- `Otherwise -> MATCHED`
- `Totals only count resolved lines.`

### 6.3 Edge cases to handle
- `Typos / phonetic spelling ("parle-gee"), abbreviations ("PG")`
- `Missing size, missing qty, ambiguous number ("sugar 1")`
- `Size not offered, product not in catalog`
- `Near-identical products (Surf Excel vs Quickwash)`
- `Crossed-out / illegible text, blank or non-order photo`
- `Rotated, blurry, low-light photos`
- `Same product on two lines, mixed units ("1 dozen eggs")`

### 6.4 Evaluation criteria
- `4. Evaluation Harness: 8+ handwriting samples, accuracy report, silent-wrong rate = 0`

### 6.5 Phase 2 automation rules
- `Auto-confirm only if all hold:`
  - `canConfirm(order).ok`
  - `every line MATCHED with confidence above a stricter threshold`
  - `business rules pass (max total, max qty, no duplicates, in stock, no not-on-list)`
  - `legibility above threshold`
- `feature flag (default off), shadow mode first, append-only audit log, idempotency by image hash.`

---

## 7. Content and assets that exist

- Source referenced in raw file: `assignment PDF (Order_from_a_Photo.pdf)` (not present in `docs/`).
- Required data/assets described by owner (not yet present in workspace):
  - `catalog of >= 50 products with sizes and prices` (`Indian kirana products, INR, aliases/abbreviations`)
  - `>= 8 handwritten order images in different handwriting styles`

---

## 8. Look and feel

- `work well on a phone.`
- `mobile-first, 360px`
- `Show each written line next to the chosen product, with quantity, price, and order total.`
- `Say clearly when a product is not on the list.`
- `Include a short summary of how many lines were matched correctly.`

---

## 9. Integrations

- **Vision LLM**:
  - `Use vision/OCR for the photo (not pdfplumber, which is for digital PDFs)`
  - `extract (vision LLM, transcription only)`
  - `Which vision model / provider (env var VISION_MODEL)?`
- **Submission**:
  - `Submission: via Google Form (https://forms.gle/hTRPXqv9awB1wJov9)`

---

## 10. Deadlines and constraints

- `Technical interview project, so the architecture should be clean, scalable, not over-engineered.`
- `Submission: via Google Form (https://forms.gle/hTRPXqv9awB1wJov9)`
- `Hosting for the demo (free tier)?`
- `Server re-checks the gate on confirm (return 409 if not ok). Never trust the client.`
- `Data: catalog of >= 50 products with sizes and prices, and >= 8 handwritten order images in different handwriting styles.`

---

## 11. Out of scope

- `No queues, microservices, auth, or ORM`
- `No sending the catalog to the vision model`
- `No default values for missing size/qty`
- `No auto-picking among ambiguous candidates`
- `not pdfplumber, which is for digital PDFs`

---

## Traceability Table

| Raw Input Item (Paragraph / Bullet in `docs/IDEA_RAW.txt`) | `docs/SPEC.md` Section |
| :-------------------------------------------------------- | :--------------------- |
| Title & note (`IDEA_RAW: Order from a Photo`, `Order_from_a_Photo.pdf`) | Header / 7. Content and assets that exist |
| Section 1: Problem (`Small shop owners write orders on paper...`, example `Parle G 2 box`, `Surf 1kg 6`, `salesperson reads each line...`) | 1. Purpose and audience / 2. Users and roles |
| Section 2: The idea (`Take a photo of a handwritten order...`, `Short names, typos...`, `must not guess; it asks when unsure`) | 1. Purpose and audience / 4. Features |
| Section 3, bullet 1 (`Accept a photo of an order; work well on a phone.`) | 3. Pages and screens / 4.1 / 8. Look and feel |
| Section 3, bullet 2 (`Match each written line to the right product on the list and read its quantity.`) | 4.4 Catalog matching |
| Section 3, bullet 3 (`Show each written line next to the chosen product, with quantity, price, and order total.`) | 3. Pages and screens / 4.6 / 8. Look and feel |
| Section 3, bullet 4 (`Ask the user when not sure (e.g. size missing). Must not guess.`) | 2. Users and roles / 4.7 |
| Section 3, bullet 5 (`Say clearly when a product is not on the list.`) | 4.7 / 8. Look and feel |
| Section 3, bullet 6 (`Let the user change any line; confirm the order only when every line is clear.`) | 2. Users and roles / 3. Pages and screens / 4.7 |
| Section 3, bullet 7 (`Include a short summary of how many lines were matched correctly.`) | 3. Pages and screens / 4.6 / 8. Look and feel |
| Section 3, bullet 8 (`Data: catalog of >= 50 products... >= 8 handwritten order images...`) | 5. Data and records / 7. Content and assets / 10. Deadlines and constraints |
| Section 3, bullet 9 (`Submission: via Google Form (https://forms.gle/hTRPXqv9awB1wJov9)`) | 9. Integrations / 10. Deadlines and constraints |
| Section 4, bullet 1 (`Technical interview project, so the architecture should be clean, scalable, not over-engineered.`) | 1. Purpose and audience / 10. Deadlines and constraints |
| Section 4, bullet 2 (`Design it so a later phase can skip human review...`) | 1. Purpose and audience / 4.9 |
| Section 4, bullet 3 (`Use vision/OCR for the photo (not pdfplumber...) plus deterministic catalog validation and confidence scoring.`) | 4.2 / 9. Integrations / 11. Out of scope |
| Section 5, item 1 (`Vision model only transcribes. It never picks products and never sees the catalog.`) | 4.2 / 6.1 / 11. Out of scope |
| Section 5, item 2 (`Matching, validation, and status are deterministic code...`) | 4.5 / 6.1 |
| Section 5, item 3 (`Every line gets a status + confidence + reason codes.` + Status/Confidence values) | 4.5 / 5. Data and records / 6.1 |
| Section 5, item 4 (`One pure gate function canConfirm(order)...`) | 4.8 / 6.1 |
| Section 5, item 5 (`Server re-checks the gate on confirm (return 409 if not ok)...`) | 4.8 / 6.1 / 10. Deadlines and constraints |
| Section 5, item 6 (`Catalog sits behind a repository interface (JSON now, DB later).`) | 5. Data and records |
| Section 6: Pipeline (`photo -> extract -> parse -> match -> resolve -> build order -> review UI -> gate -> CONFIRMED`, Phase 2) | 4.2–4.9 / 5. Data and records |
| Section 7: Resolve rules (8 bullets) | 6.2 Resolve rules (no silent guessing) |
| Section 8: Planned stack (`React + Vite (mobile-first, 360px)`, `Node + Express + TypeScript`, `Zod`, `Fuse.js`, `Vitest`, `Catalog: JSON (Indian kirana products, INR, aliases/abbreviations)`) | 3. Pages and screens / 5. Data and records / 8. Look and feel / ### Not placed |
| Section 9: Milestones (1–5) | 6.4 Evaluation criteria / ### Not placed |
| Section 10: Phase 2 (automation) sketch | 4.9 / 5. Data and records / 6.5 |
| Section 11: Explicit exclusions (4 bullets) | 2. Users and roles / 11. Out of scope |
| Section 12: Edge cases to remember (7 bullets) | 6.3 Edge cases to handle |
| Section 13: Open questions (4 bullets) | 9. Integrations / 10. Deadlines and constraints / ### Not placed |

### Not placed

Where do the following items from `docs/IDEA_RAW.txt` belong in the specification?
1. **Section 8 — Planned stack (default, changeable)**:
   - `Client: React + Vite (mobile-first, 360px)`
   - `Server: Node + Express + TypeScript`
   - `Zod (schemas), Fuse.js (fuzzy match), Vitest (tests)`
2. **Section 9 — Milestones (1–5)**:
   - `1. Catalog & Schemas: data contract, 50+ products, repository interface`
   - `2. Vision + Parser + Matcher + Resolver: photo in, OrderLine[] out`
   - `3. Mobile Review UI + Confirmation Gate: edit lines, confirm only when all clear`
   - `4. Evaluation Harness: 8+ handwriting samples, accuracy report, silent-wrong rate = 0`
   - `5. Phase 2 Straight-Through Automation: policy layer, shadow mode, audit log, idempotency`
3. **Section 13 — Open questions (4 bullets)**:
   - `Which vision model / provider (env var VISION_MODEL)?`
   - `Real handwriting photos vs synthetic fallback for the 8+ samples?`
   - `Exact thresholds (MIN_SCORE, MARGIN, MIN_LEGIBILITY, AUTO_THRESHOLD): tune via eval sweep.`
   - `Hosting for the demo (free tier)?`
