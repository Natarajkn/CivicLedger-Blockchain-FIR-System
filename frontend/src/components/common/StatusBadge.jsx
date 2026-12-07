const STATUS_VARIANTS = {
  REGISTERED: "info",
  UNDER_REVIEW: "warning",
  INVESTIGATION_IN_PROGRESS: "warning",
  EVIDENCE_COLLECTED: "info",
  CHARGESHEET_FILED: "info",
  CLOSED: "success",
  SUBMITTED: "info",
  CONVERTED_TO_FIR: "success",
  REJECTED: "danger",
  CONFIRMED: "success",
  PENDING: "warning",
  FAILED: "danger",
  ADMIN: "info",
  POLICE_OFFICER: "warning",
  CITIZEN: "neutral",
};

export function formatStatusLabel(value) {
  if (!value) return "UNKNOWN";
  return String(value).replace(/_/g, " ");
}

export default function StatusBadge({ status, label }) {
  const variant = STATUS_VARIANTS[status] || "neutral";
  return <span className={`badge badge-${variant}`}>{label || formatStatusLabel(status)}</span>;
}
