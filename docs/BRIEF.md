# SnapOrder — Project Brief

> Derived from [SPEC.md](file:///e:/CODING/SnapOrder/docs/SPEC.md) + user stack confirmation (`React + Vite`, `Node + Express + TypeScript`, `JSON catalog`, `no login`). `docs/RULES.md` and `docs/CLIENT-BRIEF.md` do not exist.
> **Conflicts with SPEC.md**: None.

1. **Subject**: SnapOrder converts a photo of a handwritten kirana shop order into a priced, validated order without silent guessing, requiring human clarification on uncertain lines before confirmation (and supporting a Phase 2 feature-flagged auto-confirm path).
2. **Audience & 10-second decision**: Small shop owners/salespeople (and technical interview reviewers) immediately see each handwritten line beside its matched catalog product, status (`MATCHED`, `NEEDS_CLARIFICATION`, `NOT_ON_LIST`, `EDITED`), price, and live total—deciding in 10 seconds what needs fixing before confirming.
3. **Single job**: **Confirm** a handwritten order photo with zero silent wrong matches (`canConfirm(order).ok === true`, server re-checks gate and returns `409` if invalid; eval target `silent-wrong rate = 0`).
4. **Proof inventory**:
   - **Exists**: [IDEA_RAW.txt](file:///e:/CODING/SnapOrder/docs/IDEA_RAW.txt), [SPEC.md](file:///e:/CODING/SnapOrder/docs/SPEC.md), [SPEC-QUESTIONS.md](file:///e:/CODING/SnapOrder/docs/SPEC-QUESTIONS.md).
   - **Missing**: `Order_from_a_Photo.pdf` (assignment brief), `>= 50` Indian kirana product catalog JSON (sizes, INR prices, aliases), `>= 8` handwritten order photos in varied styles.
5. **Feels like / must never feel like**:
   - **Feels like**: `fast, transparent, trustworthy`
   - **Must never feel like**: `guessy, cluttered, fragile`
6. **Pages**:
   - **Order Review Screen** (mobile-first `360px`, single-flow): photo upload/capture, per-line comparison (written text vs. product, size, qty, price, status/reason codes, inline edit), match summary, resolved-only order total, and gated confirm action.
7. **Roles**:
   - **Reviewer / Salesperson (no login)**: upload photo, review/edit any line, confirm order only when `canConfirm(order)` passes.
   - **Phase 2 Policy Engine (automated, feature flag off by default)**: runs `policy.decide` after `build order` to `AUTO_CONFIRM` or `REQUIRE_REVIEW`.
8. **Data entities**: `CatalogProduct`, `Order`, `OrderLine`, `CandidateMatch`, `EvaluationSample`, `AuditLogEntry` (Phase 2).
9. **Owner-editable without a developer**: Catalog data (`>= 50` products, sizes, INR prices, aliases, stock) via the `JSON` catalog file behind the repository interface (no admin UI or auth).
10. **Emails and notifications**: None (all feedback is in-app status, reason codes, and match summary).
11. **Integrations**:
    - Vision LLM via `VISION_MODEL` env var (transcription only; never sees catalog) `[NEEDS FACT: provider/model]`.
    - Assignment submission via Google Form (`https://forms.gle/hTRPXqv9awB1wJov9`).
12. **Personal data collected**: None (`no login`); only uploaded handwritten order photos.
13. **Stack, hosting, environments, origins**:
    - **Stack**: `React + Vite` (`360px` mobile-first) + `Node + Express + TypeScript`, `Zod`, `Fuse.js`, `Vitest`, `JSON` catalog (no ORM, no queues, no microservices, no auth).
    - **Local**: Single web origin (`http://localhost:5173`) proxying `/api/*` to Express (`http://localhost:3000`).
    - **Staging / Production**: `[NEEDS FACT: free-tier host & domain]` — must serve web and `/api/*` under one registrable origin (proxy `/api/*` or single-origin deploy; never two host-provided domains).
14. **Deadline**: `[NEEDS FACT: submission deadline]`.
