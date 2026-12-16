import type { Order } from "../../../shared/schemas";
import type { GateResult } from "../api";

interface ReviewFooterProps {
  order: Order;
  gate: GateResult;
  busy: boolean;
  onConfirm: () => void;
}

export function ReviewFooter({
  order,
  gate,
  busy,
  onConfirm,
}: ReviewFooterProps) {
  const resolvedCount = order.summary.matched + order.summary.edited;
  const isConfirmed = order.state === "CONFIRMED";
  const blockingCount = gate.blockingLineIds.length;
  const firstBlockingId = gate.blockingLineIds[0];

  const handleScrollToFirstBlocking = () => {
    if (!firstBlockingId) return;
    const target = document.querySelector(
      `[data-line-id="${CSS.escape(firstBlockingId)}"]`,
    );
    if (target instanceof HTMLElement) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  return (
    <footer className="sticky-footer">
      <div className="footer-inner">
        <div className="footer-meta">
          <div className="footer-summary">
            {resolvedCount} of {order.summary.totalLines} lines matched
          </div>
          {!isConfirmed && blockingCount > 0 && (
            <button
              type="button"
              className="footer-blocking-btn"
              onClick={handleScrollToFirstBlocking}
            >
              {blockingCount === 1
                ? "1 line needs attention"
                : `${blockingCount} lines need attention`}
            </button>
          )}
        </div>

        <div className="footer-right">
          <div className="footer-total">
            ₹{order.total.toLocaleString("en-IN")}
          </div>
          <button
            type="button"
            className="btn btn-primary btn-confirm"
            disabled={isConfirmed || !gate.ok || busy}
            onClick={onConfirm}
          >
            {isConfirmed ? "Confirmed" : busy ? "Saving..." : "Confirm"}
          </button>
        </div>
      </div>
    </footer>
  );
}
