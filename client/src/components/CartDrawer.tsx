import { useEffect } from "react";
import type { LineStatus, Order, Product } from "../../../shared/schemas";
import type { GateResult } from "../api";
import { getAttentionLines, getCartLines } from "../orderHelpers";

interface CartDrawerProps {
  isOpen: boolean;
  order: Order;
  catalog: Product[];
  gate: GateResult;
  busy: boolean;
  onClose: () => void;
  onRemove: (lineId: string) => Promise<void>;
  onConfirm: () => Promise<void>;
  onSelectAttentionLine: (lineId: string) => void;
}

const ATTENTION_STATUS_META: Record<
  LineStatus,
  { label: string; className: string }
> = {
  MATCHED: { label: "Matched", className: "badge-matched" },
  NEEDS_CLARIFICATION: {
    label: "Needs clarification",
    className: "badge-clarify",
  },
  NOT_ON_LIST: { label: "Not on list", className: "badge-not-on-list" },
  EDITED: { label: "Edited", className: "badge-edited" },
};

export function CartDrawer({
  isOpen,
  order,
  catalog,
  gate,
  busy,
  onClose,
  onRemove,
  onConfirm,
  onSelectAttentionLine,
}: CartDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const cartLines = getCartLines(order);
  const attentionLines = getAttentionLines(order);
  const isConfirmed = order.state === "CONFIRMED";

  const productMap = new Map(catalog.map((p) => [p.id, p]));

  return (
    <div
      className="cart-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Order cart"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="cart-drawer">
        <div className="cart-header">
          <h2 className="cart-title">Cart</h2>
          <button
            type="button"
            className="cart-close-btn"
            onClick={onClose}
            aria-label="Close cart"
          >
            ×
          </button>
        </div>

        <div className="cart-body">
          {isConfirmed && (
            <div className="confirmed-banner" role="status">
              Order confirmed
            </div>
          )}

          <section className="cart-section" aria-label="In cart">
            <h3 className="cart-section-title">In cart</h3>

            {cartLines.length === 0 ? (
              <p className="cart-empty">
                Nothing in your cart yet. Resolve the lines to add them.
              </p>
            ) : (
              <ul className="cart-item-list">
                {cartLines.map((line) => {
                  const resolved = line.resolved!;
                  const product = productMap.get(resolved.productId);
                  const variant = product?.variants.find(
                    (v) => v.id === resolved.variantId,
                  );
                  const productName =
                    product?.name ?? line.parsed.productPhrase ?? line.rawText;
                  const sizeLabel = variant?.label ?? line.parsed.sizePhrase ?? "";

                  return (
                    <li key={line.lineId} className="cart-item">
                      <div className="cart-item-info">
                        <div className="cart-item-name">{productName}</div>
                        <div className="cart-item-meta">
                          {sizeLabel ? `${sizeLabel} · ` : ""}
                          {resolved.qty} × ₹
                          {resolved.unitPrice.toLocaleString("en-IN")}
                        </div>
                      </div>

                      <div className="cart-item-right">
                        <span className="cart-item-total">
                          ₹{resolved.lineTotal.toLocaleString("en-IN")}
                        </span>
                        {!isConfirmed && (
                          <button
                            type="button"
                            className="btn btn-danger-outline cart-remove-btn"
                            disabled={busy}
                            onClick={() => void onRemove(line.lineId)}
                            aria-label={`Remove ${productName}`}
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {attentionLines.length > 0 && (
            <section
              className="cart-section"
              aria-label={`Needs attention (${attentionLines.length})`}
            >
              <h3 className="cart-section-title">
                Needs attention ({attentionLines.length})
              </h3>
              <ul className="cart-attention-list">
                {attentionLines.map((line) => {
                  const meta = ATTENTION_STATUS_META[line.status];
                  return (
                    <li key={line.lineId}>
                      <button
                        type="button"
                        className="cart-attention-btn"
                        onClick={() => onSelectAttentionLine(line.lineId)}
                      >
                        <span className="cart-attention-text">
                          {line.rawText}
                        </span>
                        <span className={`status-badge ${meta.className}`}>
                          {meta.label}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>

        <div className="cart-footer">
          <div className="cart-footer-total-row">
            <span className="cart-footer-label">Total</span>
            <span className="cart-footer-total">
              ₹{order.total.toLocaleString("en-IN")}
            </span>
          </div>

          {!isConfirmed && (
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={!gate.ok || busy}
              onClick={() => void onConfirm()}
            >
              {busy ? "Saving..." : "Confirm"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
