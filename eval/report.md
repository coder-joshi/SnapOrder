# SnapOrder Evaluation Report

**Provider:** `ollama` (`qwen2.5vl:7b`) | **Avg time / image:** 60.73s

**Summary:** 14 of 28 lines matched correctly (16 auto-MATCHED, 2 silent-wrong).

**Config:** `MIN_SCORE=0.5`, `MARGIN=0.1`, `MIN_LEGIBILITY=0.55`

## Overall Metrics

| Metric | Value |
| --- | --- |
| Extraction accuracy (rawText similarity) | 100.0% |
| Match accuracy (correct among auto-MATCHED) | 87.5% (14/16) |
| Status accuracy (expected vs actual) | 89.3% (25/28) |
| Silent-wrong rate (target = 0) | 12.5% (2/16) |
| Over-asking rate (clear -> NEEDS_CLARIFICATION) | 0.0% (0/15) |
| Avg confidence (correct vs incorrect) | 0.807 vs 0.629 |

## Per-Image Breakdown

| Image | Lines | Extraction | Matched Correct | Status Correct | Silent-Wrong | Over-Asking |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| synthetic-block-caps | 4 | 100.0% | 2/3 | 4/4 | 1 | 0 |
| synthetic-clean-all-matched | 4 | 100.0% | 3/3 | 3/4 | 0 | 0 |
| synthetic-cursive | 5 | 100.0% | 2/2 | 5/5 | 0 | 0 |
| synthetic-hindi-aliases | 5 | 100.0% | 2/2 | 5/5 | 0 | 0 |
| synthetic-low-light | 5 | 100.0% | 2/2 | 4/5 | 0 | 0 |
| synthetic-numbered-list | 5 | 100.0% | 3/4 | 4/5 | 1 | 0 |

## Failures & Debug Details

| Image | Expected | Actual | Expected Status | Actual Status | Reason Codes | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| synthetic-clean-all-matched | 1 Rajdhani Poha 500g | 1 Rajdhani Poha 500g | MATCHED | NOT_ON_LIST | NOT_IN_CATALOG | STATUS_MISMATCH |
| synthetic-low-light | 2 Oat Milk 1L | 2 Oat Milk 1L | NOT_ON_LIST | NEEDS_CLARIFICATION | AMBIGUOUS_TOP2 | STATUS_MISMATCH |
| synthetic-numbered-list | 5. 2 Almond Milk 1L | 5. 2 Almond Milk 1L | NOT_ON_LIST | MATCHED | - | SILENT-WRONG (got amul-taaza-milk/amul-taaza-1l x2, expected -) |
| synthetic-block-caps | (none) | 1 OREO 120G | - | MATCHED | - | EXTRA_SILENT_WRONG |

## Auto-Confirm Policy

**Policy Config:** `AUTO_THRESHOLD=0.85`, `MIN_LEGIBILITY=0.75`, `MAX_ORDER_TOTAL=5000`, `MAX_QTY_PER_LINE=20`, `THRESHOLDS_VERSION=v1`

| Metric | Value |
| --- | --- |
| Auto-confirm rate | 0.0% (0/6) |
| Wrong-auto-confirm rate (target = 0) | 0.0% (0/0) |

| Image | Decision | Failed Rules | Wrong Auto-Confirm |
| --- | --- | --- | --- |
| synthetic-block-caps | REQUIRE_REVIEW | GATE_PASSES, ALL_LINES_MATCHED, NO_NOT_ON_LIST, CONFIDENCE_ABOVE_THRESHOLD, MAX_QTY_PER_LINE, NO_DUPLICATE_PRODUCTS, ALL_VARIANTS_IN_STOCK | false |
| synthetic-clean-all-matched | REQUIRE_REVIEW | GATE_PASSES, ALL_LINES_MATCHED, NO_NOT_ON_LIST, CONFIDENCE_ABOVE_THRESHOLD, MAX_QTY_PER_LINE, NO_DUPLICATE_PRODUCTS, ALL_VARIANTS_IN_STOCK | false |
| synthetic-cursive | REQUIRE_REVIEW | GATE_PASSES, ALL_LINES_MATCHED, NO_NOT_ON_LIST, CONFIDENCE_ABOVE_THRESHOLD, MAX_QTY_PER_LINE, NO_DUPLICATE_PRODUCTS, ALL_VARIANTS_IN_STOCK | false |
| synthetic-hindi-aliases | REQUIRE_REVIEW | GATE_PASSES, ALL_LINES_MATCHED, NO_NOT_ON_LIST, CONFIDENCE_ABOVE_THRESHOLD, MAX_QTY_PER_LINE, NO_DUPLICATE_PRODUCTS, ALL_VARIANTS_IN_STOCK | false |
| synthetic-low-light | REQUIRE_REVIEW | GATE_PASSES, ALL_LINES_MATCHED, CONFIDENCE_ABOVE_THRESHOLD, MAX_QTY_PER_LINE, NO_DUPLICATE_PRODUCTS, ALL_VARIANTS_IN_STOCK | false |
| synthetic-numbered-list | REQUIRE_REVIEW | GATE_PASSES, ALL_LINES_MATCHED, CONFIDENCE_ABOVE_THRESHOLD, MAX_QTY_PER_LINE, NO_DUPLICATE_PRODUCTS, ALL_VARIANTS_IN_STOCK | false |

## Provider Comparison

| Provider | Model | Extraction Acc | Match Acc | Status Acc | Silent-Wrong Rate | Over-Asking Rate | Avg Sec/Image |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ollama | qwen2.5vl:7b | 100.0% | 87.5% | 89.3% | 12.5% | 0.0% | 60.73s |
