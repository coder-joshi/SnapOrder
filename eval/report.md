# SnapOrder Evaluation Report

**Summary:** 6 of 14 lines matched correctly (7 auto-MATCHED, 1 silent-wrong).

**Config:** `MIN_SCORE=0.5`, `MARGIN=0.1`, `MIN_LEGIBILITY=0.55`

## Overall Metrics

| Metric | Value |
| --- | --- |
| Extraction accuracy (rawText similarity) | 100.0% |
| Match accuracy (correct among auto-MATCHED) | 85.7% (6/7) |
| Status accuracy (expected vs actual) | 92.9% (13/14) |
| Silent-wrong rate (target = 0) | 14.3% (1/7) |
| Over-asking rate (clear -> NEEDS_CLARIFICATION) | 0.0% (0/6) |
| Avg confidence (correct vs incorrect) | 0.840 vs 0.862 |

## Per-Image Breakdown

| Image | Lines | Extraction | Matched Correct | Status Correct | Silent-Wrong | Over-Asking |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| synthetic-block-caps | 4 | 100.0% | 2/3 | 4/4 | 1 | 0 |
| synthetic-cursive | 5 | 100.0% | 2/2 | 5/5 | 0 | 0 |
| synthetic-low-light | 5 | 100.0% | 2/2 | 4/5 | 0 | 0 |

## Failures & Debug Details

| Image | Expected | Actual | Expected Status | Actual Status | Reason Codes | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| synthetic-low-light | 2 Oat Milk 1L | 2 Oat Milk 1L | NOT_ON_LIST | NEEDS_CLARIFICATION | AMBIGUOUS_TOP2 | STATUS_MISMATCH |
| synthetic-block-caps | (none) | 1 OREO 120G | - | MATCHED | - | EXTRA_SILENT_WRONG |

## Auto-Confirm Policy

**Policy Config:** `AUTO_THRESHOLD=0.85`, `MIN_LEGIBILITY=0.75`, `MAX_ORDER_TOTAL=5000`, `MAX_QTY_PER_LINE=20`, `THRESHOLDS_VERSION=v1`

| Metric | Value |
| --- | --- |
| Auto-confirm rate | 0.0% (0/3) |
| Wrong-auto-confirm rate (target = 0) | 0.0% (0/0) |

| Image | Decision | Failed Rules | Wrong Auto-Confirm |
| --- | --- | --- | --- |
| synthetic-block-caps | REQUIRE_REVIEW | GATE_PASSES, ALL_LINES_MATCHED, NO_NOT_ON_LIST, CONFIDENCE_ABOVE_THRESHOLD, MAX_QTY_PER_LINE, NO_DUPLICATE_PRODUCTS, ALL_VARIANTS_IN_STOCK | false |
| synthetic-cursive | REQUIRE_REVIEW | GATE_PASSES, ALL_LINES_MATCHED, NO_NOT_ON_LIST, CONFIDENCE_ABOVE_THRESHOLD, MAX_QTY_PER_LINE, NO_DUPLICATE_PRODUCTS, ALL_VARIANTS_IN_STOCK | false |
| synthetic-low-light | REQUIRE_REVIEW | GATE_PASSES, ALL_LINES_MATCHED, CONFIDENCE_ABOVE_THRESHOLD, MAX_QTY_PER_LINE, NO_DUPLICATE_PRODUCTS, ALL_VARIANTS_IN_STOCK | false |

## Provider Comparison

| Provider | Model | Extraction Acc | Match Acc | Status Acc | Silent-Wrong Rate | Over-Asking Rate | Avg Sec/Image |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| gemini | gemini-3.8-flash | 100.0% | 85.7% (6/7) | 92.9% (13/14) | 14.3% (1/7) | 0.0% (0/6) | n/a (pre-timing cache) |
| ollama | [NEEDS FACT: Ollama not installed/running locally] | - | - | - | - | - | - |
