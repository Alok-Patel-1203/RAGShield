import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { authApi, setCsrfToken } from "../api/client.js";

// ============================================================
// AuthContext - global authentication state
// ============================================================
// SECURITY NOTE: Frontend route protection is a UI convenience
// ONLY. It is NOT a security boundary. The Express backend
// verifies the HttpOnly session cookie and live MongoDB user
// record on every request.

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Restore active session from the backend HttpOnly cookie on app load.
  useEffect(() => {
    let active = true;

    async function loadSession() {
      try {
        const data = await authApi.me();
        if (active) {
          setUser(data.user);
        }
      } catch {
        if (active) {
          setUser(null);
          setCsrfToken(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadSession();
    return () => {
      active = false;
    };
  }, []);

  const login = async (email, password) => {
    const result = await authApi.login(email, password);
    setUser(result.user);
    return result.user;
  };

  const register = async (name, email, password) => {
    return authApi.register(name, email, password);
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } finally {
      setCsrfToken(null);
      setUser(null);
    }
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
