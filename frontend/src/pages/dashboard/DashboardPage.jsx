import React, { useState, useEffect } from "react";
import { StatusBadge } from "../../components/StatusBadge.jsx";
import { DataTable } from "../../components/Table.jsx";
import { mockDocuments } from "../../mock/mockData.js";
import { LoadingSpinner } from "../../components/LoadingUtils.jsx";
import { SecurityWarning } from "../../components/SecurityWarning.jsx";

// Dashboard page: high-level metrics and recent activity.
// Shows document counts, conversation stats, and recent security events.
export default function DashboardPage() {
  const [isLoading, setIsLoading] = useState(true);
  const [securityEvents, setSecurityEvents] = useState([]);

  // Simulate data loading
  useEffect(() => {
    const mockEvents = [
      { id: "e1", category: "Prompt Injection", severity: "high", action: "blocked", timestamp: "2026-12-29T09:12:00Z", details: "Detected jailbreak pattern in user query." },
      { id: "e2", category: "PII Leakage", severity: "medium", action: "redacted", timestamp: "2026-12-29T10:05:00Z", details: "Email address detected and anonymized." },
      { id: "e3", category: "Unauthorized Access", severity: "high", action: "blocked", timestamp: "2026-12-28T14:30:00Z", details: "User attempted to access document outside permissions." },
    ];
    setTimeout(() => {
      setSecurityEvents(mockEvents);
      setIsLoading(false);
    }, 1500);
  }, []);

  const documentCounts = {
    total: mockDocuments.length,
    approved: mockDocuments.filter(d => d.status === "approved").length,
    quarantined: mockDocuments.filter(d => d.status === "quarantined").length,
    processing: mockDocuments.filter(d => d.status === "processing").length,
  };

  return (
    <div className="p-4 space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-navy-900">RAGShield Dashboard</h2>
        <p className="text-slate-500 text-sm mt-1">
          Overview of documents, conversations, and security posture.
        </p>
      </div>

      {/* Document counts */}
      <div className="card">
        <h3 className="text-sm font-medium text-slate-600 mb-4">Document Summary</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl shadow p-4 text-center">
            <div className="text-2xl font-bold text-navy-900">{documentCounts.total}</div>
            <div className="text-sm text-slate-500">Total</div>
          </div>
          <div className="bg-white rounded-xl shadow p-4 text-center">
            <div className="text-2xl font-bold text-teal-600">{documentCounts.approved}</div>
            <div className="text-sm text-slate-500">Approved</div>
          </div>
          <div className="bg-white rounded-xl shadow p-4 text-center">
            <div className="text-2xl font-bold text-red-600">{documentCounts.quarantined}</div>
            <div className="text-sm text-slate-500">Quarantined</div>
          </div>
          <div className="bg-white rounded-xl shadow p-4 text-center">
            <div className="text-2xl font-bold text-amber-600">{documentCounts.processing}</div>
            <div className="text-sm text-slate-500">Processing</div>
          </div>
        </div>
      </div>

      {/* Security events */}
      <div className="card">
        <h3 className="text-sm font-medium text-slate-600 mb-4">Recent Security Events</h3>
        {isLoading ? (
          <LoadingSkeleton count={3} height="h-12" />
        ) : securityEvents.length > 0 ? (
          <div className="space-y-2">
            {securityEvents.slice(0, 3).map((event) => (
              <div
                key={event.id}
                className="bg-slate-50 p-3 rounded-lg border-l-4 border-amber-200"
              >
                <p className="text-sm text-slate-700 font-medium">{event.category}</p>
                <p className="text-xs text-slate-600">{event.action}</p>
                <p className="text-xs text-slate-500 mt-1">{new Date(event.timestamp).toLocaleString()}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No recent events.</p>
        )}
      </div>

      {/* Security trends chart placeholder */}
      <div className="card">
        <h3 className="text-sm font-medium text-slate-600 mb-4">Security Trends</h3>
        <div className="bg-white rounded-xl shadow p-3">
          <div className="h-24 w-full bg-slate-100 rounded-lg flex items-end justify-around p-2">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, i) => (
              <div
                key={day}
                className="flex flex-col items-center gap-1"
                style={{ height: `${40 + i * 10}%` }}
              >
                <div className="w-full bg-teal-500 rounded-t transition-all" style={{ height: "100%" }} />
                <span className="text-xs text-slate-500">{day}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}