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

  return (
    <footer className="sticky-footer">
      <div className="footer-inner">
        <div className="footer-meta">
          <div className="footer-summary">
            {resolvedCount} of {order.summary.totalLines} lines matched
          </div>
          {!isConfirmed && gate.blockingLineIds.length > 0 && (
            <div className="footer-blocking">
              Resolve: {gate.blockingLineIds.join(", ")}
            </div>
          )}
        </div>

        <div className="footer-right">
          <div className="footer-total">₹{order.total}</div>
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
