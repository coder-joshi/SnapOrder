import { useState } from "react";

interface OrderImagePanelProps {
  imageUrl: string | null;
  caption: string;
  onOpenMobileViewer: () => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.5;

export function OrderImagePanel({
  imageUrl,
  caption,
  onOpenMobileViewer,
}: OrderImagePanelProps) {
  const [zoom, setZoom] = useState(1);

  const handleZoomIn = () => {
    setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
  };

  const handleZoomOut = () => {
    setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));
  };

  const handleZoomReset = () => {
    setZoom(1);
  };

  return (
    <aside className="review-image-pane" aria-label="Uploaded order photo">
      {/* Desktop (>= 900px) sticky image card */}
      <div className="image-card desktop-only-pane">
        <div className="image-card-header">
          <span className="image-card-caption" title={caption}>
            {caption}
          </span>

          <div className="image-zoom-controls" aria-label="Image zoom controls">
            <button
              type="button"
              className="btn btn-secondary zoom-btn"
              onClick={handleZoomOut}
              disabled={!imageUrl || zoom <= MIN_ZOOM}
              aria-label="Zoom out"
            >
              −
            </button>
            <button
              type="button"
              className="btn btn-secondary zoom-btn zoom-reset-btn"
              onClick={handleZoomReset}
              disabled={!imageUrl || zoom === 1}
              aria-label="Reset zoom"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="btn btn-secondary zoom-btn"
              onClick={handleZoomIn}
              disabled={!imageUrl || zoom >= MAX_ZOOM}
              aria-label="Zoom in"
            >
              +
            </button>
          </div>
        </div>

        <div className="image-scroll-area">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt="Uploaded handwritten order"
              className="review-image-full"
              style={{ width: `${zoom * 100}%` }}
            />
          ) : (
            <div className="image-unavailable">
              Original image not available
            </div>
          )}
        </div>
      </div>

      {/* Mobile (< 900px) compact preview */}
      <button
        type="button"
        className="mobile-image-preview mobile-only-pane"
        onClick={onOpenMobileViewer}
        aria-label="Open full-screen image viewer"
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt="Uploaded handwritten order"
            className="mobile-image-thumb"
          />
        ) : (
          <div className="image-unavailable image-unavailable-compact">
            Original image not available
          </div>
        )}
        <span className="mobile-image-caption" title={caption}>
          {caption} — Tap to view
        </span>
      </button>
    </aside>
  );
}
