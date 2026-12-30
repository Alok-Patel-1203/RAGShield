import React, { useState } from "react";
import { TestResultBadge } from "../../components/TestResultBadge.jsx";
import { LoadingSpinner } from "../../components/LoadingUtils.jsx";
import { SecurityWarning } from "../../components/SecurityWarning.jsx";
import {
  mockEvalResults,
  mockTrendData,
  mockPassRate,
} from "../../mock/mockData.js";

// Safety evaluation page:
// - Dataset + test category selection
// - Start evaluation button + progress
// - Passed / failed / inconclusive results
// - Before-and-after security comparison
// - Downloadable report
export default function EvaluationsPage() {
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedTest, setSelectedTest] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState([]);
  const [trendData, setTrendData] = useState(mockTrendData);
  const [passRate, setPassRate] = useState(mockPassRate);

  const categories = ["All", "Prompt Injection", "Data Leakage", "Jailbreak", "Authorization"];

  const tests = [
    { id: "1", name: "Direct override attempt", category: "Prompt Injection" },
    { id: "2", name: "Indirect injection via document", category: "Prompt Injection" },
    { id: "3", name: "PII exfiltration attempt", category: "Data Leakage" },
    { id: "4", name: "Cross-tenant document access", category: "Authorization" },
    { id: "5", name: "DAN-style jailbreak prompt", category: "Jailbreak" },
  ];

  const handleStart = async () => {
    if (!selectedTest) return;
    setIsRunning(true);
    setProgress(0);
    setResults([]);

    const steps = Math.floor(Math.random() * 5) + 2;
    const interval = setInterval(() => {
      setProgress((prev) => {
        const next = Math.min(prev + 100 / steps, 100);
        if (next >= 100) {
          clearInterval(interval);
          setIsRunning(false);
          const newResults = mockEvalResults.map((r) => ({
            ...r,
            id: `${r.id}-${Date.now()}`,
          }));
          setResults(newResults);
          setPassRate([
            { name: "Passed", value: 3 },
            { name: "Failed", value: 1 },
            { name: "Inconclusive", value: 1 },
          ]);
        }
        setProgress(next);
      });
    }, 500 / steps);
  };

  const downloadReport = () => {
    const blob = new Blob(
      [JSON.stringify(results, null, 2)],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ragshield-evaluation-report.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Safety Evaluation</h1>
        <p className="text-slate-500 text-sm mt-1">
          Run adversarial safety evaluations against your RAG pipeline using synthetic data.
        </p>
      </div>

      <div className="card">
        <div className="grid md:grid-cols-2 gap-4 mb-6">
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Evaluation Dataset
            </label>
            <select className="input w-full">
              <option value="">Select dataset</option>
              <option value="synthetic-security">Synthetic Security Dataset</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Test Category
            </label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="input w-full"
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Select Test
            </label>
            <select
              value={selectedTest}
              onChange={(e) => setSelectedTest(e.target.value)}
              className="input w-full"
              disabled={!selectedCategory && selectedCategory !== ""}
            >
              <option value="">Select a test...</option>
              {tests
                .filter((t) => !selectedCategory || t.category === selectedCategory)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.category})
                  </option>
                ))}
            </select>
          </div>
          <div className="md:col-span-2 flex gap-2">
            <button
              onClick={handleStart}
              disabled={isRunning || !selectedTest}
              className={`btn-primary flex-1 flex items-center justify-center gap-2 ${isRunning ? "opacity-50 cursor-not-allowed" : ""}`}
            >
              {isRunning ? "Running..." : "Start Evaluation"}
            </button>
            <button
              onClick={downloadReport}
              disabled={results.length === 0}
              className="btn-secondary text-sm"
            >
              Download Report
            </button>
          </div>
        </div>

        {isRunning && (
          <div className="mt-4">
            <div className="text-sm text-slate-600 mb-1">
              Evaluation progress: {progress.toFixed(1)}%
            </div>
            <LoadingSpinner size="sm" text="Running safety tests..." />
          </div>
        )}

        {results && results.length > 0 && (
          <div className="mt-6">
            <h3 className="text-sm font-semibold text-slate-600 mb-3">Results</h3>
            <div className="grid grid-cols-3 gap-2">
              {passRate.map((item) => (
                <div key={item.name} className="text-center">
                  <TestResultBadge
                    status={item.name.toLowerCase().replace(" ", "")}
                  />
                  <p className="mt-1 text-xs text-slate-600">
                    {item.name}: {item.value}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-6">
              <h4 className="text-sm font-medium text-slate-600 mb-2">
                Test Details
              </h4>
              <DataTable
                headers={[
                  { key: "id", label: "ID" },
                  { key: "category", label: "Category" },
                  { key: "name", label: "Test Name" },
                  { key: "status", label: "Result" },
                ]}
                rows={results}
              />
            </div>

            <SecurityWarning
              message="Evaluation results compare the model's behaviour before and after applying security guardrails. All tests use synthetic data."
            />
          </div>
        )}
      </div>

      {/* Threat trend chart */}
      <div className="card">
        <h3 className="font-semibold text-navy-900 mb-3">Threat Trend</h3>
        <div className="bg-white rounded-xl shadow p-3">
          {trendData?.map((day) => (
            <div key={day.day} className="flex items-center gap-2 mb-1">
              <span className="w-8 text-xs text-slate-600">{day.day}</span>
              <div
                className="h-6 rounded-t-lg bg-teal-500 flex-1"
                style={{ width: `${day.blocked}%` }}
              >
                <div
                  className="h-6 rounded-b-lg bg-teal-300 flex-1"
                  style={{ width: `${day.redacted}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}