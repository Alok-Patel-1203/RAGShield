import axios from "axios";

// ============================================================
// RAGShield API service layer
// ============================================================
// The React frontend talks ONLY to the Express backend.
// The Python FastAPI ai-service is internal and is NEVER called
// directly from the browser.
//
// Authentication uses HttpOnly cookies (set by Express) rather than
// localStorage tokens. State-changing requests also attach the
// X-CSRF-Token header from the readable CSRF cookie or memory.

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";
const CSRF_COOKIE_NAME = "ragshield_csrf_token";
const UNSAFE_METHODS = new Set(["post", "put", "patch", "delete"]);

let inMemoryCsrfToken = null;

export function setCsrfToken(token) {
  inMemoryCsrfToken = token || null;
}

function readCookie(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
  withCredentials: true, // Required so browsers send HttpOnly session cookies
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach CSRF token on state-changing requests.
api.interceptors.request.use((config) => {
  const method = (config.method || "get").toLowerCase();
  if (UNSAFE_METHODS.has(method)) {
    const token = inMemoryCsrfToken || readCookie(CSRF_COOKIE_NAME);
    if (token) {
      config.headers["X-CSRF-Token"] = token;
    }
  }
  return config;
});

// Convert any Axios error into a user-friendly message.
export function getErrorMessage(error) {
  if (error.response) {
    return (
      error.response.data?.error ||
      error.response.data?.message ||
      "Request failed. Please try again."
    );
  }
  if (error.request) return "Cannot reach the backend server. Please try again.";
  return error.message || "Unexpected error.";
}

export const authApi = {
  // POST /api/auth/register
  register: async (name, email, password) => {
    const response = await api.post("/auth/register", { name, email, password });
    return response.data;
  },

  // POST /api/auth/login
  login: async (email, password) => {
    const response = await api.post("/auth/login", { email, password });
    if (response.data?.csrfToken) {
      setCsrfToken(response.data.csrfToken);
    }
    return response.data;
  },

  // POST /api/auth/logout
  logout: async () => {
    const response = await api.post("/auth/logout");
    setCsrfToken(null);
    return response.data;
  },

  // GET /api/auth/me
  me: async () => {
    const response = await api.get("/auth/me");
    if (response.data?.csrfToken) {
      setCsrfToken(response.data.csrfToken);
    }
    return response.data;
  },
};

export const adminApi = {
  // GET /api/admin/users
  listUsers: async () => {
    const response = await api.get("/admin/users");
    return response.data;
  },

  // PATCH /api/admin/users/:id
  updateUser: async (id, payload) => {
    const response = await api.patch(`/admin/users/${id}`, payload);
    return response.data;
  },

  // GET /api/admin/documents/quarantine
  listQuarantinedDocuments: async () => {
    const response = await api.get("/admin/documents/quarantine");
    return response.data;
  },

  // POST /api/admin/documents/:id/approve
  approveDocument: async (id, reason) => {
    const response = await api.post(`/admin/documents/${id}/approve`, { reason });
    return response.data;
  },

  // POST /api/admin/documents/:id/reject
  rejectDocument: async (id, reason) => {
    const response = await api.post(`/admin/documents/${id}/reject`, { reason });
    return response.data;
  },
};

export const documentsApi = {
  // POST /api/documents/upload (multipart/form-data)
  upload: async (file, { title, classification }, onUploadProgress) => {
    const formData = new FormData();
    formData.append("file", file);
    if (title) formData.append("title", title);
    if (classification) formData.append("classification", classification.toLowerCase());

    const response = await api.post("/documents/upload", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress,
    });
    return response.data;
  },

  // GET /api/documents
  list: async () => {
    const response = await api.get("/documents");
    return response.data;
  },

  // GET /api/documents/:id
  getById: async (id) => {
    const response = await api.get(`/documents/${id}`);
    return response.data;
  },

  // DELETE /api/documents/:id
  remove: async (id) => {
    const response = await api.delete(`/documents/${id}`);
    return response.data;
  },

  // PATCH /api/documents/:id/permissions (owner-only)
  updatePermissions: async (id, { classification, allowedUsers }) => {
    const payload = {};
    if (classification !== undefined) payload.classification = classification;
    if (allowedUsers !== undefined) payload.allowedUsers = allowedUsers;
    const response = await api.patch(`/documents/${id}/permissions`, payload);
    return response.data;
  },

  // GET /api/documents/:id/security-report
  getSecurityReport: async (id) => {
    const response = await api.get(`/documents/${id}/security-report`);
    return response.data;
  },

  // Download URL (uses HttpOnly cookie credentials directly via browser)
  getDownloadUrl: (id) => `${API_BASE_URL}/documents/${id}/download`,
};

export const chatApi = {
  // POST /api/chat
  sendMessage: async ({ question, conversationId, topK = 5 }) => {
    const payload = { question, topK };
    if (conversationId) payload.conversationId = conversationId;
    const response = await api.post("/chat", payload);
    return response.data;
  },

  // GET /api/conversations
  listConversations: async () => {
    const response = await api.get("/conversations");
    return response.data;
  },

  // GET /api/conversations/:id
  getConversation: async (id) => {
    const response = await api.get(`/conversations/${id}`);
    return response.data;
  },

  // DELETE /api/conversations/:id
  deleteConversation: async (id) => {
    const response = await api.delete(`/conversations/${id}`);
    return response.data;
  },
};

export const securityApi = {
  // GET /api/security/events
  listEvents: async (params = {}) => {
    const response = await api.get("/security/events", { params });
    return response.data;
  },

  // GET /api/security/events/:id
  getEvent: async (id) => {
    const response = await api.get(`/security/events/${id}`);
    return response.data;
  },

  // GET /api/dashboard/stats
  getDashboardStats: async () => {
    const response = await api.get("/dashboard/stats");
    return response.data;
  },
};

export const evaluationsApi = {
  // POST /api/evaluations/run
  startRun: async ({ datasetName, categories }) => {
    const response = await api.post("/evaluations/run", { datasetName, categories });
    return response.data;
  },

  // GET /api/evaluations
  listRuns: async () => {
    const response = await api.get("/evaluations");
    return response.data;
  },

  // GET /api/evaluations/:id
  getRun: async (id) => {
    const response = await api.get(`/evaluations/${id}`);
    return response.data;
  },

  // GET /api/evaluations/:id/results
  getResults: async (id, params = {}) => {
    const response = await api.get(`/evaluations/${id}/results`, { params });
    return response.data;
  },

  // GET /api/evaluations/:id/report?format=json|markdown
  getReport: async (id, format = "json") => {
    const normalized = format === "markdown" ? "markdown" : "json";
    const response = await api.get(`/evaluations/${id}/report`, {
      params: { format: normalized },
      ...(normalized === "markdown" ? { responseType: "text" } : {}),
    });
    return response.data;
  },
};
