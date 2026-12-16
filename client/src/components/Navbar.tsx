interface NavbarProps {
  showActions: boolean;
  imageUrl: string | null;
  cartCount: number;
  busy: boolean;
  onOpenImage: () => void;
  onOpenCart: () => void;
  onNewScan: () => void;
}

function CartIcon() {
  return (
    <svg
      className="navbar-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="17" cy="20" r="1.5" />
      <path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h9.8a1 1 0 0 0 1-.8L21 7H6" />
    </svg>
  );
}

function ImagePlaceholderIcon() {
  return (
    <svg
      className="navbar-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="m21 15-4.5-4.5L7 20" />
    </svg>
  );
}

export function Navbar({
  showActions,
  imageUrl,
  cartCount,
  busy,
  onOpenImage,
  onOpenCart,
  onNewScan,
}: NavbarProps) {
  const cartLabel = `Cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`;

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <span className="navbar-brand">SnapOrder</span>

        {showActions && (
          <div className="navbar-actions">
            <button
              type="button"
              className="navbar-thumb-btn"
              onClick={onOpenImage}
              aria-label="View uploaded order image"
            >
              {imageUrl ? (
                <img
                  src={imageUrl}
                  alt="Uploaded handwritten order"
                  className="navbar-thumb-img"
                />
              ) : (
                <span className="navbar-thumb-fallback" aria-hidden="true">
                  <ImagePlaceholderIcon />
                </span>
              )}
            </button>

            <button
              type="button"
              className="navbar-cart-btn"
              onClick={onOpenCart}
              aria-label={cartLabel}
            >
              <CartIcon />
              <span className="navbar-cart-badge" aria-hidden="true">
                {cartCount}
              </span>
            </button>

            <button
              type="button"
              className="btn btn-secondary navbar-new-scan"
              disabled={busy}
              onClick={onNewScan}
            >
              New Scan
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
