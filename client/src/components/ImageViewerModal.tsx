import { useEffect } from "react";

interface ImageViewerModalProps {
  isOpen: boolean;
  imageUrl: string | null;
  caption: string;
  onClose: () => void;
}

export function ImageViewerModal({
  isOpen,
  imageUrl,
  caption,
  onClose,
}: ImageViewerModalProps) {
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

  return (
    <div
      className="image-viewer-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Uploaded order image"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="image-viewer-topbar">
        <span className="image-viewer-caption" title={caption}>
          {caption}
        </span>
        <button
          type="button"
          className="image-viewer-close"
          onClick={onClose}
          aria-label="Close image viewer"
        >
          ×
        </button>
      </div>

      <div className="image-viewer-body">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt="Uploaded handwritten order"
            className="image-viewer-img"
          />
        ) : (
          <div className="image-viewer-empty">
            Original image not available
          </div>
        )}
      </div>
    </div>
  );
}
