import { useEffect, useMemo, useRef, useState } from "react";
import type { LineStatus, OrderLine, Product } from "../../../shared/schemas";
import {
  computeInitialDraft,
  getStepMeta,
  matchVariantBySizePhrase,
  type LineDraft,
  type StepKind,
} from "./lineClarification";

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

function CheckIcon() {
  return (
    <svg
      className="option-check-icon"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
    </svg>
  );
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
  const [panelOpen, setPanelOpen] = useState(
    () => line.status === "NEEDS_CLARIFICATION",
  );
  const [draft, setDraft] = useState<LineDraft>(() =>
    computeInitialDraft(line, catalog),
  );
  const [search, setSearch] = useState("");
  const prevLineIdRef = useRef(line.lineId);

  useEffect(() => {
    if (prevLineIdRef.current !== line.lineId) {
      prevLineIdRef.current = line.lineId;
      setPanelOpen(line.status === "NEEDS_CLARIFICATION");
      setDraft(computeInitialDraft(line, catalog));
      setSearch("");
    }
  }, [line, catalog]);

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

  const selectedProduct = draft.productId
    ? productById.get(draft.productId)
    : undefined;
  const selectedVariant = selectedProduct?.variants.find(
    (v) => v.id === draft.variantId,
  );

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

  const openStepper = () => {
    setDraft(computeInitialDraft(line, catalog));
    setSearch("");
    setPanelOpen(true);
  };

  const closeStepper = () => {
    setDraft(computeInitialDraft(line, catalog));
    setSearch("");
    setPanelOpen(false);
  };

  const handleSelectProduct = (product: Product) => {
    setDraft((prev) => ({
      ...prev,
      productId: product.id,
      variantId: "",
      step: prev.ambiguousNumber !== null ? "ambiguity" : "size",
    }));
  };

  const handleAmbiguityChoice = (choice: "qty" | "size") => {
    if (!draft.ambiguousNumber) return;
    const num = Number(draft.ambiguousNumber);
    if (choice === "qty") {
      setDraft((prev) => ({
        ...prev,
        ambiguousChoice: "qty",
        qty: num > 0 ? num : null,
        variantId: "",
        step: "size",
      }));
      return;
    }

    const matched =
      matchVariantBySizePhrase(selectedProduct, `${draft.ambiguousNumber}kg`) ??
      matchVariantBySizePhrase(selectedProduct, `${draft.ambiguousNumber}l`) ??
      matchVariantBySizePhrase(selectedProduct, `${draft.ambiguousNumber}g`);

    setDraft((prev) => ({
      ...prev,
      ambiguousChoice: "size",
      variantId: matched?.id ?? "",
      qty: null,
      step: matched ? "qty" : "size",
    }));
  };

  const handleSelectVariant = (variantId: string) => {
    setDraft((prev) => ({
      ...prev,
      variantId,
      step: prev.qty === null ? "qty" : prev.step,
    }));
  };

  const handleQtyInputChange = (rawValue: string) => {
    const digitsOnly = rawValue.replace(/[^0-9]/g, "");
    if (!digitsOnly) {
      setDraft((prev) => ({ ...prev, qty: null }));
      return;
    }
    const parsed = Number.parseInt(digitsOnly, 10);
    setDraft((prev) => ({
      ...prev,
      qty: Number.isFinite(parsed) && parsed > 0 ? parsed : null,
    }));
  };

  const handleSave = async () => {
    if (
      !draft.productId ||
      !draft.variantId ||
      draft.qty === null ||
      draft.qty <= 0
    ) {
      return;
    }
    await onEdit(line.lineId, {
      productId: draft.productId,
      variantId: draft.variantId,
      qty: draft.qty,
    });
    setPanelOpen(false);
  };

  const goToStep = (step: StepKind) => {
    setDraft((prev) => ({ ...prev, step }));
  };

  const stepMeta = getStepMeta(draft);
  const canSave =
    !busy &&
    Boolean(draft.productId) &&
    Boolean(draft.variantId) &&
    draft.qty !== null &&
    draft.qty > 0;

  const summaryText = useMemo(() => {
    if (!selectedVariant && draft.qty === null) {
      return null;
    }
    if (selectedProduct && selectedVariant && draft.qty !== null && draft.qty > 0) {
      const total = (selectedVariant.price * draft.qty).toLocaleString("en-IN");
      return `${selectedProduct.name} - ${selectedVariant.label} x ${draft.qty} = Rs ${total}`;
    }
    if (selectedProduct && selectedVariant) {
      return `${selectedProduct.name} - ${selectedVariant.label} (Rs ${selectedVariant.price.toLocaleString("en-IN")})`;
    }
    if (draft.qty !== null && draft.qty > 0) {
      const unitWord = draft.qty === 1 ? "pack" : "packs";
      const prefix = selectedProduct ? `${selectedProduct.name} - ` : "";
      return `${prefix}${draft.qty} ${unitWord}`;
    }
    return null;
  }, [selectedProduct, selectedVariant, draft.qty]);

  const badge = STATUS_META[line.status];
  const writtenText = line.parsed.productPhrase || line.rawText;

  const stepTitle = (() => {
    switch (draft.step) {
      case "product":
        return "Pick a product";
      case "ambiguity":
        return `What does ${draft.ambiguousNumber} mean?`;
      case "size":
        return "Pick a size";
      case "qty":
        return "How many?";
    }
  })();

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
              <span className="detail-placeholder">—</span>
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

      {line.status === "NOT_ON_LIST" && !panelOpen && (
        <div className="not-on-list-box" role="note">
          Not on our list
        </div>
      )}

      {!isConfirmed && !panelOpen && (
        <div className="line-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={openStepper}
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

      {panelOpen && !isConfirmed && (
        <div className="decision-panel" data-step={draft.step}>
          <div className="decision-header">
            <div className="decision-header-left">
              {draft.step === "qty" && selectedProduct && selectedProduct.variants.length > 1 && (
                <button
                  type="button"
                  className="btn-back"
                  onClick={() => goToStep("size")}
                >
                  ← Back
                </button>
              )}
              <span className="step-indicator">
                Step {stepMeta.current} of {stepMeta.total}
              </span>
            </div>
            {selectedProduct && draft.step !== "product" && (
              <button
                type="button"
                className="btn-link"
                onClick={() => goToStep("product")}
              >
                Change product
              </button>
            )}
          </div>

          <p className="decision-title">{stepTitle}</p>

          {draft.step === "product" && (
            <div className="decision-step-body">
              {line.candidates.length > 0 && (
                <div className="option-list">
                  {line.candidates.slice(0, 3).map((c) => {
                    const p = productById.get(c.productId);
                    if (!p) return null;
                    const isSelected = p.id === draft.productId;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`btn option-row ${
                          isSelected ? "option-row-selected" : ""
                        }`}
                        aria-pressed={isSelected}
                        onClick={() => handleSelectProduct(p)}
                      >
                        <span className="option-label">{p.name}</span>
                        {isSelected && <CheckIcon />}
                      </button>
                    );
                  })}
                </div>
              )}

              <label
                className="edit-label"
                htmlFor={`search-${line.lineId}`}
              >
                Search catalog
              </label>
              <input
                id={`search-${line.lineId}`}
                type="text"
                className="text-input"
                value={search}
                placeholder="Search catalog..."
                onChange={(e) => setSearch(e.target.value)}
              />
              <ul className="product-dropdown" role="listbox">
                {filteredProducts.length === 0 ? (
                  <li className="dropdown-empty">No matching products</li>
                ) : (
                  filteredProducts.map((p) => {
                    const isSelected = p.id === draft.productId;
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          className={`dropdown-item ${
                            isSelected ? "dropdown-item-active" : ""
                          }`}
                          onClick={() => handleSelectProduct(p)}
                        >
                          <span>{p.name}</span>
                          {isSelected && <CheckIcon />}
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>
          )}

          {draft.step === "ambiguity" && draft.ambiguousNumber !== null && (
            <div className="decision-step-body">
              <div className="option-list">
                <button
                  type="button"
                  className={`btn option-row ${
                    draft.ambiguousChoice === "qty" ? "option-row-selected" : ""
                  }`}
                  aria-pressed={draft.ambiguousChoice === "qty"}
                  onClick={() => handleAmbiguityChoice("qty")}
                >
                  <span className="option-label">
                    {draft.ambiguousNumber} packs (pick size next)
                  </span>
                  {draft.ambiguousChoice === "qty" && <CheckIcon />}
                </button>
                <button
                  type="button"
                  className={`btn option-row ${
                    draft.ambiguousChoice === "size" ? "option-row-selected" : ""
                  }`}
                  aria-pressed={draft.ambiguousChoice === "size"}
                  onClick={() => handleAmbiguityChoice("size")}
                >
                  <span className="option-label">
                    {draft.ambiguousNumber} kg size (pick quantity next)
                  </span>
                  {draft.ambiguousChoice === "size" && <CheckIcon />}
                </button>
              </div>
            </div>
          )}

          {draft.step === "size" && selectedProduct && (
            <div className="decision-step-body">
              <div className="option-list">
                {selectedProduct.variants.map((v) => {
                  const isSelected = v.id === draft.variantId;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      className={`btn option-row ${
                        isSelected ? "option-row-selected" : ""
                      }`}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectVariant(v.id)}
                    >
                      <span className="option-label">{v.label}</span>
                      <span className="option-right">
                        <span className="option-price">
                          ₹{v.price.toLocaleString("en-IN")}
                        </span>
                        {isSelected && <CheckIcon />}
                      </span>
                    </button>
                  );
                })}
              </div>
              {draft.variantId && (
                <button
                  type="button"
                  className="btn btn-secondary step-nav-btn"
                  onClick={() => goToStep("qty")}
                >
                  Next: Quantity
                </button>
              )}
            </div>
          )}

          {draft.step === "qty" && (
            <div className="decision-step-body">
              <label
                className="qty-prompt-label"
                htmlFor={`qty-${line.lineId}`}
              >
                Choose quantity
              </label>
              <div className="qty-stepper">
                <button
                  type="button"
                  className="btn btn-stepper"
                  aria-label="Decrease quantity"
                  disabled={draft.qty === null || draft.qty <= 1}
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      qty: prev.qty === null ? null : Math.max(1, prev.qty - 1),
                    }))
                  }
                >
                  −
                </button>
                <input
                  id={`qty-${line.lineId}`}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  className="qty-input"
                  placeholder="0"
                  aria-label="Quantity"
                  value={draft.qty === null ? "" : String(draft.qty)}
                  onChange={(e) => handleQtyInputChange(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-stepper"
                  aria-label="Increase quantity"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      qty: prev.qty === null ? 1 : prev.qty + 1,
                    }))
                  }
                >
                  +
                </button>
              </div>
            </div>
          )}

          <div
            className={`live-summary-strip ${
              summaryText ? "live-summary-active" : "live-summary-empty"
            }`}
            aria-live="polite"
          >
            {summaryText ?? "Nothing selected yet"}
          </div>

          <div className="edit-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={!canSave}
              onClick={handleSave}
            >
              Save line
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={closeStepper}
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
