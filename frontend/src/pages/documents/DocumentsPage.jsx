import React, { useState, useEffect } from "react";
import { Upload, FileText, Trash2, Loader2, ShieldAlert } from "lucide-react";
import { StatusBadge } from "../../components/StatusBadge.jsx";
import { DataTable } from "../../components/Table.jsx";
import { mockDocuments } from "../../mock/mockData.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { LoadingSpinner } from "../../components/LoadingUtils.jsx";
import { ErrorMessage } from "../../components/ErrorMessage.jsx";
import { ConfirmDialog } from "../../components/Documents.jsx";
import { SecurityWarning } from "../../components/SecurityWarning.jsx";

export default function DocumentsPage() {
  const { isAdmin } = useAuth();
  const [documents, setDocuments] = useState(mockDocuments);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [title, setTitle] = useState("");
  const [classification, setClassification] = useState("Internal");
  const [error, setError] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);
  const [detailsDoc, setDetailsDoc] = useState(null);

  // Handle a dropped/selected file. In production this would POST to Express.
  const handleFile = (file) => {
    setError("");
    if (!file) return;
    const name = file.name.toLowerCase();
    if (!(name.endsWith(".pdf") || name.endsWith(".txt"))) {
      setError("Only PDF and TXT files are allowed.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("File is too large. Max size is 10 MB.");
      return;
    }

    // Simulate upload + processing with progress.
    setUploading(true);
    setProgress(0);
    const timer = setInterval(() => {
      setProgress((p) => {
        const next = Math.min(p + 20, 100);
        if (next === 100) {
          clearInterval(timer);
          setUploading(false);
          const newDoc = {
            id: `d${Date.now()}`,
            title: title.trim() || file.name,
            classification,
            status: "processing",
            pages: 1,
            owner: "You",
            uploadedAt: new Date().toISOString().slice(0, 10),
            quarantined: false,
          };
          setDocuments((prev) => [newDoc, ...prev]);
          setTitle("");
        }
        return next;
      });
    }, 300);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files?.[0]);
  };

  const handleDelete = (id) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    setPendingDelete(null);
  };

  const handleRelease = (id) => {
    setDocuments((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: "approved", quarantined: false } : d))
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Document Management</h1>
        <p className="text-slate-500 text-sm mt-1">
          Upload, classify and manage documents used by the secure RAG pipeline.
        </p>
      </div>

      {/* Upload section */}
      <div className="card mb-4">
        <h2 className="text-semibold text-navy-900 mb-4">Upload Document</h2>
        <div className="grid md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Document Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input"
              placeholder="e.g. AI Safety Policy v3"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Classification</label>
            <select
              value={classification}
              onChange={(e) => setClassification(e.target.value)}
              className="input"
            >
              <option>Public</option>
              <option>Internal</option>
              <option>Confidential</option>
              <option>Restricted</option>
            </select>
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-lg p-10 text-center transition-colors ${
            dragging ? "border-teal-500 bg-teal-50" : "border-slate-300"
          }`}
        >
          <Upload className="mx-auto text-slate-400 mb-2" size={28} />
          <p className="text-sm text-slate-600">
            Drag and drop a PDF or TXT file here, or
          </p>
          <label className="inline-block mt-2 cursor-pointer text-teal-600 font-medium hover:underline">
            browse files
            <input
              type="file"
              accept=".pdf,.txt"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </label>
        </div>

        {uploading && (
          <div className="mt-4">
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Loader2 size={16} className="animate-spin" />
              Uploading & scanning... {progress}%
            </div>
            <div className="w-full bg-slate-200 rounded-full h-2 mt-2">
              <div
                className="bg-teal-600 h-2 rounded-full transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {error && (
          <p className="mt-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded px-3 py-2">
            {error}
          </p>
        )}
      </div>

      {/* Document list */}
      <div className="card">
        <h2 className="font-semibold text-navy-900 mb-4">
          Documents ({documents.length})
        </h2>
        <div className="space-y-3">
          {documents.map((doc) => (
            <div
              key={doc.id}
              className="flex flex-col md:flex-row md:items-center justify-between gap-3 border border-slate-200 rounded-lg p-4"
            >
              <div className="flex items-start gap-3">
                <FileText className="text-slate-400 mt-0.5" size={20} />
                <div>
                  <p className="font-medium text-slate-800">{doc.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {doc.classification} · {doc.pages} pages · {doc.owner} · {doc.uploadedAt}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={doc.status} />
                <button
                  onClick={() => setDetailsDoc(doc)}
                  className="btn-secondary text-xs"
                >
                  Details
                </button>
                <button
                  onClick={() => setPendingDelete(doc)}
                  className="text-red-600 hover:bg-red-50 p-2 rounded-lg"
                  aria-label="Delete document"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
          {documents.length === 0 && (
            <p className="text-sm text-slate-500">No documents yet.</p>
          )}
        </div>
      </div>

      {/* Admin quarantine review */}
      {isAdmin && (
        <div className="card">
          <div className="flex items-center gap-2 mb-4">
            <ShieldAlert className="text-amber-500" size={20} />
            <h2 className="font-semibold text-navy-900">Quarantine Review</h2>
          </div>
          {documents.filter((d) => d.quarantined || d.status === "quarantined").length === 0 ? (
            <p className="text-sm text-slate-500">No documents in quarantine.</p>
          ) : (
            <div className="space-y-3">
              {documents
                .filter((d) => d.quarantined || d.status === "quarantined")
                .map((doc) => (
                  <div
                    key={doc.id}
                    className="border border-amber-200 bg-amber-50 rounded-lg p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-medium text-slate-800">{doc.title}</p>
                      <p className="text-xs text-slate-600">
                        Flagged during security scan · {doc.classification}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleRelease(doc.id)}
                        className="btn-primary text-xs"
                      >
                        Release
                      </button>
                      <button
                        onClick={() => setPendingDelete(doc)}
                        className="btn-secondary text-xs text-red-600"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Details dialog */}
      {detailsDoc && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md">
            <h3 className="font-bold text-navy-900 mb-3">{detailsDoc.title}</h3>
            <dl className="text-sm space-y-2">
              <div className="flex justify-between">
                <dt className="text-slate-500">Classification</dt>
                <dd className="text-slate-800">{detailsDoc.classification}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Status</dt>
                <dd><StatusBadge status={detailsDoc.status} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Pages</dt>
                <dd className="text-slate-800">{detailsDoc.pages}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Owner</dt>
                <dd className="text-slate-800">{detailsDoc.owner}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Uploaded</dt>
                <dd className="text-slate-800">{detailsDoc.uploadedAt}</dd>
              </div>
            </dl>
            <button
              onClick={() => setDetailsDoc(null)}
              className="btn-secondary w-full mt-5"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {pendingDelete && (
        <ConfirmDialog
          title="Delete Document"
          message={`Delete "${pendingDelete.title}"? This cannot be undone.`}
          confirmLabel="Delete"
          onConfirm={() => handleDelete(pendingDelete.id)}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}