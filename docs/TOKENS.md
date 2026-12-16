# SnapOrder — Design Tokens

> Derived from [BRIEF.md](file:///e:/CODING/SnapOrder/docs/BRIEF.md) + user constraints (`Mobile-first, 360px`, `No brand exists`, `5-6 colors`, `one font`, `Status badges must use color + text`).
> `docs/BRAND.md`, `docs/VISION.md`, `docs/IDEA.md`, and `docs/REFERENCES.md` do not exist.

---

## 1. Direction & Layout

- **Direction**: **Precision Minimal** — chosen because SnapOrder is a fast, no-guesswork kirana order checker where every line's match status, price, and total must read like a clean paper receipt on a small phone.
- **Layout**: **Single-column mobile-first (`360px` baseline)**, centered `max-width: 480px` on larger screens, `16px` outer padding, `12px` card gutter.

---

## 2. Colour (6 Core Tokens + Semantic Status Badges)

### Core Palette
| Token | Hex | Usage Rule | Contrast Pair & Ratio |
| :--- | :--- | :--- | :--- |
| `paper` | `#F8F7F4` | Page background (warm receipt paper) | `ink` on `paper`: **16.6:1** (PASS) |
| `surface` | `#FFFFFF` | Order-line cards, inputs, sticky total bar | `ink` on `surface`: **17.7:1** (PASS) |
| `ink` | `#111827` | Primary text, product names, prices, totals | `ink` on `surface`: **17.7:1** (PASS) |
| `muted` | `#4B5563` | Handwritten raw text label, secondary metadata | `muted` on `surface`: **7.5:1** (PASS) |
| `rule` | `#E5E7EB` | `1px` card borders, ledger dividers | UI border on `surface` |
| `signal` | `#0F766E` | Primary CTA (**Confirm Order** / **Upload**), focus ring (2–5% of screen) | `#FFFFFF` on `signal`: **5.4:1** (PASS) |

### Status Badges (Color + Text Always)
Every status badge renders both its tinted background/text color **and** its explicit text label (never color alone):

| Status | Text Hex | Surface Hex | Contrast Ratio | Exact Label |
| :--- | :--- | :--- | :--- | :--- |
| `MATCHED` | `#065F46` | `#ECFDF5` | **7.9:1** (PASS) | `MATCHED` |
| `NEEDS_CLARIFICATION` | `#92400E` | `#FEF3C7` | **7.1:1** (PASS) | `NEEDS CLARIFICATION` |
| `NOT_ON_LIST` | `#991B1B` | `#FEE2E2` | **7.5:1** (PASS) | `NOT ON LIST` |
| `EDITED` | `#1E40AF` | `#DBEAFE` | **7.6:1** (PASS) | `EDITED` |

---

## 3. Typography (One Font Family)

- **Family**: `'Plus Jakarta Sans', system-ui, -apple-system, sans-serif` (with `font-variant-numeric: tabular-nums` on all quantities, prices, and totals).
- **Scale**: Base `16px`, ratio `1.25`:

| Role | Size | Weight | Line Height | Letter Spacing |
| :--- | :--- | :--- | :--- | :--- |
| `display` (Screen Title) | `clamp(1.375rem, 4vw, 1.75rem)` (`22–28px`) | `700` | `1.2` | `-0.02em` |
| `heading` (Section / Total) | `1.25rem` (`20px`) | `600` | `1.3` | `-0.01em` |
| `body` (Product / Raw Line) | `1rem` (`16px`) | `400` / `500` | `1.5` | `0` |
| `caption` (Metadata / Reason) | `0.8125rem` (`13px`) | `500` | `1.4` | `0.01em` |
| `badge` (Status Pill) | `0.75rem` (`12px`) | `600` | `1.2` | `0.03em` |

---

## 4. Space

- **Base unit**: `4px` (`4, 8, 12, 16, 24, 32, 48px`)
- **Mobile (`360px`)**: `16px` page padding, `12px` vertical gap between order lines, `16px` section rhythm.
- **Desktop (`>= 640px`)**: `24px` section rhythm, centered single column `max-width: 480px`, `12px` gutters.

---

## 5. Shape

- **Radii**: `8px` (order cards, inputs), `6px` (buttons), `9999px` (status badges). *Justification: Compact, receipt-like cards maximize readable line density on 360px screens without bubbly bloat.*
- **Rule weights**: `1px solid #E5E7EB` default; `1.5px solid #0F766E` active/focus state.
- **Shadows**: `none` on cards (flat `1px` rules); `0 -1px 4px rgba(17, 24, 39, 0.06)` on sticky bottom confirm bar only.

---

## 6. Motion

- **Durations**: `120ms` (tap/badge update), `240ms` (inline edit expand/collapse), `480ms` (upload/confirm transition).
- **Easing (single curve)**: `cubic-bezier(0.2, 0, 0, 1)`
- **Max travel**: `16px`

---

## 7. Self-Critique & Changes

1. **Generic default avoided — Pure white background + default blue CTA**: Replaced generic `#FFFFFF` / `#3B82F6` SaaS styling with warm receipt `paper` (`#F8F7F4`), crisp `surface` cards (`#FFFFFF`), and deep ledger teal `signal` (`#0F766E`) to match a physical kirana order-checking workflow.
2. **Generic default avoided — Inter font + soft drop shadows on cards**: Replaced `Inter` and elevated card shadows with `Plus Jakarta Sans` (`tabular-nums` for aligned INR prices) and flat `1px` `#E5E7EB` rules so `360px` mobile screens stay dense, scannable, and uncluttered.
