import React, { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { DataTable } from "../../components/Table.jsx";
import { SeverityBadge, ActionBadge } from "../../components/StatusBadge.jsx";
import { LoadingSpinner, ErrorMessage } from "../../components/LoadingUtils.jsx";
import { securityApi, getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../context/AuthContext.jsx";

export default function SecurityMonitoringPage() {
  const { user } = useAuth();
  const canView = user?.role === "admin" || user?.role === "analyst";

  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [category, setCategory] = useState("");
  const [severity, setSeverity] = useState("");
  const [search, setSearch] = useState("");
  const [selectedEvent, setSelectedEvent] = useState(null);

  const loadEvents = async () => {
    if (!canView) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const params = {};
      if (category) params.category = category;
      if (severity) params.severity = severity;
      if (search.trim()) params.search = search.trim();

      const data = await securityApi.listEvents(params);
      setEvents(data.events || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvents();
  }, [category, severity, canView]);

  if (!canView) {
    return (
      <div className="card text-center py-10">
        <h1 className="text-xl font-bold text-navy-900">Restricted Access</h1>
        <p className="text-sm text-slate-500 mt-2">
          Detailed security monitoring is restricted to analysts and administrators.
        </p>
      </div>
    );
  }

  const columns = [
    { key: "category", label: "Category" },
    {
      key: "severity",
      label: "Severity",
      render: (val) => <SeverityBadge severity={val} />,
    },
    {
      key: "actionTaken",
      label: "Action",
      render: (val) => <ActionBadge action={val} />,
    },
    {
      key: "createdAt",
      label: "Timestamp",
      render: (val) => new Date(val).toLocaleString(),
    },
    { key: "description", label: "Sanitized Details" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Security Monitoring</h1>
          <p className="text-slate-500 text-sm mt-1">
            Sanitized audit events from authentication, authorization, uploads, and AI guardrails.
          </p>
        </div>
        <button onClick={loadEvents} className="btn-secondary text-sm flex items-center gap-2">
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      <div className="card grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="block text-sm font-medium text-slate-600 mb-1">Category</label>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="input">
            <option value="">All categories</option>
            <option value="prompt_injection">Prompt Injection</option>
            <option value="pii_leakage">PII Leakage</option>
            <option value="authorization">Authorization</option>
            <option value="file_upload">File Upload</option>
            <option value="auth">Authentication</option>
            <option value="csrf">CSRF</option>
            <option value="input_validation">Input Validation</option>
            <option value="admin_action">Admin Action</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-600 mb-1">Severity</label>
          <select value={severity} onChange={(e) => setSeverity(e.target.value)} className="input">
            <option value="">All severities</option>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadEvents();
          }}
        >
          <label className="block text-sm font-medium text-slate-600 mb-1">Search</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input flex-1"
              placeholder="Search details..."
            />
            <button type="submit" className="btn-primary text-sm">Filter</button>
          </div>
        </form>
      </div>

      {error && <ErrorMessage message={error} />}

      {loading ? (
        <LoadingSpinner text="Loading security events..." />
      ) : events.length === 0 ? (
        <div className="card text-sm text-slate-500">No security events match your filters.</div>
      ) : (
        <DataTable
          headers={columns}
          rows={events}
          rowClickable={true}
          onRowClick={(row) => setSelectedEvent(row)}
        />
      )}

      {selectedEvent && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-md space-y-3">
            <h3 className="font-bold text-navy-900">Security Event Details</h3>
            <dl className="text-sm space-y-2">
              <div className="flex justify-between">
                <dt className="text-slate-500">Category</dt>
                <dd className="text-slate-800">{selectedEvent.category}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Severity</dt>
                <dd><SeverityBadge severity={selectedEvent.severity} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Action</dt>
                <dd><ActionBadge action={selectedEvent.actionTaken} /></dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Timestamp</dt>
                <dd className="text-slate-800">
                  {new Date(selectedEvent.createdAt).toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Sanitized Description</dt>
                <dd className="text-slate-700 text-xs mt-1">{selectedEvent.description}</dd>
              </div>
            </dl>
            <button onClick={() => setSelectedEvent(null)} className="btn-secondary w-full">
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
