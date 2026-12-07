export default function AlertBanner({ variant = "info", message, onDismiss }) {
  if (!message) return null;

  return (
    <div className={`alert alert-${variant}`} role="alert">
      <span>{message}</span>
      {onDismiss && (
        <button
          type="button"
          className="btn btn-sm btn-outline"
          onClick={onDismiss}
          aria-label="Dismiss message"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}
