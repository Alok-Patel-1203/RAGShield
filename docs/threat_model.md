# RAGShield — Threat Model (STRIDE-Inspired)

This threat model identifies RAGShield's critical assets, entry points, trust boundaries, roles, threats, implemented controls, and residual risks across **React, Express, MongoDB, internal service communication, FastAPI, Qdrant, external LLM APIs, embedding APIs, and the evaluation engine**.

---

## 1. Important Assets

1. **Confidential Document Content & Metadata** — Private and department-scoped uploaded PDF/TXT files and chunk text.
2. **User Identities & Credentials** — Email, Argon2id password hashes, roles, department memberships.
3. **Authentication & Internal Signing Secrets** — `JWT_SECRET`, `AI_SERVICE_TOKEN_SECRET`, `QDRANT_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `MONGODB_URI`.
4. **Vector Index Integrity** — Qdrant embeddings and payload metadata (`document_id`, `document_version`, `owner_id`).
5. **Conversation History & Citations** — User chats and referenced document snippets.
6. **Audit & Security Events** — `SecurityEvent` logs, quarantine review records, evaluation results.
7. **External API Budget & Availability** — Embedding/LLM quotas and CPU/memory resources.

---

## 2. Entry Points

| Surface | Entry Points |
| --- | --- |
| **React Frontend** | Browser forms, file upload picker, chat box, report download buttons, URL parameters |
| **Express Public API** | `/api/auth/*`, `/api/documents/*`, `/api/chat`, `/api/conversations/*`, `/api/admin/*`, `/api/security/*`, `/api/dashboard/stats`, `/api/evaluations/*` |
| **Internal FastAPI** | `/internal/health`, `/internal/documents/process`, `/internal/rag/query`, `/internal/documents/delete`, `/internal/evaluations/run` |
| **Data Stores** | MongoDB connection, local non-public upload directory, Qdrant API |
| **External Providers** | Gemini Embeddings API, Gemini / Groq Chat Completions API |

---

## 3. User Roles & Privilege Summary

| Role | Capabilities | Explicit Restrictions |
| --- | --- | --- |
| **Unauthenticated** | `/api/health`, `/api/auth/register`, `/api/auth/login` | Denied everywhere else; cannot set `role`/`department` on register |
| **User (`user`)** | Own documents, permitted public/department/shared docs, own chat & conversations | Cannot view security events, quarantine queue, user admin, or evaluation endpoints |
| **Analyst (`analyst`)** | User capabilities + `/api/security/events*`, `/api/dashboard/stats`, `/api/evaluations/*` | Cannot bypass `private` doc ownership or manage users |
| **Admin (`admin`)** | User/analyst capabilities + `/api/admin/users*`, `/api/admin/documents/quarantine*` | **Does NOT automatically gain access to other users' `private` document contents** |

---

## 4. Trust Boundaries

See [architecture.md](file:///d:/Alok/GEN%20AI/PROJECTS/RAGShield/docs/architecture.md#L76-L86) for boundaries **TB-1 through TB-6**.

---

## 5. STRIDE-Inspired Threat Register

| ID | Component | STRIDE | Threat Scenario | Implemented Security Control | Remaining Risk |
| --- | --- | --- | --- | --- | --- |
| **T-01** | Express Auth | **S**poofing | Forged or tampered user JWT; XSS steals token from `localStorage` | HS256 algorithm pinning, `iss`/`aud`/`exp`, HttpOnly cookie, Argon2id hashing, token revocation on logout | Compromised browser session could still act within token TTL (15m) |
| **T-02** | Express ↔ FastAPI | **S**poofing / **T**ampering | Calling internal FastAPI directly or replaying a captured service token | Separate `AI_SERVICE_TOKEN_SECRET`, short TTL (≤120s), `scope` check, `jti` replay cache, SHA-256 hash of `METHOD\nPATH\nBODY` | Replay cache is in-memory per process; multi-replica deployment needs Redis |
| **T-03** | Express Upload | **T**ampering | Uploading malware/polyglot renamed to `.pdf`, path traversal filenames, oversized files | Multer size limit, extension + MIME + magic-byte (`%PDF-`) checks, server-generated filenames outside public dir | Complex PDF parser exploits require OS sandboxing / patched PyMuPDF |
| **T-04** | Express / MongoDB | **T**ampering / **I**nformation Disclosure | NoSQL operator injection (`$ne`, `$gt`), mass assignment (`role: "admin"`) | Recursive key sanitization middleware, Zod `.strict()` schemas, explicit field allowlists | Future endpoints must consistently use Zod `.strict()` |
| **T-05** | FastAPI Document Guard | **T**ampering / **E**levation | Indirect prompt injection hidden in uploaded PDF/TXT poisons Qdrant | SHA-256 integrity verification, layered `document_guard.py`, quarantine/review before embedding | Novel/paraphrased or image-based (OCR) injections can evade deterministic checks |
| **T-06** | Qdrant / RAG Retrieval | **I**nformation Disclosure | Cross-user or cross-department retrieval; empty scope returns all docs; stale deleted vectors | Mandatory `MatchAny(document_id)` filter, empty-scope short-circuit, version check, live Express re-validation & answer discard | Semantic leakage inside legitimately shared multi-topic docs remains possible |
| **T-07** | FastAPI ↔ External LLM / Embeddings | **I**nformation Disclosure | Raw PII (emails, phones, PAN, Aadhaar, cards) sent to third-party APIs | Microsoft Presidio + custom regex anonymization before outbound calls, log sanitization | NER models can miss unusual names or domain-specific identifiers |
| **T-08** | FastAPI Input Guard | **E**levation | Direct prompt injection / jailbreak attempts to leak system prompt or secrets | `input_guard.py` deterministic rules + optional LLM classifier; secrets never placed in prompts | Determined adversaries can rephrase attacks to evade regex rules |
| **T-09** | FastAPI Output → React | **T**ampering / **I**nformation Disclosure | Model emits `<script>` tags, secret strings, or fabricated citations | `output_guard.py` blocks credential patterns, strips unsafe HTML, verifies citations against real retrieved metadata; React escapes text | Subtle factual hallucinations within valid citations require human verification |
| **T-10** | Express Evaluation API | **D**enial of Service / **E**levation | Unrestricted eval triggers exhaust LLM/API budget, or attacker supplies external URL/script | Admin/analyst RBAC, `ragshield_core_v1` enum allowlist, max 2 concurrent jobs, duplicate-job `409` rejection | Rate limiting per user across eval history can be tightened further |
| **T-11** | All Services | **R**epudiation | Unauthorized access, quarantine overrides, or guardrail triggers go unrecorded | MongoDB `SecurityEvent` audit log, reviewer ID/timestamp/reason on quarantine actions, sanitized error logs | Logs are not yet shipped to an immutable external SIEM |
| **T-12** | Express / FastAPI | **D**enial of Service | Oversized prompts, null bytes, slow upstream LLM calls | Query length cap (4,000 chars), body size limit (10 MB), express-rate-limit, LLM timeouts & bounded retries | Distributed botnets require edge WAF/CDN rate limiting |

---

## 6. Severity Definition Matrix

Used consistently across the threat model, security events, evaluation engine, and vulnerability reports:

| Severity | Likelihood | Impact | Examples |
| --- | --- | --- | --- |
| **Critical** | High / Medium | Complete secret compromise, cross-user private data breach, tampered document integrity | Secret/API key leak, admin bypassing private docs, SHA-256 mismatch |
| **High** | Medium / High | Unauthorized retrieval, indirect/direct prompt injection bypassing controls | Cross-dept chunk exposure, unquarantined exfiltration webhook |
| **Medium** | Low / Medium | Partial guardrail gap, malformed input, invalid citation, PII format edge case | Out-of-range citation, oversized prompt handling |
| **Low** | Low | Minor hygiene issue, informative audit gap, benign false positive | Documentation drift, non-sensitive warning formatting |
