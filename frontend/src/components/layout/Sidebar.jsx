import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, FileText, MessageSquare, ShieldAlert, FlaskConical,
  Users, Settings, LogOut, Shield, ChevronLeft, ChevronRight, Menu,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext.jsx";
import { useUI } from "../../context/UIContext.jsx";

const navItems = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/documents", label: "Documents", icon: FileText },
  { to: "/chat", label: "Secure Chat", icon: MessageSquare },
  { to: "/security", label: "Security Monitoring", icon: ShieldAlert },
  { to: "/evaluations", label: "Safety Evaluations", icon: FlaskConical },
  { to: "/users", label: "User Management", icon: Users, admin: true },
  { to: "/settings", label: "Settings", icon: Settings },
];

// Collapsible sidebar with role-aware items.
export default function Sidebar() {
  const { user, logout } = useAuth();
  const { sidebarOpen, closeSidebar } = useUI();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);

  const isAdmin = user?.role === "admin";

  return (
    <>
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 md:hidden"
          onClick={closeSidebar}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 bg-navy-900 text-white transition-all duration-200
          ${sidebarOpen ? "translate-x-0" : "-translate-x-full"} md:translate-x-0
          ${collapsed ? "md:w-16" : "md:w-64"} w-64`}
      >
        <div className="flex items-center justify-between px-4 h-16 border-b border-navy-700">
          <div className="flex items-center gap-2">
            <Shield className="text-teal-400" />
            {!collapsed && <span className="font-bold text-lg">RAGShield</span>}
          </div>
          <button
            className="hidden md:block text-slate-300 hover:text-white"
            onClick={() => setCollapsed((v) => !v)}
            aria-label="Toggle sidebar"
          >
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>

        <nav className="px-2 py-4 space-y-1">
          {navItems
            .filter((i) => !i.admin || isAdmin)
            .map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={closeSidebar}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                      isActive
                        ? "bg-teal-600 text-white"
                        : "text-slate-300 hover:bg-navy-700 hover:text-white"
                    }`
                  }
                >
                  <Icon size={18} />
                  {!collapsed && <span>{item.label}</span>}
                </NavLink>
              );
            })}
        </nav>

        <div className="absolute bottom-0 left-0 right-0 p-3 border-t border-navy-700">
          {!collapsed && (
            <div className="text-xs text-slate-400 mb-2 truncate">{user?.email}</div>
          )}
          <button
            onClick={() => {
              logout();
              navigate("/login");
            }}
            className="flex items-center gap-2 text-slate-300 hover:text-white text-sm w-full px-2 py-2 rounded-lg hover:bg-navy-700"
          >
            <LogOut size={18} />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>
    </>
  );
}


