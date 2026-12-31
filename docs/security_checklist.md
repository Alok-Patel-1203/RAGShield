# RAGShield — Security & Production Readiness Checklist

## Application & MERN Security
- [x] Argon2id password hashing; `passwordHash` never returned in API responses.
- [x] HttpOnly JWT cookies with HS256 algorithm pinning, `iss`, `aud`, `exp`, and logout revocation.
- [x] CSRF double-submit token enforced on state-changing routes.
- [x] Zod `.strict()` validation and recursive NoSQL operator sanitization.
- [x] Multer upload validation (extension, MIME, size, PDF magic bytes) outside public directory.
- [x] Strict CORS origin allowlist, Helmet headers, and `express-rate-limit`.
- [x] Production `UsersPage.jsx` uses real `adminApi` calls (no `mockData` imports in production pages).
- [x] `npm audit --audit-level=high` reports `0 vulnerabilities` in both `backend/` and `frontend/`.

## AI & RAG Security
- [x] Dedicated `AI_SERVICE_TOKEN_SECRET` distinct from user `JWT_SECRET`.
- [x] Single-use `jti` replay protection + SHA-256 request body hash binding.
- [x] Document Guard SHA-256 verification + pre-embedding scan (fails closed to `quarantined`).
- [x] Presidio PII anonymization before external embedding, LLM, and optional classifier calls.
- [x] Mandatory Qdrant `MatchAny(document_id)` filter; empty scope returns `[]` immediately.
- [x] Post-retrieval ID + version check and live Express citation revalidation.
- [x] Input Guard (size/null-byte/injection/PII) and Output Guard (secrets/XSS/citations/abstention).
- [x] Evaluation runner restricted to allowlisted dataset `ragshield_core_v1` and `admin`/`analyst` roles.
- [x] Downloadable sanitized Markdown and JSON evaluation reports.

## Required Before Real Production Deployment
- [ ] Replace in-memory `jti` replay cache with Redis (for multi-replica FastAPI).
- [ ] Move local upload storage to encrypted object storage (S3/GCS with KMS).
- [ ] Rotate any API keys ever pasted or exposed in development logs/chats.
- [ ] Enable HTTPS/TLS end-to-end (`NODE_ENV=production`, `COOKIE_SECURE=true`, `https://` `AI_SERVICE_URL`).
- [ ] Ship `SecurityEvent` logs to an append-only external SIEM.
- [ ] Run `bandit` and `pip-audit` inside CI (configured in `.github/workflows/ci.yml`).
- [ ] Add OCR scanning for text embedded inside PDF images.
