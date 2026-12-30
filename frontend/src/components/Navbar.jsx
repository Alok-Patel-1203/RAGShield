import { Menu } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { useUI } from "../context/UIContext.jsx";

// Top bar. On mobile it shows a hamburger that opens the sidebar drawer.
// SECURITY NOTE: everything shown here is cosmetic - the backend re-checks
// the user's session on every API call.
export default function Navbar() {
  const { user, logout } = useAuth();
  const { openSidebar } = useUI();

  return (
    <header className="sticky top-0 z-30 flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-white">
      {/* Left side: mobile hamburger + page subtitle */}
      <div className="flex items-center gap-3">
        <button
          onClick={openSidebar}
          className="md:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
          aria-label="Open navigation menu"
        >
          <Menu size={20} />
        </button>
        <span className="hidden md:block text-sm font-medium text-slate-500">
          Secure RAG & Adversarial Evaluation Platform
        </span>
      </div>

      {/* Right side: signed-in user info + sign out */}
      <div className="flex items-center gap-3">
        {user && (
          <>
            <div className="text-right">
              <p className="text-sm font-semibold text-slate-800">{user.name}</p>
              <p className="text-xs text-slate-500 capitalize">{user.role}</p>
            </div>
            <button onClick={logout} className="btn-secondary text-sm">
              Sign out
            </button>
          </>
        )}
      </div>
    </header>
  );
}