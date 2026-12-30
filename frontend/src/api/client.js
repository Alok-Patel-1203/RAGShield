import axios from "axios";

// ============================================================
// RAGShield API service layer
// ============================================================
// The React frontend talks ONLY to the Express backend.
// The Python FastAPI ai-service is internal and is NEVER called
// directly from the browser - all AI work is proxied through
// Express, which enforces authentication and document permissions.
//
// While the backend is under construction, the `mockApi` object
// below simulates responses with clearly labelled mock data.

// Base URL comes from a Vite env var so dev/prod can differ.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";

// Shared Axios instance for all real backend calls.
export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
});

// Attach the JWT (if present) to every request.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("ragshield.token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// On 401 the session is invalid: clear state and go to login.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("ragshield.token");
      localStorage.removeItem("ragshield.user");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

// Helpers used by AuthContext to store/clear the token.
export function setAuthToken(token) {
  if (token) localStorage.setItem("ragshield.token", token);
}

export function clearAuthToken() {
  localStorage.removeItem("ragshield.token");
}

// Convert any axios error into a user-friendly message.
export function getErrorMessage(error) {
  if (error.response) {
    return error.response.data?.message || "Request failed. Please try again.";
  }
  if (error.request) return "Network error. Please check your connection.";
  return error.message || "Unexpected error.";
}

// ============================================================
// MOCK API (demo mode while the Express backend is not built)
// ============================================================

// Small helper to fake network latency.
const fakeDelay = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms));

export const authApi = {
  // POST /api/auth/login
  login: async (email, password) => {
    await fakeDelay(600);
    if (!email || !password) throw new Error("Email and password are required.");
    return {
      token: "mock-jwt-token",
      user: {
        id: "u1",
        name: email.split("@")[0],
        email,
        role: "admin", // demo shows the admin view; roles come from the backend later
        department: "Security Engineering",
      },
    };
  },
  // POST /api/auth/register
  register: async (name, email, password) => {
    await fakeDelay(700);
    if (!name || !email || !password) throw new Error("All fields are required.");
    return { success: true };
  },
};
