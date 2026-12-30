import React from "react";

export function TestResultBadge({ status }) {
  const variants = {
    passed: { bg: "bg-teal-100", text: "text-teal-700" },
    failed: { bg: "bg-red-100", text: "text-red-700" },
    inconclusive: { bg: "bg-amber-100", text: "text-amber-700" },
  };
  const v = variants[status || "inconclusive"] || variants.inconclusive;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${v.bg} ${v.text}`}
    >
      {status}
    </span>
  );
}
