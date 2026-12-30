import { Loader2, AlertCircle, AlertTriangle } from "lucide-react";

// Reusable loading / error / warning indicators.
// NOTE: class names are static strings so Tailwind can detect them at build time.

const spinnerSizes = { sm: "w-4 h-4", md: "w-6 h-6", lg: "w-10 h-10" };

export function LoadingSpinner({ size = "md", text = "Loading..." }) {
  return (
    <div className="flex items-center gap-2 text-sm text-slate-500">
      <Loader2 className={`${spinnerSizes[size] || spinnerSizes.md} animate-spin`} />
      <span>{text}</span>
    </div>
  );
}

// Grey placeholder blocks while data loads.
export function LoadingSkeleton({ count = 3, height = "h-4" }) {
  return (
    <div className="space-y-2 w-full">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={`bg-slate-200 rounded ${height} w-full animate-pulse`} />
      ))}
    </div>
  );
}

export function ErrorMessage({ message }) {
  return (
    <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-red-700 text-sm flex items-start gap-2">
      <AlertCircle size={16} className="mt-0.5 flex-shrink-0" />
      <span>{message}</span>
    </div>
  );
}
