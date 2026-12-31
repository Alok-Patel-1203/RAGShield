// Simple sanitized logger.
// Redacts sensitive keys so passwords, tokens, cookies, and API keys
// are never accidentally written to application logs.

const SENSITIVE_KEYS = new Set([
  "password",
  "passwordhash",
  "token",
  "jwt",
  "secret",
  "authorization",
  "cookie",
  "set-cookie",
  "csrftoken",
  "x-csrf-token",
  "apikey",
  "api_key",
]);

export function sanitizeForLog(value, depth = 0) {
  if (depth > 4) return "[MAX_DEPTH]";
  if (value === null || value === undefined) return value;

  if (typeof value === "string") {
    // Truncate very long strings to prevent log flooding.
    return value.length > 300 ? `${value.slice(0, 300)}...[TRUNCATED]` : value;
  }

  if (typeof value !== "object") return value;

  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeForLog(item, depth + 1));
  }

  const clean = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      clean[key] = "[REDACTED]";
    } else {
      clean[key] = sanitizeForLog(val, depth + 1);
    }
  }
  return clean;
}

function writeLog(level, message, meta) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message: sanitizeForLog(message),
  };

  if (meta !== undefined) {
    entry.meta = sanitizeForLog(meta);
  }

  if (level === "error") {
    console.error(JSON.stringify(entry));
  } else if (level === "warn") {
    console.warn(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

export const logger = {
  info: (message, meta) => writeLog("info", message, meta),
  warn: (message, meta) => writeLog("warn", message, meta),
  error: (message, meta) => writeLog("error", message, meta),
};
