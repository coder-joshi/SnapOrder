import { useRef } from "react";

interface UploadScreenProps {
  loading: boolean;
  error: string | null;
  onUpload: (file: File) => void;
}

export function UploadScreen({ loading, error, onUpload }: UploadScreenProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUpload(file);
    }
    e.target.value = "";
  };

  return (
    <section className="upload-screen" aria-label="Upload order list">
      <div className="upload-card">
        <h1 className="app-title">SnapOrder</h1>
        <p className="app-subtitle">
          Take a photo of a handwritten grocery list to match items and review
          prices.
        </p>

        <input
          ref={inputRef}
          id="order-image-input"
          type="file"
          accept="image/*"
          capture="environment"
          className="visually-hidden"
          onChange={handleChange}
          disabled={loading}
        />

        <label
          htmlFor="order-image-input"
          className={`btn btn-primary btn-block ${loading ? "btn-disabled" : ""}`}
        >
          {loading ? "Reading list..." : "Take Photo / Choose Image"}
        </label>

        {loading && (
          <div className="loading-box" role="status" aria-live="polite">
            <span className="spinner" aria-hidden="true" />
            <span>Extracting items and matching catalog...</span>
          </div>
        )}

        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}
      </div>
    </section>
  );
}
