import { useMemo, useState } from "react";
import type {
  ClarificationOption,
  LineStatus,
  OrderLine,
  Product,
} from "../../../shared/schemas";

interface LineCardProps {
  line: OrderLine;
  catalog: Product[];
  isBlocking: boolean;
  isConfirmed: boolean;
  busy: boolean;
  onEdit: (
    lineId: string,
    payload: { productId: string; variantId: string; qty: number },
  ) => Promise<void>;
  onRemove: (lineId: string) => Promise<void>;
}

const STATUS_META: Record<
  LineStatus,
  { label: string; className: string; cardClass: string }
> = {
  MATCHED: {
    label: "Matched",
    className: "badge-matched",
    cardClass: "line-card-matched",
  },
  NEEDS_CLARIFICATION: {
    label: "Needs clarification",
    className: "badge-clarify",
    cardClass: "line-card-clarify",
  },
  NOT_ON_LIST: {
    label: "Not on list",
    className: "badge-not-on-list",
    cardClass: "line-card-not-on-list",
  },
  EDITED: {
    label: "Edited",
    className: "badge-edited",
    cardClass: "line-card-edited",
  },
};

function StatusIcon({ status }: { status: LineStatus }) {
  switch (status) {
    case "MATCHED":
      return (
        <svg
          className="status-badge-icon"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
        </svg>
      );
    case "NEEDS_CLARIFICATION":
      return (
        <svg
          className="status-badge-icon"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="8" cy="8" r="6" />
          <path d="M8 5.5v3" />
          <circle cx="8" cy="11" r="0.5" fill="currentColor" />
        </svg>
      );
    case "NOT_ON_LIST":
      return (
        <svg
          className="status-badge-icon"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m4.5 4.5 7 7m0-7-7 7" />
        </svg>
      );
    case "EDITED":
      return (
        <svg
          className="status-badge-icon"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M11.5 2.5a1.5 1.5 0 0 1 2.1 2.1L6 12.2 3 13l.8-3z" />
        </svg>
      );
  }
}

export function LineCard({
  line,
  catalog,
  isBlocking,
  isConfirmed,
  busy,
  onEdit,
  onRemove,
}: LineCardProps) {
  const [editing, setEditing] = useState(false);
  const [search, setSearch] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [selectedVariantId, setSelectedVariantId] = useState<string>("");
  const [qty, setQty] = useState<number | null>(null);

  const productById = useMemo(
    () => new Map(catalog.map((p) => [p.id, p])),
    [catalog],
  );

  const resolvedProduct = line.resolved
    ? productById.get(line.resolved.productId)
    : undefined;
  const resolvedVariant = resolvedProduct?.variants.find(
    (v) => v.id === line.resolved?.variantId,
  );

  const selectedProduct = selectedProductId
    ? productById.get(selectedProductId)
    : undefined;

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) {
      return catalog;
    }
    return catalog.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.aliases.some((a) => a.toLowerCase().includes(q)),
    );
  }, [catalog, search]);

  const openEditor = (presetProductId?: string, presetVariantId?: string) => {
    const initProductId =
      presetProductId ??
      line.resolved?.productId ??
      line.candidates[0]?.productId ??
      catalog[0]?.id ??
      "";
    const initProduct = productById.get(initProductId);
    const initVariantId =
      presetVariantId ??
      ((!presetProductId && line.resolved?.variantId) ||
        initProduct?.variants[0]?.id ||
        "");
    setSelectedProductId(initProductId);
    setSelectedVariantId(initVariantId);
    setSearch(initProduct?.name ?? "");
    setQty(line.resolved?.qty ?? line.parsed.qty ?? null);
    setDropdownOpen(false);
    setEditing(true);
  };

  const handleSelectProduct = (product: Product) => {
    setSelectedProductId(product.id);
    setSearch(product.name);
    setSelectedVariantId(product.variants[0]?.id ?? "");
    setDropdownOpen(false);
  };

  const handleSave = async () => {
    if (!selectedProductId || !selectedVariantId || qty === null || qty <= 0) {
      return;
    }
    await onEdit(line.lineId, {
      productId: selectedProductId,
      variantId: selectedVariantId,
      qty,
    });
    setEditing(false);
  };

  const handleClarificationTap = async (opt: ClarificationOption) => {
    const knownQty = line.resolved?.qty ?? line.parsed.qty;
    if (opt.productId && opt.variantId) {
      if (knownQty !== null && knownQty > 0) {
        await onEdit(line.lineId, {
          productId: opt.productId,
          variantId: opt.variantId,
          qty: knownQty,
        });
        return;
      }
      openEditor(opt.productId, opt.variantId);
      return;
    }
    if (opt.productId) {
      const prod = productById.get(opt.productId);
      if (
        prod &&
        prod.variants.length === 1 &&
        knownQty !== null &&
        knownQty > 0
      ) {
        await onEdit(line.lineId, {
          productId: prod.id,
          variantId: prod.variants[0].id,
          qty: knownQty,
        });
        return;
      }
      openEditor(opt.productId);
      return;
    }
    openEditor();
  };

  const badge = STATUS_META[line.status];
  const writtenText = line.parsed.productPhrase || line.rawText;

  return (
    <article
      className={`line-card ${badge.cardClass} ${isBlocking ? "line-card-blocking" : ""}`}
      data-line-id={line.lineId}
    >
      <div className="line-card-top">
        <div className="line-written">
          <span className="field-label">Written</span>
          <span className="written-text" title={line.rawText}>
            {writtenText}
          </span>
          {line.rawText && line.rawText !== writtenText && (
            <span className="written-original">Original: {line.rawText}</span>
          )}
        </div>
        <span className={`status-badge ${badge.className}`}>
          <StatusIcon status={line.status} />
          <span>{badge.label}</span>
        </span>
      </div>

      <dl className="line-details">
        <div className="detail-item detail-product">
          <dt>Product</dt>
          <dd>
            {resolvedProduct?.name ?? (
              <span className="detail-placeholder">Not selected</span>
            )}
          </dd>
        </div>
        <div className="detail-item">
          <dt>Size</dt>
          <dd>
            {resolvedVariant?.label ?? (
              <span className="detail-placeholder">Pick a size</span>
            )}
          </dd>
        </div>
        <div className="detail-item">
          <dt>Qty</dt>
          <dd className="detail-qty-value">
            {line.resolved?.qty ?? line.parsed.qty ?? (
              <span className="detail-placeholder">Not set</span>
            )}
          </dd>
        </div>
        <div className="detail-item detail-item-price">
          <dt>Price</dt>
          <dd>
            {line.resolved ? (
              <span className="detail-price-value">
                ₹{line.resolved.lineTotal.toLocaleString("en-IN")}
              </span>
            ) : (
              <span className="detail-placeholder">Not priced</span>
            )}
          </dd>
        </div>
      </dl>

      {line.status === "NEEDS_CLARIFICATION" &&
        line.clarification &&
        !isConfirmed && (
          <div className="clarification-box">
            <div className="clarification-question-row">
              <span className="clarification-icon" aria-hidden="true">
                ?
              </span>
              <p className="clarification-question">
                {line.clarification.question}
              </p>
            </div>
            <div className="clarification-options">
              {line.clarification.options.map((opt, idx) => {
                const optProduct = opt.productId
                  ? productById.get(opt.productId)
                  : undefined;
                const optVariant = opt.variantId
                  ? optProduct?.variants.find((v) => v.id === opt.variantId)
                  : undefined;
                const isQtyOption = /^\d+$/.test(opt.label.trim());
                const leftLabel = isQtyOption
                  ? `${opt.label} × ${optVariant?.label ?? "unit"}`
                  : optVariant
                    ? optVariant.label
                    : opt.label;
                const rightPrice = optVariant
                  ? isQtyOption
                    ? `₹${(Number(opt.label) * optVariant.price).toLocaleString("en-IN")}`
                    : `₹${optVariant.price.toLocaleString("en-IN")}`
                  : null;
                return (
                  <button
                    key={`${opt.label}-${idx}`}
                    type="button"
                    className="btn btn-option"
                    disabled={busy}
                    onClick={() => handleClarificationTap(opt)}
                  >
                    <span className="option-label">{leftLabel}</span>
                    {rightPrice && (
                      <span className="option-price">{rightPrice}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

      {line.status === "NOT_ON_LIST" && (
        <div className="not-on-list-box" role="note">
          Not on our list
        </div>
      )}

      {!isConfirmed && !editing && (
        <div className="line-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => openEditor()}
          >
            Edit
          </button>
          <button
            type="button"
            className="btn btn-danger-outline"
            disabled={busy}
            onClick={() => onRemove(line.lineId)}
          >
            Remove
          </button>
        </div>
      )}

      {editing && !isConfirmed && (
        <div className="edit-panel">
          <label className="edit-label" htmlFor={`search-${line.lineId}`}>
            Product
          </label>
          <div className="product-search-wrap">
            <input
              id={`search-${line.lineId}`}
              type="text"
              className="text-input"
              value={search}
              placeholder="Search catalog..."
              onFocus={() => setDropdownOpen(true)}
              onChange={(e) => {
                setSearch(e.target.value);
                setDropdownOpen(true);
              }}
            />
            {dropdownOpen && (
              <ul className="product-dropdown" role="listbox">
                {filteredProducts.length === 0 ? (
                  <li className="dropdown-empty">No matching products</li>
                ) : (
                  filteredProducts.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className={`dropdown-item ${
                          p.id === selectedProductId ? "dropdown-item-active" : ""
                        }`}
                        onClick={() => handleSelectProduct(p)}
                      >
                        {p.name}
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>

          {selectedProduct && (
            <>
              <span className="edit-label">Size / Variant</span>
              <div className="variant-picker">
                {selectedProduct.variants.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`btn btn-variant ${
                      v.id === selectedVariantId ? "btn-variant-selected" : ""
                    }`}
                    onClick={() => setSelectedVariantId(v.id)}
                  >
                    <span>{v.label}</span>
                    <span>₹{v.price}</span>
                  </button>
                ))}
              </div>
            </>
          )}

          <span className="edit-label">Quantity</span>
          <div className="qty-stepper">
            <button
              type="button"
              className="btn btn-stepper"
              aria-label="Decrease quantity"
              disabled={qty === null || qty <= 1}
              onClick={() => setQty((q) => (q === null ? null : Math.max(1, q - 1)))}
            >
              −
            </button>
            <span className="qty-value" aria-live="polite">
              {qty ?? <span className="detail-placeholder">Not set</span>}
            </span>
            <button
              type="button"
              className="btn btn-stepper"
              aria-label="Increase quantity"
              onClick={() => setQty((q) => (q === null ? 1 : q + 1))}
            >
              +
            </button>
          </div>

          <div className="edit-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                busy ||
                !selectedProductId ||
                !selectedVariantId ||
                qty === null ||
                qty <= 0
              }
              onClick={handleSave}
            >
              Save
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
