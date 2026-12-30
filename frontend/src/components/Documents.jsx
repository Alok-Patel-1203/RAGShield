import React from "react";
import { StatusBadge } from "./StatusBadge.jsx";

export function DocumentCard({ document, onDelete, onQuarantineReview, isAdmin }) {
  return (
    <div className="card border-l-4 border-teal-500">
      <div className="flex justify-between items-start mb-3">
        <div className="flex-1">
          <h3 className="font-medium text-slate-800">{document.title}</h3>
          <p className="text-slate-500 text-sm mt-1">
            {document.classification} • {document.pages} pages •
            {document.uploadedAt ? new Date(document.uploadedAt).toLocaleDateString() : "N/A"}
          </p>
        </div>
        <StatusBadge status={document.status} variant="default" />
      </div>

      <div className="grid grid-cols-2 gap-2 text-slate-500 text-xs mt-2">
        <div>
          <span className="font-medium">Owner:</span> {document.owner}
        </div>
        <div>
          <span className="font-medium">Quarantined:</span>
          <span>{document.quarantined ? "Yes" : "No"}</span>
        </div>
      </div>

      {isAdmin && (
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => onQuarantineReview(document.id)}
            className="flex-1 btn-secondary text-sm"
          >
            Review Quarantine
          </button>
          <button
            onClick={() => onDelete(document.id)}
            className="flex-1 btn-secondary text-sm"
            style={{ background: "transparent", borderColor: "red", color: "red" }}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

// Generic reusable form input
export function FormInput({ label, type = "text", value, onChange, disabled, required, placeholder }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-slate-700">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        required={required}
        placeholder={placeholder || ""}
        className="input"
      />
    </div>
  );
}

// Drag-and-drop style file upload area
export function FileUploadInput({
  accept = ".pdf,.txt",
  onChange,
  disabled = false,
}) {
  return (
    <div className="cursor-pointer border-2 border-dashed border-slate-300 rounded-lg p-10 text-slate-500 hover:border-teal-500 hover:text-teal-600 transition-colors">
      <input
        type="file"
        accept={accept}
        onChange={(e) => onChange(e.target.files)}
        disabled={disabled}
        className="hidden"
      />
      <div className="flex flex-col items-center gap-2">
        <svg className="w-6 h-6 text-slate-400" viewBox="0 0 24 24">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M10 7a2 2 0 0 0-2 2 2 2 0 0 0 2 2h4a2 2 0 0 0 2-2 2 2 0 0 0-2-2h-4z" />
          <line x1="9" y1="20" x2="15" y2="20" />
          <line x1="12" y1="4" x2="12" y2="10" />
        </svg>
        <p className="text-xs font-medium">Drag and drop PDF or TXT here</p>
        <p className="text-[10px] opacity-60">.pdf • .txt</p>
      </div>
    </div>
  );
}

// Confirmation dialog modal
export function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
}) {
  return (
    <div className="fixed inset-0 bg-black/50 z-50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md mx-4">
        <div className="p-5 border-b border-slate-200">
          <h3 className="font-bold text-navy-900">{title}</h3>
        </div>
        <div className="p-5 space-y-4">
          <p className="text-slate-600">{message}</p>
          <div className="flex gap-3">
            <button onClick={onCancel} className="flex-1 btn-secondary text-sm">
              {cancelLabel}
            </button>
            <button onClick={onConfirm} className="btn-primary text-sm">
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
