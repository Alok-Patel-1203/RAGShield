import React, { useEffect, useState } from "react";
import { FileText, ShieldCheck, ShieldAlert, MessageSquare, Activity, CheckCircle2 } from "lucide-react";
import { SeverityBadge, ActionBadge } from "../../components/StatusBadge.jsx";
import { LoadingSkeleton, ErrorMessage } from "../../components/LoadingUtils.jsx";
import { securityApi, getErrorMessage } from "../../api/client.js";

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [recentEvents, setRecentEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      try {
        const data = await securityApi.getDashboardStats();
        if (!active) return;
        setStats(data.stats);
        setRecentEvents(data.recentSecurityEvents || []);
      } catch (err) {
        if (active) setError(getErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <LoadingSkeleton count={4} height="h-20" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">RAGShield Dashboard</h1>
        <p className="text-slate-500 text-sm mt-1">
          Live overview of authorized documents, conversations, and security posture.
        </p>
      </div>

      {error && <ErrorMessage message={error} />}

      {stats && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="card flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 uppercase">Total Documents</p>
              <p className="text-3xl font-bold text-navy-900 mt-1">{stats.totalDocuments}</p>
            </div>
            <FileText className="text-teal-600" size={28} />
          </div>

          <div className="card flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 uppercase">Approved Documents</p>
              <p className="text-3xl font-bold text-teal-600 mt-1">{stats.approvedDocuments}</p>
            </div>
            <ShieldCheck className="text-teal-600" size={28} />
          </div>

          <div className="card flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 uppercase">Quarantined / Review</p>
              <p className="text-3xl font-bold text-red-600 mt-1">{stats.quarantinedDocuments}</p>
            </div>
            <ShieldAlert className="text-red-500" size={28} />
          </div>

          <div className="card flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 uppercase">Conversations</p>
              <p className="text-3xl font-bold text-navy-900 mt-1">{stats.totalConversations}</p>
            </div>
            <MessageSquare className="text-slate-500" size={28} />
          </div>

          <div className="card flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 uppercase">Security Events</p>
              <p className="text-3xl font-bold text-amber-600 mt-1">
                {stats.canViewSecurity ? stats.securityEventsCount : "Restricted"}
              </p>
            </div>
            <Activity className="text-amber-500" size={28} />
          </div>

          <div className="card flex items-center justify-between">
            <div>
              <p className="text-xs text-slate-500 uppercase">Evaluation Pass Rate</p>
              <p className="text-3xl font-bold text-navy-900 mt-1">
                {stats.evaluationPassRate !== null ? `${stats.evaluationPassRate}%` : "N/A"}
              </p>
            </div>
            <CheckCircle2 className="text-teal-600" size={28} />
          </div>
        </div>
      )}

      {stats?.canViewSecurity && (
        <div className="card">
          <h2 className="font-semibold text-navy-900 mb-4">Recent Security Activity</h2>
          {recentEvents.length === 0 ? (
            <p className="text-sm text-slate-500">No security events recorded yet.</p>
          ) : (
            <div className="space-y-3">
              {recentEvents.map((evt) => (
                <div
                  key={evt.id}
                  className="flex flex-col md:flex-row md:items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-800">{evt.category}</p>
                    <p className="text-xs text-slate-600">{evt.description}</p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {new Date(evt.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <SeverityBadge severity={evt.severity} />
                    <ActionBadge action={evt.actionTaken} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
