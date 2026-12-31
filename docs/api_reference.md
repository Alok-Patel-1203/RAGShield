# RAGShield — API Reference

Base URL (Express public API): `http://localhost:5000/api`  
All state-changing endpoints (`POST`, `PUT`, `PATCH`, `DELETE`) require a valid `X-CSRF-Token` header matching the CSRF cookie (except `/auth/register` and `/auth/login`).

## Health
- `GET /api/health` — Returns `{ status: "ok", mongodb: "connected" }` (public).

## Authentication (`/api/auth`)
- `POST /api/auth/register` — `{ name, email, password }`. Rejects `role`/`department`/`isActive` (`.strict()`).
- `POST /api/auth/login` — `{ email, password }`. Sets HttpOnly JWT cookie and CSRF cookie; returns `{ user, csrfToken }`.
- `POST /api/auth/logout` — Revokes active JWT and clears cookies (requires auth + CSRF).
- `GET /api/auth/me` — Returns current authenticated user and CSRF token.

## Documents (`/api/documents`, auth required)
- `POST /api/documents/upload` — `multipart/form-data` (`file`, `title`, `classification`). PDF/TXT only; validates magic bytes & size; scans before embedding.
- `GET /api/documents` — Lists documents visible to the authenticated user.
- `GET /api/documents/:id` — Document metadata (permission-checked).
- `GET /api/documents/:id/download` — Downloads raw file (permission-checked; never served from public dir).
- `PATCH /api/documents/:id/permissions` — Owner-only update of `{ classification, allowedUsers }`.
- `GET /api/documents/:id/security-report` — Returns sanitized scan result (permission-checked).
- `DELETE /api/documents/:id` — Deletes document record (immediately excluded from search) and triggers Qdrant cleanup.

## Secure Chat & Conversations
- `POST /api/chat` — `{ question, conversationId?, topK? }`. Resolves live authorized doc scope, runs guardrails + RAG, revalidates citations against MongoDB.
- `GET /api/conversations` — Lists authenticated user's conversations.
- `GET /api/conversations/:id` — Returns messages with re-filtered historical citations (owner-only).
- `DELETE /api/conversations/:id` — Deletes conversation and messages (owner-only).

## Administration (`/api/admin`, `admin` only)
- `GET /api/admin/users` — List all users (never returns `passwordHash`).
- `PATCH /api/admin/users/:id` — Update `{ name?, role?, department?, isActive? }`. Cannot self-deactivate.
- `GET /api/admin/documents/quarantine` — List `quarantined` and `review_required` documents.
- `POST /api/admin/documents/:id/approve` — `{ reason }`. Records reviewer identity, timestamp, and reason. Does **not** bypass privacy rules.
- `POST /api/admin/documents/:id/reject` — `{ reason }`. Rejects document with audit record.

## Security Monitoring (`admin` or `analyst`)
- `GET /api/security/events` — Paginated/filterable sanitized security events.
- `GET /api/security/events/:id` — Single event detail.
- `GET /api/dashboard/stats` — Aggregated dashboard metrics.

## Adversarial Evaluations (`admin` or `analyst`)
- `POST /api/evaluations/run` — `{ datasetName: "ragshield_core_v1", categories: [...] }`. Returns `202` with run record. Max 2 concurrent jobs; `409` on duplicate active run.
- `GET /api/evaluations` — List recent evaluation runs (max 50).
- `GET /api/evaluations/:id` — Single evaluation run summary & metrics.
- `GET /api/evaluations/:id/results` — Per-case results (optional `?outcome=passed|failed|inconclusive`).
- `GET /api/evaluations/:id/report` — Report export:
  - Default / `?format=json` → JSON object.
  - `?format=json&download=true` → JSON file attachment.
  - `?format=markdown` (or `md`) → Sanitized Markdown file attachment (`text/markdown`).

## Internal FastAPI Service (`http://127.0.0.1:8000/internal`, NOT public)
Requires `Authorization: Bearer <short-lived-service-jwt>` signed with `INTERNAL_SERVICE_JWT_SECRET`, matching `iss`, `aud`, `scope`, unused `jti`, and SHA-256 `req_hash`:
- `GET /internal/health` (`health:read`)
- `POST /internal/documents/process` (`documents:process`)
- `POST /internal/rag/query` (`rag:query`)
- `POST /internal/documents/delete` (`documents:delete`)
- `POST /internal/evaluations/run` (`evaluations:run`)
