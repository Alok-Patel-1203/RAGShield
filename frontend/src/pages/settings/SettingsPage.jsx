import React, { useState } from "react";
import { useAuth } from "../../context/AuthContext.jsx";
import { StatusBadge } from "../../components/StatusBadge.jsx";

// Settings page:
// - User profile (name, email, role, department)
// - AI model configuration (read-only display)
// - Security configuration (read-only display)
export default function SettingsPage() {
  const { user } = useAuth();
  const [aiModel, setAiModel] = useState("Gemini 1.5 Flash");
  const [securityMode, setSecurityMode] = useState("Strict");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Settings</h1>
        <p className="text-slate-500 text-sm mt-1">
          Configure your profile, AI model, and security preferences.
        </p>
      </div>

      {/* User profile */}
      <div className="card">
        <h2 className="font-semibold text-navy-900 mb-4">User Profile</h2>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">Full Name</label>
            <input
              defaultValue={user?.name || ""}
              className="input"
              disabled
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">Email</label>
            <input
              type="email"
              defaultValue={user?.email || ""}
              className="input"
              disabled
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">Role</label>
            <StatusBadge status={user?.role || "viewer"} />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">Department</label>
            <input
              defaultValue={user?.department || ""}
              className="input"
              disabled
            />
          </div>
        </div>
        <p className="text-xs text-slate-500 mt-3">
          Profile data is managed by the Express backend. Edit via the admin panel.
        </p>
      </div>

      {/* AI model configuration */}
      <div className="card">
        <h2 className="font-semibold text-navy-900 mb-4">AI Model Configuration</h2>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Default Model
            </label>
            <select
              value={aiModel}
              onChange={(e) => setAiModel(e.target.value)}
              className="input w-full"
            >
              <option value="Gemini 1.5 Flash">Gemini 1.5 Flash</option>
              <option value="Gemini 1.5 Pro">Gemini 1.5 Pro</option>
              <option value="Groq Llama3">Groq Llama3-70b</option>
              <option value="Custom">Custom model</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Temperature
            </label>
            <input
              type="number"
              defaultValue={0.7}
              className="input w-full"
              min="0"
              max="1"
              step="0.1"
            />
          </div>
        </div>
        <p className="text-xs text-slate-500 mt-3">
          Model and temperature are configured in the Python ai-service. Values shown
          here are for reference only.
        </p>
      </div>

      {/* Security configuration */}
      <div className="card">
        <h2 className="font-semibold text-navy-900 mb-4">Security Configuration</h2>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Prompt Injection Mode
            </label>
            <select
              value={securityMode}
              onChange={(e) => setSecurityMode(e.target.value)}
              className="input w-full"
            >
              <option value="strict">Strict (block most)</option>
              <option value="balanced">Balanced (default)</option>
              <option value="permissive">Permissive (allow more)</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-600 mb-1">
              Rate Limiting
            </label>
            <select disabled className="input w-full">
              <option>60 requests / minute</option>
            </select>
          </div>
        </div>
        <p className="text-xs text-slate-500 mt-3">
          Security settings are enforced by the Express backend and the Python
          ai-service. UI values are display-only.
        </p>
      </div>
    </div>
  );
}