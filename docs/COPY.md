# SnapOrder — UI Copy

> Derived from [BRIEF.md](file:///e:/CODING/SnapOrder/docs/BRIEF.md), [WIREFRAMES.md](file:///e:/CODING/SnapOrder/docs/WIREFRAMES.md), and [FEATURES.md](file:///e:/CODING/SnapOrder/docs/FEATURES.md). `docs/BRAND.md` does not exist.
> **Scope**: Strings for **Upload** and **Review** screens only, including all status and error messages. No login, no admin panel, no emails sent.

---

## 1. Upload Screen

| Element | Copy | Max Length |
| :--- | :--- | :--- |
| App title | `SnapOrder` | 20 |
| Subtitle | `Turn a handwritten kirana order photo into a priced order.` | 65 |
| Card heading | `Upload order photo` | 25 |
| File spec helper | `JPG, PNG, or WebP up to 10 MB.` | 35 |
| Primary button | `Upload order photo` | 20 |
| Loading button | `Reading order lines...` | 25 |
| Step 1 | `1. Transcribe handwritten lines from the photo.` | 55 |
| Step 2 | `2. Match each line to 50+ kirana catalog products.` | 55 |
| Step 3 | `3. Clarify any unsure lines before confirming.` | 55 |
| Privacy notice | `No login required. Photos are used only to transcribe order lines.` | 70 |

---

## 2. Review Screen

| Element | Copy | Max Length |
| :--- | :--- | :--- |
| Back action | `New photo` | 15 |
| Screen heading | `Review order` | 20 |
| Summary (needs action) | `{matchedCount} of {totalLines} lines matched · {actionCount} need action` | 60 |
| Summary (all clear) | `{totalLines} of {totalLines} lines matched · Ready to confirm` | 60 |
| Written line prefix | `Written: "{rawText}"` | 215 |
| Line price (resolved) | `₹{lineTotalInr}` | 15 |
| Line price (unresolved) | `--` | 5 |
| Edit line button | `Edit line` | 12 |
| Save line button | `Save line` | 12 |
| Cancel edit button | `Cancel` | 10 |
| Pick product button | `Pick product` | 15 |
| Remove line button | `Remove line` | 15 |
| Product field label | `Product` | 12 |
| Product placeholder | `Search catalog products...` | 30 |
| Size field label | `Size` | 10 |
| Size placeholder | `Select size` | 15 |
| Qty field label | `Qty` | 8 |
| Not-on-list note | `Not found in catalog. Pick a product or remove line.` | 60 |
| Sticky total label | `Total (resolved)` | 20 |
| Sticky blocker helper | `Resolve {actionCount} lines to confirm` | 40 |
| Confirm button | `Confirm order` | 18 |
| Confirming state | `Confirming order...` | 22 |

---

## 3. Confirmed State

| Element | Copy | Max Length |
| :--- | :--- | :--- |
| Confirmed badge | `ORDER CONFIRMED` | 20 |
| Final summary | `{matchedCount} matched · {editedCount} edited · Total ₹{totalInr}` | 65 |
| Next action | `Upload order photo` | 20 |

---

## 4. Status Badges & Reason Labels (Color + Text)

| Code | Badge Text | Reason / Helper Text | Max Length |
| :--- | :--- | :--- | :--- |
| `MATCHED` | `MATCHED` | `Matched from catalog` | 25 |
| `NEEDS_CLARIFICATION` | `NEEDS CLARIFICATION` | — | 25 |
| `NOT_ON_LIST` | `NOT ON LIST` | `Not found in catalog.` | 25 |
| `EDITED` | `EDITED` | `Updated by reviewer` | 25 |
| `LOW_SCORE` | — | `Low match score` | 25 |
| `AMBIGUOUS_MATCH` | — | `Multiple close product matches` | 35 |
| `MISSING_SIZE` | — | `Size missing` | 20 |
| `SIZE_NOT_OFFERED` | — | `Written size is not offered` | 35 |
| `MISSING_QTY` | — | `Quantity missing` | 20 |
| `LOW_LEGIBILITY` | — | `Handwriting is hard to read` | 35 |

---

## 5. Error & Failure Messages (Exact from `FEATURES.md`)

| Failure State | Exact Message | Max Length |
| :--- | :--- | :--- |
| Invalid file / >10 MB | `Please upload a JPG, PNG, or WebP photo under 10 MB.` | 60 |
| Network down (upload) | `Connection lost. Check your internet and try uploading the photo again.` | 75 |
| Vision LLM down / timeout | `Could not read the photo right now. Please try again in a moment.` | 70 |
| Blank / non-order photo | `No order lines were found in this photo. Try a clearer, well-lit photo.` | 75 |
| Rate limit / slow | `Too many requests right now. Please wait a few seconds and try again.` | 75 |
| Duplicate upload in flight | `This photo is already being processed. Please wait.` | 55 |
| Invalid qty (`<= 0`) | `Quantity must be at least 1.` | 35 |
| Stale / missing catalog item | `Selected product or size is no longer available in the catalog.` | 70 |
| Network down (edit) | `Could not save your change. Check your connection and try again.` | 70 |
| Empty order (all lines removed) | `An order must have at least one line. Upload a new photo to start over.` | 75 |
| Catalog search loading | `Searching catalog...` | 25 |
| Catalog search failed | `Catalog search failed. Please try again.` | 45 |
| Confirm gate failed (`409`) | `Order cannot be confirmed yet. Resolve or remove all unclear lines first.` | 80 |
| Already confirmed (`409`) | `This order has already been confirmed.` | 45 |
| Order not found (`404`) | `Order not found. Please upload the photo again.` | 50 |
| Network down (confirm) | `Could not confirm order. Check your connection and tap Confirm again.` | 75 |
| Confirm timeout / slow | `Confirmation is taking longer than expected. Please check order status before retrying.` | 90 |

---

## 6. Admin Labels & Emails Sent

- **Admin labels**: None (`no admin panel`; catalog is edited directly in `catalog.json`).
- **Emails sent**: None.

---

## 7. `[NEEDS FACT]` List

- Exact number of products in `catalog.json` once authored (currently `50+` per [BRIEF.md](file:///e:/CODING/SnapOrder/docs/BRIEF.md)).
