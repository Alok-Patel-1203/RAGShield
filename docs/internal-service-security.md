# Internal Service Security & Request Flow

This document explains how **React**, **Express**, and **Python FastAPI** communicate safely in RAGShield.

## Complete Request Flow (React → Express → Python)

```mermaid
sequenceDiagram
    participant R as React Browser (Untrusted)
    participant E as Express Backend (Source of Truth)
    participant M as MongoDB (Users & Permissions)
    participant P as FastAPI AI Service (Internal Only)

    R->>E: POST /api/chat (HttpOnly JWT cookie + X-CSRF-Token)
    E->>E: Verify CSRF token + JWT cookie + revocation
    E->>M: Load live user (isActive, role, department)
    E->>M: Query authorized document IDs for this user
    E->>E: Compute SHA-256 req_hash(METHOD, PATH, RAW_BODY)
    E->>E: Sign short-lived service JWT (separate secret, scope, jti, req_hash)
    E->>P: POST /internal/rag/query (Authorization: Bearer <service-jwt>)
    P->>P: Check request body size limit
    P->>P: Verify HS256, iss, aud, exp, TTL <= 120s, token_type="service"
    P->>P: Verify exact scope ("rag:query") + req_hash + replay jti
    P->>P: Validate JSON with strict Pydantic schema (extra="forbid")
    P-->>E: JSON response (validated placeholder in Phase 3)
    E->>M: (Phase 5+) Re-check returned citation document IDs
    E-->>R: Safe JSON response
```

## Security Controls

1. **Separate Signing Secrets**
   - User login cookies use `JWT_SECRET`.
   - Internal Express ↔ FastAPI calls use `AI_SERVICE_TOKEN_SECRET` / `INTERNAL_SERVICE_JWT_SECRET`.
   - `env.js` refuses to start if both secrets are equal.
   - FastAPI explicitly rejects tokens missing `token_type: "service"`.

2. **Short-Lived, Scoped, Request-Bound Tokens**
   - Lifetime: 60 seconds by default (FastAPI rejects anything over 120 seconds).
   - Algorithm pinned to `HS256`.
   - Issuer (`iss`), audience (`aud`), and exact operation `scope` are verified on every request.
   - `req_hash = sha256(METHOD + "\n" + PATH + "\n" + RAW_BODY)` binds each token to one exact request so modified bodies or redirected paths fail closed with `401`.

3. **Replay Protection**
   - Every token includes a unique `jti` (UUID).
   - FastAPI tracks seen `jti` values until they expire and rejects duplicate `jti` tokens on sensitive `POST` endpoints.
   - In multi-instance production deployments, replace the in-memory `ReplayProtectionStore` with Redis (`SET jti 1 NX EX <ttl>`).

4. **Timeouts & Retry Policy**
   - Express uses `AI_SERVICE_TIMEOUT_MS` (default 10s).
   - **Idempotent `GET`** calls (`/internal/health`) retry up to `AI_SERVICE_MAX_RETRIES` times on network/502–504 errors, minting a **fresh `jti` token** per attempt.
   - **Non-idempotent `POST`** calls are **never** automatically retried to avoid duplicate document ingestion, double deletions, or duplicate evaluation runs.

5. **Private Networking & TLS Requirements (Deployment)**
   - **Local development:** FastAPI binds strictly to `127.0.0.1:8000` (loopback only).
   - **Single-host deployment:** Keep FastAPI bound to `127.0.0.1` behind the same host; expose only Express/reverse proxy on port 443.
   - **Multi-host / cloud deployment:**
     - Place FastAPI in a **private subnet / private network** with **no public IP** and firewall rules allowing ingress **only** from the Express backend's security group/service identity.
     - Always use **HTTPS / TLS** (`https://ai-service.internal/...`). Express enforces this automatically when `NODE_ENV=production` and `AI_SERVICE_URL` is non-loopback.
     - Consider mTLS at the service mesh or reverse proxy layer for defense in depth.
     - Rotate `AI_SERVICE_TOKEN_SECRET` / `INTERNAL_SERVICE_JWT_SECRET` periodically using a secret manager.
