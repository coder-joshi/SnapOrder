import { useEffect, useState } from "react";
import type { Order, Product } from "../../shared/schemas";
import {
  ApiError,
  confirmOrder,
  deleteOrderLine,
  editOrderLine,
  fetchCatalog,
  uploadOrderImage,
  type GateResult,
} from "./api";
import { LineCard } from "./components/LineCard";
import { ReviewFooter } from "./components/ReviewFooter";
import { UploadScreen } from "./components/UploadScreen";

export function App() {
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [order, setOrder] = useState<Order | null>(null);
  const [gate, setGate] = useState<GateResult>({ ok: false, blockingLineIds: [] });
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCatalog()
      .then(setCatalog)
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load catalog");
      });
  }, []);

  const handleUpload = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const result = await uploadOrderImage(file);
      setOrder(result.order);
      setGate(result.gate);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process image");
    } finally {
      setUploading(false);
    }
  };

  const handleEdit = async (
    lineId: string,
    payload: { productId: string; variantId: string; qty: number },
  ) => {
    if (!order) return;
    setError(null);
    setBusy(true);
    try {
      const result = await editOrderLine(order.orderId, lineId, payload);
      setOrder(result.order);
      setGate(result.gate);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update line");
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (lineId: string) => {
    if (!order) return;
    setError(null);
    setBusy(true);
    try {
      const result = await deleteOrderLine(order.orderId, lineId);
      setOrder(result.order);
      setGate(result.gate);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove line");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!order) return;
    setError(null);
    setBusy(true);
    try {
      const result = await confirmOrder(order.orderId);
      setOrder(result.order);
      setGate(result.gate);
    } catch (err) {
      if (err instanceof ApiError && err.blockingLineIds) {
        setGate({ ok: false, blockingLineIds: err.blockingLineIds });
      }
      setError(err instanceof Error ? err.message : "Failed to confirm order");
    } finally {
      setBusy(false);
    }
  };

  const handleReset = () => {
    setOrder(null);
    setGate({ ok: false, blockingLineIds: [] });
    setError(null);
  };

  if (!order) {
    return (
      <main className="app-shell">
        <UploadScreen
          loading={uploading}
          error={error}
          onUpload={handleUpload}
        />
      </main>
    );
  }

  const blockingSet = new Set(gate.blockingLineIds);

  return (
    <div className="app-shell review-layout">
      <header className="review-header">
        <div className="header-text">
          <h1 className="header-title">Review Order</h1>
          <span className="header-sub">{order.imageRef}</span>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy}
          onClick={handleReset}
        >
          New Scan
        </button>
      </header>

      <main className="review-list">
        {order.state === "CONFIRMED" && (
          <div className="confirmed-banner" role="status">
            Order confirmed! Total: ₹{order.total}
          </div>
        )}

        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}

        {order.lines.length === 0 ? (
          <div className="empty-state">
            All lines removed. Tap "New Scan" to upload another list.
          </div>
        ) : (
          order.lines.map((line) => (
            <LineCard
              key={line.lineId}
              line={line}
              catalog={catalog}
              isBlocking={blockingSet.has(line.lineId)}
              isConfirmed={order.state === "CONFIRMED"}
              busy={busy}
              onEdit={handleEdit}
              onRemove={handleRemove}
            />
          ))
        )}
      </main>

      <ReviewFooter
        order={order}
        gate={gate}
        busy={busy}
        onConfirm={handleConfirm}
      />
    </div>
  );
}
