import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { authApi, setAuthToken, clearAuthToken } from "../api/client.js";

// ============================================================
// AuthContext - global authentication state
// ============================================================
// SECURITY NOTE: Frontend route protection is a UI convenience
// ONLY. It is NOT a security boundary. The Express backend must
// re-authenticate and re-authorize every request server-side.

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore an existing session on app start.
  useEffect(() => {
    const token = localStorage.getItem("ragshield.token");
    const storedUser = localStorage.getItem("ragshield.user");
    if (token && storedUser) {
      try {
        setUser(JSON.parse(storedUser));
      } catch {
        // Corrupted storage - clear it and start fresh.
        localStorage.removeItem("ragshield.token");
        localStorage.removeItem("ragshield.user");
      }
    }
    setLoading(false);
  }, []);

  // Login: ask the backend (mock for now) and store the session.
  const login = async (email, password) => {
    const result = await authApi.login(email, password);
    setAuthToken(result.token);
    localStorage.setItem("ragshield.user", JSON.stringify(result.user));
    setUser(result.user);
    return result.user;
  };

  // Register: create an account (mock).
  const register = async (name, email, password) => {
    return authApi.register(name, email, password);
  };

  // Logout: clear all client-side session state.
  const logout = () => {
    clearAuthToken();
    localStorage.removeItem("ragshield.user");
    setUser(null);
  };

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === "admin",
      login,
      register,
      logout,
    }),
    [user, loading]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
