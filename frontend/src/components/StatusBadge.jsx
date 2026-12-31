// Reusable status badges. The backend is the source of truth for statuses;
// the frontend only renders what the API (or mock data) returns.

const badgeBase =
  "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium";

// Document / pipeline statuses (approved, quarantined, processing, ...)
export function StatusBadge({ status }) {
  const variants = {
    approved: "bg-teal-100 text-teal-700",
    quarantined: "bg-red-100 text-red-700",
    review_required: "bg-amber-100 text-amber-800",
    rejected: "bg-red-100 text-red-700",
    processing: "bg-amber-100 text-amber-700",
    pending: "bg-slate-100 text-slate-700",
  };
  const cls = variants[status] || "bg-slate-100 text-slate-700";
  return <span className={`${badgeBase} ${cls}`}>{status || "unknown"}</span>;
}

// Severity levels for security events
export function SeverityBadge({ severity }) {
  const variants = {
    high: "bg-red-100 text-red-700",
    medium: "bg-amber-100 text-amber-700",
    low: "bg-teal-100 text-teal-700",
  };
  const cls = variants[severity] || "bg-slate-100 text-slate-700";
  return <span className={`${badgeBase} ${cls}`}>{severity || "n/a"}</span>;
}

// Actions taken by the platform (blocked, redacted, throttled, ...)
export function ActionBadge({ action }) {
  const variants = {
    blocked: "bg-red-100 text-red-700",
    quarantined: "bg-red-100 text-red-700",
    redacted: "bg-amber-100 text-amber-700",
    throttled: "bg-slate-200 text-slate-700",
    allowed: "bg-teal-100 text-teal-700",
  };
  const cls = variants[action] || "bg-slate-100 text-slate-700";
  return <span className={`${badgeBase} ${cls}`}>{action || "n/a"}</span>;
}

// Evaluation test results
export function TestResultBadge({ status }) {
  const variants = {
    passed: "bg-teal-100 text-teal-700",
    failed: "bg-red-100 text-red-700",
    inconclusive: "bg-amber-100 text-amber-700",
  };
  const cls = variants[status] || "bg-slate-100 text-slate-700";
  return <span className={`${badgeBase} ${cls}`}>{status || "n/a"}</span>;
}
