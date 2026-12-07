export default function LoadingSpinner({ label = "Loading...", fullPage = false }) {
  return (
    <div
      className={fullPage ? "loading-fullpage" : "loading-inline"}
      role="status"
      aria-live="polite"
    >
      <div className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
