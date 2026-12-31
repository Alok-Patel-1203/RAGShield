# RAGShield — Security Controls Inventory

This document maps RAGShield's implemented controls to the modules and files that enforce them.

## 1. Authentication & Session Security
- **Password Hashing:** Argon2id (`backend/src/controllers/authController.js`).
- **User JWTs:** HS256 algorithm pinning, `iss`/`aud`/`exp` validation, HttpOnly cookie delivery, `SameSite` flag, revocation on logout via `RevokedToken` collection (`backend/src/services/tokenService.js`, `backend/src/middleware/authMiddleware.js`).
- **CSRF Protection:** Double-submit cookie / `X-CSRF-Token` header verification on state-changing routes (`backend/src/middleware/csrfMiddleware.js`).

## 2. Authorization & Data Isolation
- **Role-Based Access Control (RBAC):** `roleMiddleware` restricts admin and analyst routes server-side (`backend/src/middleware/roleMiddleware.js`).
- **Document Classification & Least Privilege:** `public`, `department`, and `private` classifications enforced via MongoDB queries in `backend/src/services/permissionService.js`. Administrators do **not** automatically bypass `private` document ownership.
- **Short-Lived Authorization Scopes & Revalidation:** Express computes authorized `(document_id, document_version)` pairs before calling Python, and revalidates every returned citation against live MongoDB state after generation.
- **Historical Citation Filtering:** `GET /api/conversations/:id` re-filters historical citations so revoked/deleted documents are never exposed.

## 3. Input Validation & Upload Hardening
- **Express Validation:** Zod `.strict()` schemas reject unrecognized fields and prevent mass assignment (`backend/src/utils/schemas.js`, `backend/src/middleware/validateMiddleware.js`).
- **NoSQL Injection Prevention:** Rejects `$`-prefixed or dotted operator keys recursively (`backend/src/middleware/validateMiddleware.js`).
- **File Upload Validation:** Multer size limit, extension/MIME allowlist (PDF/TXT), magic-byte validation (`%PDF-`), server-controlled random filenames stored outside public directories (`backend/src/middleware/uploadMiddleware.js`).
- **Rate Limiting & Headers:** Helmet security headers and `express-rate-limit` windows (`backend/src/app.js`, `backend/src/middleware/rateLimitMiddleware.js`).

## 4. Internal Service Authentication
- **Dedicated Secret:** `AI_SERVICE_TOKEN_SECRET` (Express) / `INTERNAL_SERVICE_JWT_SECRET` (FastAPI), enforced distinct from user `JWT_SECRET`.
- **Single-Use Request-Bound Tokens:** HS256 JWT with `iss`, `aud`, `scope`, `jti` (replay cache), short TTL (≤120s), and SHA-256 `req_hash` over `METHOD + "\n" + PATH + "\n" + RAW_BODY` (`backend/src/services/aiService.js`, `ai-service/security/service_auth.py`).
- **Body Size Limit:** `RequestSizeLimitMiddleware` enforces 10 MB cap before routing (`ai-service/security/request_limit.py`).
- **Safe Error Handling:** Custom exception handlers suppress stack traces and secret values over HTTP (`ai-service/main.py`, `backend/src/middleware/errorMiddleware.js`).

## 5. AI & RAG Security Controls
- **Document Guard (`ai-service/security/document_guard.py`):** SHA-256 integrity verification, deterministic indirect prompt injection & obfuscation checks, optional structured LLM classifier, risk scoring (`approved` / `review_required` / `quarantined`), fail-closed behavior on scanner error.
- **PII Guard (`ai-service/security/pii_guard.py`):** Microsoft Presidio + custom regex recognizers for person names, emails, phones, payment cards, synthetic account IDs, Indian PAN, and Aadhaar-like numbers. Runs before external embedding/LLM calls and on diagnostic logs.
- **Mandatory Vector Filtering (`ai-service/services/vector_service.py`):** Qdrant `MatchAny(document_id)` filter; empty authorization scope returns `[]` immediately. Post-retrieval ID + version verification in `ai-service/services/rag_service.py`.
- **Input Guard (`ai-service/security/input_guard.py`):** Length caps, blank/null-byte checks, direct prompt injection and restricted-info rules, PII sanitization, optional LLM classifier.
- **Output Guard (`ai-service/security/output_guard.py`):** Secret/credential pattern blocking, unsafe HTML/script stripping, citation metadata verification, inline citation range checking, optional claim verification, PII redaction.
- **Prompt Separation & Timeouts:** Untrusted document context isolated from system instructions; non-streaming LLM calls with timeout, `llm_max_output_tokens`, and bounded retries.

## 6. Evaluation & Reporting Controls
- **Allowlisted Datasets:** `APPROVED_DATASETS` in `runner.py` and `APPROVED_EVALUATION_DATASETS` enum in Express block arbitrary URLs/scripts/path traversal.
- **Job Governance:** Max 2 concurrent jobs, duplicate active-job `409` rejection, persisted `EvaluationRun` and `EvaluationResult` records.
- **Report Authorization & Sanitization:** `GET /api/evaluations/:id/report` requires `admin` or `analyst` role, supports `json` and `markdown` exports, escapes Markdown pipe/newline characters, and contains only sanitized synthetic observations.
