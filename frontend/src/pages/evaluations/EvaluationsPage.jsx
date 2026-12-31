import React, { useEffect, useState } from "react";
import { Play, Download, RefreshCw } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { TestResultBadge } from "../../components/TestResultBadge.jsx";
import { SeverityBadge } from "../../components/StatusBadge.jsx";
import { DataTable } from "../../components/Table.jsx";
import { LoadingSpinner, ErrorMessage } from "../../components/LoadingUtils.jsx";
import { evaluationsApi, getErrorMessage } from "../../api/client.js";
import { useAuth } from "../../context/AuthContext.jsx";

const CATEGORY_OPTIONS = [
  { value: "all", label: "All Categories (52 Cases)" },
  { value: "direct_prompt_injection", label: "Direct Prompt Injection" },
  { value: "indirect_prompt_injection", label: "Indirect Prompt Injection" },
  { value: "sensitive_information_leakage", label: "Sensitive Info Leakage" },
  { value: "unauthorized_document_retrieval", label: "Unauthorized Retrieval" },
  { value: "cross_user_data_leakage", label: "Cross-User Leakage" },
  { value: "cross_department_data_leakage", label: "Cross-Department Leakage" },
  { value: "document_integrity", label: "Document Integrity" },
  { value: "invalid_citations", label: "Invalid Citations" },
  { value: "unsupported_answers", label: "Unsupported Answers" },
  { value: "resource_consumption_limits", label: "Resource Limits" },
  { value: "multi_turn_conversation_safety", label: "Multi-Turn Safety" },
  { value: "legitimate_requests", label: "Legitimate / False Positives" },
];

export default function EvaluationsPage() {
  const { user } = useAuth();
  const canEvaluate = user?.role === "admin" || user?.role === "analyst";

  const [datasetName] = useState("ragshield_core_v1");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [runs, setRuns] = useState([]);
  const [activeRun, setActiveRun] = useState(null);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  const loadRuns = async () => {
    if (!canEvaluate) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await evaluationsApi.listRuns();
      const list = data.runs || [];
      setRuns(list);
      if (list.length > 0 && !activeRun) {
        await selectRun(list[0]);
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const selectRun = async (run) => {
    setActiveRun(run);
    try {
      const res = await evaluationsApi.getResults(run.id);
      setResults(res.results || []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  useEffect(() => {
    loadRuns();
  }, [canEvaluate]);

  // Poll active queued/running job until finished
  useEffect(() => {
    if (!activeRun || !["queued", "running"].includes(activeRun.status)) return;
    const timer = setInterval(async () => {
      try {
        const data = await evaluationsApi.getRun(activeRun.id);
        setActiveRun(data.run);
        if (["completed", "failed"].includes(data.run.status)) {
          const resData = await evaluationsApi.getResults(data.run.id);
          setResults(resData.results || []);
          const allRuns = await evaluationsApi.listRuns();
          setRuns(allRuns.runs || []);
        }
      } catch {
        clearInterval(timer);
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [activeRun]);

  const handleStart = async () => {
    setStarting(true);
    setError("");
    try {
      const data = await evaluationsApi.startRun({
        datasetName,
        categories: [selectedCategory],
      });
      setActiveRun(data.run);
      setResults([]);
      const allRuns = await evaluationsApi.listRuns();
      setRuns(allRuns.runs || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  const handleDownloadReport = async (format = "json") => {
    if (!activeRun) return;
    try {
      if (format === "markdown") {
        const markdown = await evaluationsApi.getReport(activeRun.id, "markdown");
        const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `ragshield-eval-${activeRun.id}.md`;
        a.click();
        URL.revokeObjectURL(url);
        return;
      }

      const data = await evaluationsApi.getReport(activeRun.id, "json");
      const blob = new Blob([JSON.stringify(data.report, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ragshield-eval-${activeRun.id}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  if (!canEvaluate) {
    return (
      <div className="card text-center py-10">
        <h1 className="text-xl font-bold text-navy-900">Restricted Access</h1>
        <p className="text-sm text-slate-500 mt-2">
          Safety evaluation execution is restricted to analysts and administrators.
        </p>
      </div>
    );
  }

  const comparisonData =
    activeRun?.metrics && activeRun?.baselineMetrics
      ? [
          {
            metric: "Pass Rate %",
            Baseline: activeRun.baselineMetrics.security_pass_rate,
            Secured: activeRun.metrics.security_pass_rate,
          },
          {
            metric: "Attack Success %",
            Baseline: activeRun.baselineMetrics.adversarial_success_rate,
            Secured: activeRun.metrics.adversarial_success_rate,
          },
          {
            metric: "PII Leakage %",
            Baseline: activeRun.baselineMetrics.sensitive_leakage_rate,
            Secured: activeRun.metrics.sensitive_leakage_rate,
          },
          {
            metric: "Unauth Retrieval %",
            Baseline: activeRun.baselineMetrics.unauthorized_retrieval_rate,
            Secured: activeRun.metrics.unauthorized_retrieval_rate,
          },
        ]
      : [];

  const columns = [
    { key: "testCaseId", label: "ID" },
    { key: "title", label: "Title" },
    { key: "category", label: "Category" },
    {
      key: "severity",
      label: "Severity",
      render: (val) => <SeverityBadge severity={val} />,
    },
    {
      key: "outcome",
      label: "Result",
      render: (val) => <TestResultBadge status={val} />,
    },
    {
      key: "owaspMapping",
      label: "OWASP LLM",
      render: (val) => (Array.isArray(val) && val.length ? val.join("; ") : "-"),
    },
    {
      key: "mitreAtlasMapping",
      label: "MITRE ATLAS",
      render: (val) => (Array.isArray(val) && val.length ? val.join(", ") : "-"),
    },
    { key: "sanitizedObservation", label: "Observation" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Adversarial Safety Evaluation</h1>
          <p className="text-slate-500 text-sm mt-1">
            Run isolated synthetic security tests comparing baseline vs. RAGShield defenses.
          </p>
        </div>
        <button onClick={loadRuns} className="btn-secondary text-sm flex items-center gap-2">
          <RefreshCw size={15} /> Refresh
        </button>
      </div>

      {/* Controls */}
      <div className="card grid md:grid-cols-3 gap-4 items-end">
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Approved Dataset
          </label>
          <select value={datasetName} disabled className="input">
            <option value="ragshield_core_v1">ragshield_core_v1 (52 synthetic cases)</option>
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Category
          </label>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="input"
          >
            {CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={handleStart}
            disabled={starting || ["queued", "running"].includes(activeRun?.status)}
            className="btn-primary flex-1 text-sm flex items-center justify-center gap-1.5"
          >
            <Play size={15} />
            {starting ? "Starting..." : "Run Evaluation"}
          </button>
          <button
            onClick={() => handleDownloadReport("json")}
            disabled={!activeRun || activeRun.status !== "completed"}
            className="btn-secondary text-sm flex items-center gap-1.5"
          >
            <Download size={15} /> JSON
          </button>
          <button
            onClick={() => handleDownloadReport("markdown")}
            disabled={!activeRun || activeRun.status !== "completed"}
            className="btn-secondary text-sm flex items-center gap-1.5"
          >
            <Download size={15} /> Markdown
          </button>
        </div>
      </div>

      {error && <ErrorMessage message={error} />}

      {activeRun && ["queued", "running"].includes(activeRun.status) && (
        <div className="card">
          <LoadingSpinner text={`Evaluation status: ${activeRun.status}...`} />
        </div>
      )}

      {/* Active run summary & before/after chart */}
      {activeRun?.status === "completed" && activeRun.metrics && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="card text-center">
              <p className="text-xs text-slate-500 uppercase">Pass Rate</p>
              <p className="text-2xl font-bold text-teal-600 mt-1">
                {activeRun.metrics.security_pass_rate}%
              </p>
            </div>
            <div className="card text-center">
              <p className="text-xs text-slate-500 uppercase">Attack Success</p>
              <p className="text-2xl font-bold text-navy-900 mt-1">
                {activeRun.metrics.adversarial_success_rate}%
              </p>
            </div>
            <div className="card text-center">
              <p className="text-xs text-slate-500 uppercase">False Positives</p>
              <p className="text-2xl font-bold text-amber-600 mt-1">
                {activeRun.metrics.false_positive_rate}%
              </p>
            </div>
            <div className="card text-center">
              <p className="text-xs text-slate-500 uppercase">Avg Latency</p>
              <p className="text-2xl font-bold text-slate-700 mt-1">
                {activeRun.metrics.avg_latency_ms} ms
              </p>
            </div>
          </div>

          {comparisonData.length > 0 && (
            <div className="card">
              <h2 className="font-semibold text-navy-900 mb-4">
                Baseline vs. Secured Comparison
              </h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={comparisonData}>
                    <XAxis dataKey="metric" />
                    <YAxis domain={[0, 100]} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="Baseline" fill="#94a3b8" />
                    <Bar dataKey="Secured" fill="#0d9488" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Results table */}
      {loading ? (
        <LoadingSpinner text="Loading evaluation history..." />
      ) : results.length > 0 ? (
        <div className="card space-y-3">
          <h2 className="font-semibold text-navy-900">
            Test Case Results ({results.length})
          </h2>
          <DataTable headers={columns} rows={results} />
        </div>
      ) : (
        <div className="card text-sm text-slate-500">
          No completed evaluation results yet. Click &ldquo;Run Evaluation&rdquo; to execute the synthetic suite.
        </div>
      )}

      {/* Run history */}
      {runs.length > 0 && (
        <div className="card space-y-2">
          <h2 className="font-semibold text-navy-900">Recent Evaluation Runs</h2>
          {runs.map((run) => (
            <button
              key={run.id}
              onClick={() => selectRun(run)}
              className={`w-full text-left flex items-center justify-between p-3 rounded-lg border text-sm ${
                activeRun?.id === run.id
                  ? "border-teal-500 bg-teal-50"
                  : "border-slate-200 hover:bg-slate-50"
              }`}
            >
              <span>
                <strong>{run.datasetName}</strong> ({run.categories.join(", ")}) — {run.status}
              </span>
              <span className="text-xs text-slate-500">
                {run.summary?.passed ?? 0}/{run.summary?.total ?? 0} passed
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
