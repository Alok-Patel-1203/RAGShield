import React from "react";

export function DataTable({
  headers,
  rows,
  onRowClick,
  rowClickable = false,
}) {
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
      <table className="w-full text-sm text-slate-600">
        <thead className="bg-slate-50">
          <tr className="border-b border-slate-200">
            {headers.map((h) => (
              <th
                key={h.key}
                className="p-3 text-left font-medium text-slate-700 whitespace-nowrap"
              >
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIdx) => (
            <tr
              key={row.id || rowIdx}
              className={`border-b border-slate-100 last:border-b-0 ${
                rowClickable ? "cursor-pointer hover:bg-slate-50" : ""
              }`}
              onClick={rowClickable && onRowClick ? () => onRowClick(row) : undefined}
            >
              {headers.map((h) => (
                <td key={h.key} className="p-3 align-top">
                  {h.render ? h.render(row[h.key], row) : String(row[h.key] ?? "-")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
