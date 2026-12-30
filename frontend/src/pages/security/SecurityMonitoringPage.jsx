import React, { useState } from "react";
import { DataTable } from "../../components/Table.jsx";
import { mockSecurityEvents } from "../../mock/mockData.js";
import { StatusBadge } from "../../components/StatusBadge.jsx";

export default function SecurityMonitoringPage() {
  const [filterCategory, setFilterCategory] = useState("");
  const [filterSeverity, setFilterSeverity] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const columns = [
    { key: "id", label: "ID", renderBadge: false },
    { key: "category", label: "Category", renderBadge: true },
    { key: "severity", label: "Severity", renderBadge: true },
    { key: "action", label: "Action", renderBadge: true },
    { key: "timestamp", label: "Timestamp" },
    { key: "details", label: "Details" },
  ];

  const filterEvents = () => {
    return mockSecurityEvents.filter((event) => {
      const categoryMatch = !filterCategory || event.category === filterCategory;
      const severityMatch = !filterSeverity || event.severity === filterSeverity;
      const searchMatch = !searchTerm || 
        event.category.toLowerCase().includes(searchTerm.toLowerCase()) || 
        event.details.toLowerCase().includes(searchTerm.toLowerCase());
      return categoryMatch && severityMatch && searchMatch;
    });
  };

  return (
    <div className="p-4">
      <div className="card mb-4">
        <h2 className="text-xl font-bold text-navy-900">Security Monitoring</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-3">
          <div>
            <label className="text-sm font-medium text-slate-600">Category</label>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="input w-full"
            >
              <option value="">All categories</option>
              <option value="Prompt Injection">Prompt Injection</option>
              <option value="PII Leakage">PII Leakage</option>
              <option value="Unauthorized Access">Unauthorized Access</option>
              <option value="Rate Limit">Rate Limit</option>
              <option value="File Upload">File Upload</option>
            </select>
          </div>
          <div>
            <label className="text-sm font-medium text-slate-600">Severity</label>
            <select
              value={filterSeverity}
              onChange={(e) => setFilterSeverity(e.target.value)}
              className="input w-full"
            >
              <option value="">All severities</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
          <div>
            <label className="text-sm font-medium text-slate-600">Search</label>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="input w-full"
              placeholder="Search events..."
            />
          </div>
        </div>
      </div>

      <DataTable
        headers={columns}
        rows={filterEvents()}
        rowClickable={true}
        onRowClick={(row) => {
          // Frontend: show sanitized event details in an alert.
          alert(`Event details:\nCategory: ${row.category}\nSeverity: ${row.severity}\nAction: ${row.action}\nTimestamp: ${row.timestamp}\nDetails: ${row.details}`);
        }}
        showStatus={true}
      />
    </div>
  );
}