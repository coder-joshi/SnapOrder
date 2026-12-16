# SnapOrder Evaluation Report

**Summary:** 0 of 14 lines matched correctly (0 auto-MATCHED, 0 silent-wrong).

**Config:** `MIN_SCORE=0.5`, `MARGIN=0.1`, `MIN_LEGIBILITY=0.55`

## Overall Metrics

| Metric | Value |
| --- | --- |
| Extraction accuracy (rawText similarity) | 100.0% |
| Match accuracy (correct among auto-MATCHED) | 100.0% (0/0) |
| Status accuracy (expected vs actual) | 50.0% (7/14) |
| Silent-wrong rate (target = 0) | 0.0% (0/0) |
| Over-asking rate (clear -> NEEDS_CLARIFICATION) | 83.3% (5/6) |
| Avg confidence (correct vs incorrect) | 0.796 vs 0.662 |

## Per-Image Breakdown

| Image | Lines | Extraction | Matched Correct | Status Correct | Silent-Wrong | Over-Asking |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| synthetic-block-caps | 4 | 100.0% | 0/0 | 2/4 | 0 | 1 |
| synthetic-cursive | 5 | 100.0% | 0/0 | 3/5 | 0 | 2 |
| synthetic-low-light | 5 | 100.0% | 0/0 | 2/5 | 0 | 2 |

## Failures & Debug Details

| Image | Expected | Actual | Expected Status | Actual Status | Reason Codes | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| synthetic-block-caps | 3 TATA TEA GOLD 250G | 3 TATA TEA GOLD 250G | MATCHED | NEEDS_CLARIFICATION | MISSING_QTY | OVER-ASKING |
| synthetic-block-caps | 2 MADHUR SUGAR 1KG | 2 MADHUR SUGAR 1KG | MATCHED | NOT_ON_LIST | NOT_IN_CATALOG | STATUS_MISMATCH |
| synthetic-cursive | 2 Parle G 100g | 2 Parle G 100g | MATCHED | NEEDS_CLARIFICATION | MISSING_QTY | OVER-ASKING |
| synthetic-cursive | 1 Amul Butter 500g | 1 Amul Butter 500g | MATCHED | NEEDS_CLARIFICATION | MISSING_QTY | OVER-ASKING |
| synthetic-low-light | 2 Haldiram Aloo Bhujia 150g | 2 Haldiram Aloo Bhujia 150g | MATCHED | NEEDS_CLARIFICATION | MISSING_QTY | OVER-ASKING |
| synthetic-low-light | 1 Amul Paneer 200g | 1 Amul Paneer 200g | MATCHED | NEEDS_CLARIFICATION | MISSING_QTY | OVER-ASKING |
| synthetic-low-light | 2 Oat Milk 1L | 2 Oat Milk 1L | NOT_ON_LIST | NEEDS_CLARIFICATION | MISSING_QTY | STATUS_MISMATCH |
| synthetic-block-caps | (none) | 1 OREO 120G | - | NEEDS_CLARIFICATION | MISSING_QTY | EXTRA_LINE |
