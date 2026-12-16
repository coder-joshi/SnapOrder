import { useEffect, useRef, useState } from "react";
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
import { CartDrawer } from "./components/CartDrawer";
import { ImageViewerModal } from "./components/ImageViewerModal";
import { LineCard } from "./components/LineCard";
import { Navbar } from "./components/Navbar";
import { OrderImagePanel } from "./components/OrderImagePanel";
import { ReviewFooter } from "./components/ReviewFooter";
import { UploadScreen } from "./components/UploadScreen";
import { getCartLines } from "./orderHelpers";

export function App() {
  const [catalog, setCatalog] = useState<Product[]>([]);
  const [order, setOrder] = useState<Order | null>(null);
  const [gate, setGate] = useState<GateResult>({ ok: false, blockingLineIds: [] });
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string | null>(null);
  const [imageViewerOpen, setImageViewerOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const imageUrlRef = useRef<string | null>(null);

  const replaceImageUrl = (nextUrl: string | null) => {
    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
    }
    imageUrlRef.current = nextUrl;
    setImageUrl(nextUrl);
  };

  useEffect(() => {
    return () => {
      if (imageUrlRef.current) {
        URL.revokeObjectURL(imageUrlRef.current);
        imageUrlRef.current = null;
      }
    };
  }, []);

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
      replaceImageUrl(URL.createObjectURL(file));
      setImageName(file.name);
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
    replaceImageUrl(null);
    setImageName(null);
    setImageViewerOpen(false);
    setCartOpen(false);
    setOrder(null);
    setGate({ ok: false, blockingLineIds: [] });
    setError(null);
  };

  const handleSelectAttentionLine = (lineId: string) => {
    setCartOpen(false);
    const target = document.querySelector(
      `[data-line-id="${CSS.escape(lineId)}"]`,
    );
    if (target instanceof HTMLElement) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const cartCount = order ? getCartLines(order).length : 0;

  if (!order) {
    return (
      <>
        <Navbar
          showActions={false}
          imageUrl={null}
          cartCount={0}
          busy={uploading}
          onOpenImage={() => {}}
          onOpenCart={() => {}}
          onNewScan={handleReset}
        />
        <main className="app-shell">
          <UploadScreen
            loading={uploading}
            error={error}
            onUpload={handleUpload}
          />
        </main>
      </>
    );
  }

  const blockingSet = new Set(gate.blockingLineIds);

  return (
    <>
      <Navbar
        showActions
        imageUrl={imageUrl}
        cartCount={cartCount}
        busy={busy}
        onOpenImage={() => setImageViewerOpen(true)}
        onOpenCart={() => setCartOpen(true)}
        onNewScan={handleReset}
      />

      <div className="app-shell review-layout">
        <OrderImagePanel
          imageUrl={imageUrl}
          caption={imageName || order.imageRef}
          onOpenMobileViewer={() => setImageViewerOpen(true)}
        />

        <div className="review-main-col">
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
      </div>

      <ImageViewerModal
        isOpen={imageViewerOpen}
        imageUrl={imageUrl}
        caption={imageName || order.imageRef}
        onClose={() => setImageViewerOpen(false)}
      />

      <CartDrawer
        isOpen={cartOpen}
        order={order}
        catalog={catalog}
        gate={gate}
        busy={busy}
        onClose={() => setCartOpen(false)}
        onRemove={handleRemove}
        onConfirm={handleConfirm}
        onSelectAttentionLine={handleSelectAttentionLine}
      />
    </>
  );
}
