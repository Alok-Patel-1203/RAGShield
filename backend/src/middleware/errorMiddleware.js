import { logger } from "../utils/logger.js";

// Centralized error handler.
// NEVER leaks stack traces, database errors, password hashes, or tokens to clients.
export function errorMiddleware(err, req, res, _next) {
  // Handle malformed JSON bodies from express.json()
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({
      error: "Malformed JSON request body",
      code: "MALFORMED_JSON",
    });
  }

  // Handle Mongoose duplicate key errors (e.g., unique email)
  if (err?.code === 11000) {
    return res.status(409).json({
      error: "A resource with those details already exists",
      code: "DUPLICATE_RESOURCE",
    });
  }

  // Handle Mongoose CastError (invalid ObjectId)
  if (err?.name === "CastError") {
    return res.status(400).json({
      error: "Invalid identifier format",
      code: "INVALID_ID",
    });
  }

  const statusCode = err?.isOperational ? err.statusCode : 500;
  const code = err?.isOperational ? err.code : "INTERNAL_ERROR";
  const message = err?.isOperational
    ? err.message
    : "An unexpected error occurred";

  // Log internally with sanitized metadata only (no req.body passwords or cookies).
  logger.error("Request error", {
    method: req.method,
    path: req.path,
    statusCode,
    code,
    message: err?.message,
  });

  return res.status(statusCode).json({
    error: message,
    code,
  });
}

// 404 handler for unknown API routes.
export function notFoundMiddleware(req, res) {
  return res.status(404).json({
    error: `Route not found: ${req.method} ${req.path}`,
    code: "NOT_FOUND",
  });
}
