# RAGShield — Project Rules

## 1. Project Identity
- **Name:** RAGShield — Secure RAG and Adversarial Evaluation Platform
- **Purpose:** Placement portfolio project for an MSc IT student applying for an AI Safety Engineer role.
- **Domains demonstrated:** RAG, prompt injection detection, data leakage prevention, authorization, guardrails, threat modelling, adversarial evaluation, automated security testing.

## 2. Mandatory Technology Stack

### Frontend
- React.js (Vite) — JavaScript only, NO TypeScript
- Tailwind CSS
- React Router
- Axios
- Context API
- Recharts + Lucide React

### Application Backend
- Node.js + Express.js
- MongoDB + Mongoose
- JWT authentication
- Argon2 password hashing
- Zod validation
- Multer (file uploads)
- Helmet + express-rate-limit

### AI Service
- Python + FastAPI
- LangChain (current, non-deprecated APIs)
- Qdrant vector database
- Gemini Embeddings
- Configurable Gemini OR Groq chat model
- Pydantic
- PyMuPDF
- Microsoft Presidio
- Custom Python security guardrails
- Optional NeMo Guardrails + garak

## 3. Folder Structure (Final)
```
RAGShield/
├── frontend/                # React + Vite app
├── backend/                 # Express + MongoDB app
├── ai-service/              # FastAPI + LangChain app
├── docs/                    # Architecture, threat model, setup guides
├── tests/                   # Cross-service integration/security tests
├── PROJECT_RULES.md
├── README.md
└── .env.example             # Root-level pointer; each service has its own .env.example
```

## 4. Architecture & Trust Boundaries

### Trust Model
- **Frontend** is UNTRUSTED. It communicates only with the Express backend.
- **Express backend** is the SOURCE OF TRUTH for user identities and document permissions.
- **Python AI service** is INTERNAL ONLY. It never manages users and never accesses MongoDB.
- **Qdrant** stores embeddings tagged with document IDs; retrieval is always permission-filtered.

### Data Flow
1. User authenticates with Express → receives JWT.
2. User uploads document → Express validates file, stores metadata + permissions in MongoDB, sends bytes to Python over authenticated internal channel.
3. Python extracts text, scans for threats/PII, chunks, embeds, and upserts into Qdrant with document ID metadata.
4. Query request → Express verifies JWT, resolves authorized document IDs from MongoDB, issues a short-lived signed service token (with explicit `iss`, `aud`, scope), calls Python.
5. Python enforces authorized document IDs as MANDATORY Qdrant filters, runs guardrails + RAG, returns answer + citations.
6. Express re-checks returned document references against MongoDB before responding to the user.
7. All security-relevant events are written to the audit log.

### Internal Service Communication
- Short-lived signed service tokens (JWT).
- Explicit issuer (`iss`) and audience (`aud`) validation.
- Restricted operation scopes (e.g. `doc:ingest`, `doc:query`, `eval:run`).
- Python endpoints are NOT publicly exposed (no public ingress in production).
- Fail closed on any token validation failure.

## 5. Security Rules (Non-Negotiable)

1. Validate ALL inputs on the backend (Zod on Express, Pydantic on FastAPI).
2. Never trust frontend-supplied roles, user IDs, or permissions.
3. Enforce authentication + authorization server-side.
4. Least privilege; deny by default.
5. Protect internal AI endpoints (service tokens + scopes).
6. Never expose API keys to the frontend.
7. Secrets only via environment variables; `.env.example` files contain placeholders only.
8. Validate uploaded file type, size, and content (magic bytes, not just extension).
9. Prevent path traversal and unsafe file execution.
10. Prevent NoSQL injection, XSS, CSRF, broken access control.
11. Argon2 password hashing; secure JWT verification (algorithm pinning, expiry).
12. Treat retrieved documents AND user input as untrusted data.
13. LLM is NEVER the final authority for access control.
14. Anonymize/protect sensitive data before sending to external AI APIs.
15. Safe error handling, sanitized logs, timeouts, rate limits.
16. Fail closed when critical security checks fail.
17. Do not claim prompt injection detection is perfect.
18. Security evaluations run ONLY against our own isolated app with synthetic data.

## 6. Beginner-Friendly Code Rules

- Simple JavaScript ES modules + async/await.
- Simple Express routes, controllers, models, middleware, service functions.
- Simple Python functions; classes only when necessary.
- Avoid complex inheritance, decorators beyond standard framework usage, unnecessary design patterns, DI containers.
- Avoid Redux, Kubernetes, Kafka, RabbitMQ, unnecessary infra.
- No mandatory Docker. Support MongoDB Atlas + Qdrant Cloud.
- Clear variable names, meaningful comments.
- Explain important logic and security decisions.
- Keep each function focused and readable.
- Use supported, compatible dependencies; avoid deprecated LangChain APIs.
- Do not remove necessary security checks to "simplify".

## 7. Testing Requirements

- Functional tests for auth, upload, RAG query, citations.
- Security tests: auth bypass, IDOR, NoSQL injection, prompt injection, PII leakage, rate limiting, service-token abuse.
- Adversarial evaluation suite (synthetic data only).
- Report actual test results; never fabricate.

## 8. Development Process (Phase-by-Phase)

For every phase:
1. Inspect existing files.
2. Explain the implementation plan.
3. Implement requested functionality.
4. Explain important code in beginner-friendly language.
5. Write functional + security tests.
6. Run available tests and report actual results.
7. Provide setup + manual testing instructions.
8. Update documentation.
9. List unresolved issues and security limitations.
10. Stop and wait for the next phase instruction.

## 9. Phase Plan (Proposed)

- **Phase 0 (now):** Project rules, folder structure, plan. ✅
- **Phase 1:** Repository scaffolding — three folders, package manifests, .env.example, README, lint/test config.
- **Phase 2:** Backend foundation — Express app, MongoDB connection, User model, Argon2 auth, JWT, Zod validation, Helmet/rate-limit, error handler.
- **Phase 3:** Document management — Document model with permissions, Multer upload with validation, metadata CRUD, audit log.
- **Phase 4:** AI service foundation — FastAPI app, Pydantic models, service-token auth, health endpoints.
- **Phase 5:** Ingestion pipeline — PDF/text extraction, security scan, PII detection/anonymization, chunking, embeddings, Qdrant upsert.
- **Phase 6:** Permission-constrained retrieval + RAG — authorized doc ID filters, guardrails, citation verification.
- **Phase 7:** Frontend — auth flows, upload UI, chat UI, citations, dashboards.
- **Phase 8:** Adversarial evaluation — attack datasets, garak/NeMo integration, metrics, reporting.
- **Phase 9:** Threat modelling + hardening — STRIDE doc, security tests, final polish.

## 10. Documentation Requirements

- `README.md` with setup, env vars, run instructions.
- `docs/architecture.md`, `docs/threat-model.md`, `docs/security-testing.md`.
- Each service has its own `README.md` and `.env.example`.

## 11. Forbidden / Out of Scope

- No Redux, Kubernetes, Kafka, RabbitMQ.
- No mandatory Docker.
- No direct MongoDB access from Python.
- No public exposure of the AI service.
- No client-side enforcement of authorization.
- No storing secrets in code or committing real `.env` files.
