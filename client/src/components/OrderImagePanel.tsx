interface OrderImagePanelProps {
  imageUrl: string | null;
  caption: string;
  onOpenMobileViewer: () => void;
}

export function OrderImagePanel({
  imageUrl,
  caption,
  onOpenMobileViewer,
}: OrderImagePanelProps) {
  return (
    <aside className="review-image-pane" aria-label="Uploaded order photo">
      {/* Desktop (>= 900px) sticky image card */}
      <div className="image-card desktop-only-pane">
        <div className="image-card-header">
          <span className="image-card-caption" title={caption}>
            {caption}
          </span>
        </div>

        <div className="image-scroll-area">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt="Uploaded handwritten order"
              className="review-image-full"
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
