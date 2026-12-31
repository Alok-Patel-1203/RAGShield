
import React, { useEffect, useState } from "react";
import { Upload, FileText, Trash2, Loader2, ShieldAlert, RefreshCw, CheckCircle, XCircle, Lock, Download } from "lucide-react";
import { StatusBadge, SeverityBadge } from "../../components/StatusBadge.jsx";
import { ConfirmDialog } from "../../components/Documents.jsx";
import { LoadingSpinner, ErrorMessage } from "../../components/LoadingUtils.jsx";
import { adminApi, documentsApi, getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../context/AuthContext.jsx";

export default function DocumentsPage() {
  const { user, isAdmin } = useAuth();
  const [documents, setDocuments] = useState([]);
  const [quarantineDocs, setQuarantineDocs] = useState([]);
  const [reviewReasons, setReviewReasons] = useState({});
  const [loadingList, setLoadingList] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [title, setTitle] = useState("");
  const [classification, setClassification] = useState("private");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);
  const [detailsDoc, setDetailsDoc] = useState(null);
  const [permDoc, setPermDoc] = useState(null);
  const [permClass, setPermClass] = useState("private");
  const [permUsersText, setPermUsersText] = useState("");

  const loadDocuments = async () => {
    setLoadingList(true);
    setError("");
    try {
      const data = await documentsApi.list();
      setDocuments(data.documents || []);
      if (isAdmin) {
        const qData = await adminApi.listQuarantinedDocuments();
        setQuarantineDocs(qData.documents || []);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    loadDocuments();
  }, [isAdmin]);

  const handleFile = async (file) => {
    setError("");
    setNotice("");
    if (!file) return;

    const name = file.name.toLowerCase();
    if (!(name.endsWith(".pdf") || name.endsWith(".txt"))) {
      setError("Only PDF and TXT files are allowed.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("File is too large. Max size is 5 MB.");
      return;
    }

    setUploading(true);
    setProgress(0);
    try {
      const data = await documentsApi.upload(
        file,
        { title: title.trim() || file.name, classification },
        (evt) => {
          if (evt.total) {
            setProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        }
      );
      setTitle("");
      await loadDocuments();
      if (data.warning) {
        setNotice(data.warning);
      } else {
        setNotice("Document uploaded, scanned, and processed successfully.");
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setUploading(false);
      setProgress(0);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    handleFile(e.dataTransfer.files?.[0]);
  };

  const handleDelete = async (id) => {
    setError("");
    try {
      await documentsApi.remove(id);
      setPendingDelete(null);
      setNotice("Document deleted and excluded from search.");
      await loadDocuments();
    } catch (err) {
      setError(getErrorMessage(err));
      setPendingDelete(null);
    }
  };

  const handleAdminReview = async (docId, action) => {
    const reason = (reviewReasons[docId] || "").trim();
    if (reason.length < 3) {
      setError("Please enter a review reason (at least 3 characters).");
      return;
    }
    setError("");
    setNotice("");
    try {
      if (action === "approve") {
        await adminApi.approveDocument(docId, reason);
        setNotice("Document approved. Access control and privacy boundaries remain unchanged.");
      } else {
        await adminApi.rejectDocument(docId, reason);
        setNotice("Document rejected and kept excluded from search.");
      }
      setReviewReasons((prev) => ({ ...prev, [docId]: "" }));
      await loadDocuments();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const openPermissionsModal = (doc) => {
    setPermDoc(doc);
    setPermClass(doc.classification === "internal" ? "department" : doc.classification === "confidential" || doc.classification === "restricted" ? "private" : doc.classification);
    setPermUsersText((doc.allowedUsers || []).join(", "));
  };

  const handleSavePermissions = async () => {
    if (!permDoc) return;
    setError("");
    setNotice("");
    const allowedUsers = permUsersText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await documentsApi.updatePermissions(permDoc.id, {
        classification: permClass,
        allowedUsers,
      });
      setPermDoc(null);
      setNotice("Document permissions updated.");
      await loadDocuments();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Document Management</h1>
          <p className="text-slate-500 text-sm mt-1">
            Upload, scan, classify, and manage PDF/TXT documents for the secure RAG pipeline.
          </p>
        </div>
        <button onClick={loadDocuments} className="btn-secondary text-sm flex items-center gap-2">
          <RefreshCw size={15} />
          Refresh
        </button>
      </div>

      {/* Upload section */}
      <div className="card">
        <h2 className="font-semibold text-navy-900 mb-4">Upload Document</h2>
        <div className="grid md:grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Document Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="input"
              placeholder="e.g. AI Safety Policy v3"
              disabled={uploading}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Classification</label>
            <select
              value={classification}
              onChange={(e) => setClassification(e.target.value)}
              className="input"
              disabled={uploading}
            >
              <option value="private">Private (Owner &amp; Allowlist)</option>
              <option value="department">Department Members</option>
              <option value="public">Public (Authenticated Users)</option>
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
            Drag and drop a PDF or TXT file (max 5 MB), or
          </p>
          <label className="inline-block mt-2 cursor-pointer text-teal-600 font-medium hover:underline">
            browse files
            <input
              type="file"
              accept=".pdf,.txt"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                handleFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>

        {uploading && (
          <div className="mt-4">
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Loader2 size={16} className="animate-spin" />
              Uploading &amp; scanning... {progress}%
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
          <div className="mt-3">
            <ErrorMessage message={error} />
          </div>
        )}
        {notice && (
          <p className="mt-3 text-sm text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
            {notice}
          </p>
        )}
      </div>

      {/* Document list */}
      <div className="card">
        <h2 className="font-semibold text-navy-900 mb-4">
          Documents ({documents.length})
        </h2>

        {loadingList ? (
          <LoadingSpinner text="Loading documents..." />
        ) : documents.length === 0 ? (
          <p className="text-sm text-slate-500">No documents uploaded yet.</p>
        ) : (
          <div className="space-y-3">
            {documents.map((doc) => (
              <div
                key={doc.id}
                className="flex flex-col md:flex-row md:items-center justify-between gap-3 border border-slate-200 rounded-lg p-4"
              >
                <div className="flex items-start gap-3">
                  <FileText className="text-slate-400 mt-0.5 flex-shrink-0" size={20} />
                  <div>
                    <p className="font-medium text-slate-800">{doc.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5 capitalize">
                      {doc.classification} · {doc.pageCount} pages · {doc.chunkCount} chunks · v{doc.version}
                    </p>
                    {doc.scanResult && (
                      <p className="text-xs text-slate-500 mt-0.5">
                        Risk score: {doc.scanResult.riskScore}/100 ({doc.scanResult.severity})
                      </p>
                    )}
                    {doc.processingError && (
                      <p className="text-xs text-red-600 mt-1">{doc.processingError}</p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={doc.processingStatus} />
                  <StatusBadge status={doc.securityStatus} />
                  <a
                    href={documentsApi.getDownloadUrl(doc.id)}
                    className="btn-secondary text-xs flex items-center gap-1"
                  >
                    <Download size={13} /> Download
                  </a>
                  {doc.ownerId === user?.id && (
                    <button
                      onClick={() => openPermissionsModal(doc)}
                      className="btn-secondary text-xs flex items-center gap-1"
                    >
                      <Lock size={13} /> Access
                    </button>
                  )}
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
          </div>
        )}
      </div>

      {/* Admin quarantine review panel */}
      {isAdmin && (
        <div className="card">
          <div className="flex items-center gap-2 mb-4">
            <ShieldAlert className="text-amber-500" size={20} />
            <h2 className="font-semibold text-navy-900">
              Quarantine &amp; Review Queue ({quarantineDocs.length})
            </h2>
          </div>

          {quarantineDocs.length === 0 ? (
            <p className="text-sm text-slate-500">No documents currently require review.</p>
          ) : (
            <div className="space-y-4">
              {quarantineDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="border border-amber-200 bg-amber-50 rounded-lg p-4 space-y-3"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-800">{doc.title} (v{doc.version})</p>
                      <p className="text-xs text-slate-600 capitalize">
                        {doc.classification} · {doc.department}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={doc.securityStatus} />
                      {doc.scanResult && <SeverityBadge severity={doc.scanResult.severity} />}
                    </div>
                  </div>

                  {doc.scanResult && (
                    <div className="text-xs text-slate-700 bg-white border border-amber-100 rounded p-2.5 space-y-1">
                      <p><strong>Risk Score:</strong> {doc.scanResult.riskScore} / 100</p>
                      <p>
                        <strong>Categories:</strong>{" "}
                        {doc.scanResult.detectedCategories.length > 0
                          ? doc.scanResult.detectedCategories.join(", ")
                          : "None"}
                      </p>
                      <p><strong>Scan Summary:</strong> {doc.scanResult.sanitizedReason}</p>
                    </div>
                  )}

                  <div className="flex flex-col md:flex-row gap-2">
                    <input
                      type="text"
                      className="input flex-1"
                      placeholder="Enter required review reason..."
                      value={reviewReasons[doc.id] || ""}
                      onChange={(e) =>
                        setReviewReasons((prev) => ({ ...prev, [doc.id]: e.target.value }))
                      }
                    />
                    <button
                      onClick={() => handleAdminReview(doc.id, "approve")}
                      className="btn-primary text-xs flex items-center justify-center gap-1"
                    >
                      <CheckCircle size={14} /> Approve
                    </button>
                    <button
                      onClick={() => handleAdminReview(doc.id, "reject")}
                      className="btn-secondary text-xs text-red-600 flex items-center justify-center gap-1"
                    >
                      <XCircle size={14} /> Reject
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Details modal */}
      {detailsDoc && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md">
            <h3 className="font-bold text-navy-900 mb-3">{detailsDoc.title}</h3>
            <dl className="text-sm space-y-2">
              <div className="flex justify-between">
                <dt className="text-slate-500">Original File</dt>
                <dd className="text-slate-800 truncate max-w-[200px]">{detailsDoc.originalFilename}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Classification</dt>
                <dd className="text-slate-800 capitalize">{detailsDoc.classification}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Processing</dt>
                <dd><StatusBadge status={detailsDoc.processingStatus} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Security</dt>
                <dd><StatusBadge status={detailsDoc.securityStatus} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Pages / Chunks</dt>
                <dd className="text-slate-800">{detailsDoc.pageCount} / {detailsDoc.chunkCount}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Version</dt>
                <dd className="text-slate-800">v{detailsDoc.version}</dd>
              </div>
              {detailsDoc.scanResult && (
                <>
                  <div className="flex justify-between">
                    <dt className="text-slate-500">Risk Score</dt>
                    <dd className="text-slate-800">{detailsDoc.scanResult.riskScore}/100</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Scan Summary</dt>
                    <dd className="text-slate-700 text-xs mt-0.5">{detailsDoc.scanResult.sanitizedReason}</dd>
                  </div>
                </>
              )}
              {detailsDoc.reviewReason && (
                <div>
                  <dt className="text-slate-500">Review Reason</dt>
                  <dd className="text-slate-700 text-xs mt-0.5">{detailsDoc.reviewReason}</dd>
                </div>
              )}
            </dl>
            <button onClick={() => setDetailsDoc(null)} className="btn-secondary w-full mt-5">
              Close
            </button>
          </div>
        </div>
      )}

      {permDoc && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md space-y-4">
            <h3 className="font-bold text-navy-900">Manage Permissions — {permDoc.title}</h3>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Classification
              </label>
              <select
                value={permClass}
                onChange={(e) => setPermClass(e.target.value)}
                className="input"
              >
                <option value="private">Private (Owner &amp; Allowlist only)</option>
                <option value="department">Department Members ({permDoc.department})</option>
                <option value="public">Public (All Authenticated Users)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">
                Explicitly Authorized User IDs (comma-separated)
              </label>
              <input
                type="text"
                value={permUsersText}
                onChange={(e) => setPermUsersText(e.target.value)}
                className="input"
                placeholder="e.g. 64b1f0..., 64b2a1..."
              />
              <p className="text-xs text-slate-500 mt-1">
                Admins do not automatically gain access to private documents.
              </p>
            </div>
            <div className="flex gap-2">
              <button onClick={handleSavePermissions} className="btn-primary flex-1 text-sm">
                Save Permissions
              </button>
              <button onClick={() => setPermDoc(null)} className="btn-secondary flex-1 text-sm">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingDelete && (
        <ConfirmDialog
          title="Delete Document"
          message={`Delete "${pendingDelete.title}"? It will be excluded from search immediately.`}
          confirmLabel="Delete"
          onConfirm={() => handleDelete(pendingDelete.id)}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  );
}
