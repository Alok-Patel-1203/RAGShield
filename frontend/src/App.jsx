import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { useAuth } from "./context/AuthContext.jsx";
import AppLayout from "./components/layout/AppLayout.jsx";
import LoginPage from "./pages/auth/LoginPage.jsx";
import RegisterPage from "./pages/auth/RegisterPage.jsx";
import DashboardPage from "./pages/dashboard/DashboardPage.jsx";
import DocumentsPage from "./pages/documents/DocumentsPage.jsx";
import ChatPage from "./pages/chat/ChatPage.jsx";
import SecurityMonitoringPage from "./pages/security/SecurityMonitoringPage.jsx";
import EvaluationsPage from "./pages/evaluations/EvaluationsPage.jsx";
import UsersPage from "./pages/users/UsersPage.jsx";
import SettingsPage from "./pages/settings/SettingsPage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";

// Protected route wrapper: waits for session check, then redirects to /login if signed out.
// SECURITY NOTE: this is a UX guard only - the backend enforces all real authorization.
function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm">
        Checking session...
      </div>
    );
  }
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return children;
}

// Admin-only route: the frontend hides admin UI, but the backend MUST enforce this.
function AdminRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user?.role !== "admin") return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="documents" element={<DocumentsPage />} />
        <Route path="chat" element={<ChatPage />} />
        <Route path="security" element={<SecurityMonitoringPage />} />
        <Route path="evaluations" element={<EvaluationsPage />} />
        <Route path="users" element={<AdminRoute><UsersPage /></AdminRoute>} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
