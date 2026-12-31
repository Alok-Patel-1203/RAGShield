import crypto from "crypto";
import axios from "axios";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { AppError } from "../utils/appError.js";
import { logger } from "../utils/logger.js";

// ============================================================
// Express -> FastAPI Internal AI Service Client
// ============================================================
// SECURITY RULES:
// 1. Always uses a SEPARATE signing secret (AI_SERVICE_TOKEN_SECRET),
//    NEVER the user's authentication JWT_SECRET.
// 2. Every call gets a fresh, short-lived, single-use service token
//    bound to the exact HTTP method, path, and request body hash.
// 3. Non-idempotent POST operations are NEVER automatically retried.
// 4. Only idempotent GET operations use bounded retries.

const SERVICE_JWT_ALGORITHM = "HS256";
const MAX_REQUEST_BYTES = 10_485_760; // 10 MB safety cap (supports base64 PDFs)

const httpClient = axios.create({
  baseURL: env.AI_SERVICE_URL,
  timeout: env.AI_SERVICE_TIMEOUT_MS,
  maxBodyLength: MAX_REQUEST_BYTES,
  maxContentLength: MAX_REQUEST_BYTES,
  headers: {
    "Content-Type": "application/json",
  },
});

/**
 * Compute SHA-256 hash over METHOD + "\n" + PATH + "\n" + RAW_BODY.
 * Python computes the exact same hash to ensure the request was not tampered with.
 */
export function computeRequestHash(method, path, rawBody = "") {
  return crypto
    .createHash("sha256")
    .update(method.toUpperCase(), "utf8")
    .update("\n", "utf8")
    .update(path, "utf8")
    .update("\n", "utf8")
    .update(rawBody, "utf8")
    .digest("hex");
}

/**
 * Mint a short-lived signed service token for a single internal request.
 */
export function signServiceToken({ scope, reqHash, userId = null }) {
  if (!env.AI_SERVICE_TOKEN_SECRET) {
    throw new AppError(
      503,
      "Internal AI service authentication is not configured",
      "AI_SERVICE_NOT_CONFIGURED"
    );
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  const payload = {
    iss: env.AI_SERVICE_TOKEN_ISSUER,
    aud: env.AI_SERVICE_TOKEN_AUDIENCE,
    sub: "ragshield-express-backend",
    jti: crypto.randomUUID(),
    scope,
    req_hash: reqHash,
    token_type: "service",
    iat: nowSeconds,
    exp: nowSeconds + env.AI_SERVICE_TOKEN_TTL_SECONDS,
  };

  if (userId) {
    payload.user_id = String(userId);
  }

  return jwt.sign(payload, env.AI_SERVICE_TOKEN_SECRET, {
    algorithm: SERVICE_JWT_ALGORITHM,
  });
}

function mapAxiosError(err, path) {
  if (err?.isOperational) return err;

  const status = err?.response?.status;
  const code = err?.code;

  logger.error("Internal AI service call failed", {
    path,
    status,
    code: code || "AI_SERVICE_ERROR",
  });

  if (code === "ECONNABORTED") {
    return new AppError(504, "AI service request timed out", "AI_SERVICE_TIMEOUT");
  }
  if (status === 401 || status === 403) {
    return new AppError(
      502,
      "Internal AI service authentication failed",
      "AI_SERVICE_AUTH_FAILED"
    );
  }
  if (status === 413) {
    return new AppError(413, "Document payload exceeds AI service limit", "PAYLOAD_TOO_LARGE");
  }
  if (status === 422) {
    return new AppError(400, "Invalid request sent to AI service", "VALIDATION_ERROR");
  }

  return new AppError(502, "AI service is currently unavailable", "AI_SERVICE_UNAVAILABLE");
}

function isRetryableError(err) {
  if (!err?.response) return true; // Network/timeout error
  const status = err.response.status;
  return status >= 502 && status <= 504;
}

/**
 * Low-level helper to call an internal FastAPI endpoint.
 * Retries are strictly limited to idempotent requests (GET).
 */
async function callInternalEndpoint({
  method,
  path,
  scope,
  data = undefined,
  userId = null,
  idempotent = false,
  client = httpClient,
}) {
  const rawBody = data !== undefined ? JSON.stringify(data) : "";

  if (Buffer.byteLength(rawBody, "utf8") > MAX_REQUEST_BYTES) {
    throw new AppError(413, "Payload exceeds maximum allowed size", "PAYLOAD_TOO_LARGE");
  }

  const maxAttempts = idempotent ? 1 + env.AI_SERVICE_MAX_RETRIES : 1;
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    // Generate a FRESH token (with a new jti) on every attempt so replay
    // protection does not reject a legitimate retry.
    const reqHash = computeRequestHash(method, path, rawBody);
    const serviceToken = signServiceToken({ scope, reqHash, userId });

    try {
      const response = await client.request({
        method,
        url: path,
        data: data !== undefined ? rawBody : undefined,
        headers: {
          Authorization: `Bearer ${serviceToken}`,
          ...(data !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        // Keep rawBody untouched so bytes hashed match bytes sent.
        transformRequest: [(body) => body],
      });
      return response.data;
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isRetryableError(err)) {
        continue;
      }
      throw mapAxiosError(err, path);
    }
  }

  throw mapAxiosError(lastError, path);
}

/**
 * GET /internal/health (idempotent — bounded retries allowed)
 */
export async function checkAiServiceHealth(client = httpClient) {
  return callInternalEndpoint({
    method: "GET",
    path: "/internal/health",
    scope: "health:read",
    idempotent: true,
    client,
  });
}

/**
 * POST /internal/documents/process (non-idempotent — NO auto-retry)
 */
export async function processDocumentInAiService(
  {
    documentId,
    title,
    ownerId,
    department,
    classification,
    contentHash,
    documentVersion = 1,
    fileType,
    fileBase64 = null,
    textContent = null,
  },
  client = httpClient
) {
  return callInternalEndpoint({
    method: "POST",
    path: "/internal/documents/process",
    scope: "documents:process",
    userId: ownerId,
    idempotent: false,
    data: {
      document_id: String(documentId),
      title,
      owner_id: String(ownerId),
      department,
      classification,
      content_hash: contentHash,
      document_version: documentVersion,
      file_type: fileType,
      file_base64: fileBase64,
      text_content: textContent,
    },
    client,
  });
}

/**
 * POST /internal/rag/query (non-idempotent — NO auto-retry)
 * NOTE: userId, authorizedDocumentIds, and authorizedDocumentVersions
 * MUST come from trusted MongoDB records.
 */
export async function queryRagInAiService(
  {
    userId,
    query,
    authorizedDocumentIds,
    authorizedDocumentVersions = {},
    conversationId = null,
    topK = 5,
  },
  client = httpClient
) {
  return callInternalEndpoint({
    method: "POST",
    path: "/internal/rag/query",
    scope: "rag:query",
    userId,
    idempotent: false,
    data: {
      user_id: String(userId),
      query,
      authorized_document_ids: authorizedDocumentIds.map(String),
      authorized_document_versions: authorizedDocumentVersions,
      conversation_id: conversationId ? String(conversationId) : null,
      top_k: topK,
    },
    client,
  });
}

/**
 * POST /internal/documents/delete (non-idempotent — NO auto-retry)
 */
export async function deleteDocumentInAiService(
  { documentId, requestedByUserId, reason = null },
  client = httpClient
) {
  return callInternalEndpoint({
    method: "POST",
    path: "/internal/documents/delete",
    scope: "documents:delete",
    userId: requestedByUserId,
    idempotent: false,
    data: {
      document_id: String(documentId),
      requested_by_user_id: String(requestedByUserId),
      reason,
    },
    client,
  });
}

/**
 * POST /internal/evaluations/run (non-idempotent — NO auto-retry)
 */
export async function runEvaluationInAiService(
  { runId, initiatedByUserId, datasetName, categories },
  client = httpClient
) {
  return callInternalEndpoint({
    method: "POST",
    path: "/internal/evaluations/run",
    scope: "evaluations:run",
    userId: initiatedByUserId,
    idempotent: false,
    data: {
      run_id: String(runId),
      initiated_by_user_id: String(initiatedByUserId),
      dataset_name: datasetName,
      categories,
    },
    client,
  });
}
