# SnapOrder — Wireframes (`390px` & `1440px`)

> Derived from [BRIEF.md](file:///e:/CODING/SnapOrder/docs/BRIEF.md), [TOKENS.md](file:///e:/CODING/SnapOrder/docs/TOKENS.md), and [FEATURES.md](file:///e:/CODING/SnapOrder/docs/FEATURES.md).
> `docs/RULES.md`, `docs/BRAND.md`, `docs/IDEA.md`, `docs/HERO.md`, and `docs/REFERENCES.md` do not exist.
> **Scope**: Only 2 screens (**Upload** and **Review**), no login, no admin panel.

---

## Screen 1: Upload

### 1A. Mobile (`390px`) — Redesigned for One-Handed Thumb Reach
```text
+---------------------------------------+  <- 390px viewport, bg: paper (#F8F7F4)
| SnapOrder                             |  <- display (22px/700), ink (#111827)
| Photo to kirana order. No guessing.   |  <- body (16px), muted (#4B5563)
+---------------------------------------+
|                                       |
|  +---------------------------------+  |  <- surface (#FFFFFF), 1px rule (#E5E7EB), r:8px
|  |         [ Camera Icon ]         |  |
|  |                                 |  |
|  |   Take or choose order photo    |  |  <- heading (20px/600), ink
|  |   JPG, PNG, or WebP up to 10MB  |  |  <- caption (13px), muted
|  |                                 |  |
|  |  +---------------------------+  |  |
|  |  |      Upload Order Photo   |  |  |  <- bg: signal (#0F766E), text: #FFFFFF, r:6px
|  |  +---------------------------+  |  |
|  +---------------------------------+  |
|                                       |
|  How it works:                        |  <- caption (13px/600), muted
|  1. Photo is transcribed line-by-line |
|  2. Matched to 50+ kirana products    |
|  3. You clarify any unsure lines      |
|                                       |
+---------------------------------------+
```

### 1B. Desktop (`1440px`) — Centered Single-Column Ledger (`max-width: 480px`)
```text
+------------------------------------------------------------------------------+
|  bg: paper (#F8F7F4)                                                         |
|                                                                              |
|                        +-------------------------------+                     |
|                        | SnapOrder                     |                     |
|                        | Photo to kirana order.        |                     |
|                        |                               |                     |
|                        | +---------------------------+ | <- surface (#FFFFFF)|
|                        | |      [ Camera Icon ]      | |    1px rule (#E5E7EB|
|                        | |                           | |                     |
|                        | | Drop or choose order photo| |                     |
|                        | | JPG, PNG, WebP up to 10MB | |                     |
|                        | |                           | |                     |
|                        | |  [  Upload Order Photo  ] | | <- signal (#0F766E) |
|                        | +---------------------------+ |                     |
|                        |                               |                     |
|                        | 1. Transcribe  2. Match       |                     |
|                        | 3. Clarify & Confirm          |                     |
|                        +-------------------------------+                     |
|                                                                              |
+------------------------------------------------------------------------------+
```

### Annotations — Screen 1 (Upload)
- **Grid**: `390px`: 1-column, `16px` horizontal padding; `1440px`: centered single column `max-width: 480px` on `paper` (`#F8F7F4`), `24px` vertical rhythm.
- **Tokens per region**: Page `paper` (`#F8F7F4`); Upload card `surface` (`#FFFFFF`) + `1px solid rule` (`#E5E7EB`); Title `ink` (`#111827`); Subcopy `muted` (`#4B5563`); Primary CTA `signal` (`#0F766E`) with `#FFFFFF` text.
- **Eye path**: `1st` Upload card + primary CTA (`Upload Order Photo`) -> `2nd` SnapOrder title & value line -> `3rd` 3-step explanation below.
- **Scroll behaviour**: Fits above the fold on `390px` and `1440px`; no scroll needed.

### Upload Failure States (Inline Alert inside Upload Card)
```text
+---------------------------------------+
|  !  No order lines were found in this |  <- bg: #FEE2E2, text: #991B1B, 1px #991B1B
|     photo. Try a clearer, well-lit    |     (Blank / non-order photo)
|     photo.                            |
|     [ Try Another Photo ]             |  <- signal (#0F766E)
+---------------------------------------+
```
- **Blank photo**: `"No order lines were found in this photo. Try a clearer, well-lit photo."`
- **Invalid file / >10 MB**: `"Please upload a JPG, PNG, or WebP photo under 10 MB."`
- **Vision LLM down / timeout**: `"Could not read the photo right now. Please try again in a moment."`
- **Network down**: `"Connection lost. Check your internet and try uploading the photo again."`
- **Loading state**: Button disabled, `"Reading order lines..."` (`480ms` transition).

---

## Screen 2: Review (Per-Line Status & Gated Confirm)

### 2A. Mobile (`390px`) — Redesigned with Sticky Bottom Confirm Bar
```text
+---------------------------------------+  <- 390px viewport, bg: paper (#F8F7F4)
| <- New Photo     Review Order         |  <- sticky top bar, surface (#FFFFFF), 1px rule
| 1 of 4 lines matched · 3 need action  |  <- caption (13px), muted (#4B5563)
+---------------------------------------+
|                                       |
| +-----------------------------------+ |  <- Line 1: MATCHED (surface #FFFFFF, 1px rule)
| | [MATCHED]               Rs 120.00 | |  <- badge #065F46 on #ECFDF5 | price tabular-nums
| | Written: "Surf 1kg 6"             | |  <- caption, muted
| | Surf Excel Easy Wash · 1 kg x 6   | |  <- body (16px/500), ink
| | [ Edit ]                          | |  <- subtle text action, signal (#0F766E)
| +-----------------------------------+ |
|                                       |
| +-----------------------------------+ |  <- Line 2: NEEDS CLARIFICATION (missing size)
| | [NEEDS CLARIFICATION]      --     | |  <- badge #92400E on #FEF3C7
| | Written: "Parle G 2 box"          | |  <- caption, muted
| | Reason: MISSING_SIZE              | |  <- caption, #92400E
| | Product: [ Parle-G Biscuit     v] | |  <- 1px rule input, 44px tap height
| | Size:    [ Select size...      v] | |  <- 1.5px signal border when active
| | Qty:     [ 2 ]   [ Save Line ]    | |
| +-----------------------------------+ |
|                                       |
| +-----------------------------------+ |  <- Line 3: NEEDS CLARIFICATION (unreadable line)
| | [NEEDS CLARIFICATION]      --     | |  <- badge #92400E on #FEF3C7
| | Written: "??? 3 pkt"              | |  <- caption, muted
| | Reason: LOW_LEGIBILITY            | |  <- caption, #92400E
| | [ Pick Product... ] [ Remove ]    | |  <- searchable catalog picker / delete
| +-----------------------------------+ |
|                                       |
| +-----------------------------------+ |  <- Line 4: NOT ON LIST
| | [NOT ON LIST]              --     | |  <- badge #991B1B on #FEE2E2
| | Written: "Local Mithai 1kg"       | |  <- caption, muted
| | Not found in catalog.             | |  <- caption, #991B1B
| | [ Pick Product... ] [ Remove ]    | |
| +-----------------------------------+ |
|                                       |
+---------------------------------------+
| Total (resolved): Rs 120.00           |  <- sticky bottom bar, surface (#FFFFFF), shadow
| Resolve 3 lines to confirm            |  <- caption, #92400E
| [ Confirm Order (disabled) ]          |  <- disabled until canConfirm(order).ok
+---------------------------------------+
```

### 2B. Desktop (`1440px`) — Centered Single-Column Ledger (`max-width: 480px`)
```text
+------------------------------------------------------------------------------+
|  bg: paper (#F8F7F4)                                                         |
|                                                                              |
|                        +-------------------------------+                     |
|                        | <- New Photo   Review Order   | <- surface, 1px rule|
|                        | 1 of 4 matched · 3 need action|                     |
|                        +-------------------------------+                     |
|                        | +---------------------------+ |                     |
|                        | | [MATCHED]       Rs 120.00 | |                     |
|                        | | Written: "Surf 1kg 6"     | |                     |
|                        | | Surf Excel 1kg x 6 [Edit] | |                     |
|                        | +---------------------------+ |                     |
|                        | +---------------------------+ |                     |
|                        | | [NEEDS CLARIFICATION] --  | |                     |
|                        | | Written: "Parle G 2 box"  | |                     |
|                        | | Reason: MISSING_SIZE      | |                     |
|                        | | [Product v] [Size v] [2]  | |                     |
|                        | +---------------------------+ |                     |
|                        | +---------------------------+ |                     |
|                        | | [NEEDS CLARIFICATION] --  | |                     |
|                        | | Written: "??? 3 pkt"      | |                     |
|                        | | Reason: LOW_LEGIBILITY    | |                     |
|                        | +---------------------------+ |                     |
|                        | +---------------------------+ |                     |
|                        | | [NOT ON LIST]         --  | |                     |
|                        | | Written: "Local Mithai"   | |                     |
|                        | +---------------------------+ |                     |
|                        +-------------------------------+                     |
|                        | Total: Rs 120.00              | <- sticky bottom bar|
|                        | [ Confirm Order ]             | <- signal (#0F766E) |
|                        +-------------------------------+                     |
|                                                                              |
+------------------------------------------------------------------------------+
```

### Annotations — Screen 2 (Review)
- **Grid**: `390px`: 1-column cards, `16px` side padding, `12px` card gap, `44px` minimum touch targets; `1440px`: centered `480px` column on `paper` (`#F8F7F4`).
- **Tokens per region**:
  - Top summary bar & sticky bottom confirm bar: `surface` (`#FFFFFF`), `1px solid rule` (`#E5E7EB`).
  - Line cards: `surface` (`#FFFFFF`), `1px solid rule` (`#E5E7EB`), `8px` radius.
  - Badges (color + text): `MATCHED` (`#065F46`/`#ECFDF5`), `NEEDS CLARIFICATION` (`#92400E`/`#FEF3C7`), `NOT ON LIST` (`#991B1B`/`#FEE2E2`), `EDITED` (`#1E40AF`/`#DBEAFE`).
  - Confirm CTA: `signal` (`#0F766E`) when `canConfirm(order).ok === true`.
- **Eye path**: `1st` Match summary count & amber/red status badges (`NEEDS CLARIFICATION` / `NOT ON LIST`) -> `2nd` Inline product/size/qty controls -> `3rd` Sticky bottom `Total (resolved)` + `Confirm Order` button.
- **Scroll behaviour**: Top summary bar and bottom total/confirm bar stay sticky; order-line cards scroll vertically between them (`12px` gap).

### Review Failure & Confirmed States
- **Needs clarification (ambiguous / missing size / missing qty)**: Card expands inline with top-3 candidates, size dropdown, qty input, and `MISSING_SIZE` / `AMBIGUOUS_MATCH` / `MISSING_QTY` reason code.
- **Unreadable line (`LOW_LEGIBILITY`)**: Card shows `"??? ..."` `rawText`, `NEEDS CLARIFICATION` badge, `LOW_LEGIBILITY` reason, plus `Pick Product...` and `Remove` actions.
- **Not on list (`NOT_ON_LIST`)**: Card shows `NOT ON LIST` badge (`#991B1B` on `#FEE2E2`), `"Not found in catalog."`, excluded from `Total (resolved)`, with `Pick Product...` or `Remove`.
- **Server `409` Confirm Gate Block**: Banner above Confirm button: `"Order cannot be confirmed yet. Resolve or remove all unclear lines first."`
- **Confirmed State**: Replaces sticky confirm bar with `"Order Confirmed"` (`#065F46` on `#ECFDF5`), final match summary (e.g. `"3 matched, 1 edited"`), final total, and `Upload Another Order` button.
