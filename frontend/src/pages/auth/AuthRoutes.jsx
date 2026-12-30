import { useState } from "react";
import LoginPage from "./LoginPage.jsx";
import RegisterPage from "./RegisterPage.jsx";

// Simple toggle between Login and Register forms using links.
export default function AuthRoutes() {
  const [mode, setMode] = useState("login");

  return (
    <div className="flex items-center justify-center min-h-screen bg-slate-100 p-4">
      <div className="w-full max-w-md">
        {mode === "login" ? (
          <div className="space-y-4">
            <LoginPage />
            <div className="text-center text-sm text-slate-600">
              Don't have an account?{" "}
              <button
                onClick={() => setMode("register")}
                className="text-teal-600 hover:underline font-medium"
              >
                Register
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <RegisterPage />
            <div className="text-center text-sm text-slate-600">
              Already have an account?{" "}
              <button
                onClick={() => setMode("login")}
                className="text-teal-600 hover:underline font-medium"
              >
                Sign in
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}