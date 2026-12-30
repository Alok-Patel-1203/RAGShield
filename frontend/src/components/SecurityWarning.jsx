import { AlertTriangle } from "lucide-react";

// Amber warning banner used to surface security notices (e.g. a blocked
// prompt-injection attempt in the chat page).
export function SecurityWarning({ message }) {
  return (
    <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 mt-2">
      <div className="flex items-start gap-2">
        <AlertTriangle size={16} className="mt-0.5 flex-shrink-0 text-amber-500" />
        <div>
          <p className="text-amber-800 text-sm font-medium">{message}</p>
          <p className="text-amber-600 text-xs mt-0.5">
            Detection is heuristic and not perfect. The backend always applies
            authorization regardless of this warning.
          </p>
        </div>
      </div>
    </div>
  );
}
