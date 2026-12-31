// Small custom error class so controllers can throw clean HTTP errors
// without leaking internal details or stack traces to clients.
export class AppError extends Error {
  constructor(statusCode, message, code = "REQUEST_ERROR") {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
  }
}

// Recursively checks whether a request object contains MongoDB operator keys
// like "$ne", "$gt", "$where", or prototype-pollution keys like "__proto__".
export function hasUnsafeObjectKeys(value) {
  if (!value || typeof value !== "object") return false;

  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafeObjectKeys(item));
  }

  for (const key of Object.keys(value)) {
    if (
      key.startsWith("$") ||
      key.includes(".") ||
      key === "__proto__" ||
      key === "constructor" ||
      key === "prototype"
    ) {
      return true;
    }
    if (hasUnsafeObjectKeys(value[key])) {
      return true;
    }
  }

  return false;
}
