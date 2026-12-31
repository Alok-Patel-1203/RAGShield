# RAGShield — System Architecture

RAGShield is a **Secure Retrieval-Augmented Generation (RAG) and Adversarial Evaluation Platform** built with strict trust boundaries between the browser client, the Express application backend, the internal Python FastAPI AI service, data stores, and external AI providers.

> **Disclaimer:** RAGShield demonstrates defense-in-depth engineering for AI safety. It is **not** claimed to be completely secure or production-certified.

---

## 1. High-Level Architecture Diagram

```mermaid
flowchart LR
    U[User Browser] -->|HTTPS + HttpOnly JWT + CSRF| FE["React + Vite Frontend (Untrusted)"]
    FE -->|/api/* REST| BE["Express.js Backend (Source of Truth)"]

    BE -->|Mongoose| MDB[("MongoDB Atlas / Local")]
    BE -->|Internal Private Store| FS[("Non-Public Upload Dir")]
    BE -->|Signed Single-Use JWT + SHA-256 Body Hash| AI["FastAPI AI Service (Internal Only)"]

    AI -->|PyMuPDF / Guard / Presidio| AI
    AI -->|Mandatory doc_id Filter| QDR[("Qdrant Vector DB")]
    AI -->|Anonymized Text| EMB["Gemini Embeddings API"]
    AI -->|Sanitized Prompt + Untrusted Context| LLM["Gemini / Groq Chat API"]
```

---

## 2. Responsibility Separation

| Layer | Technology | Role | Can Access MongoDB? | Publicly Exposed? |
| --- | --- | --- | --- | --- |
| **Frontend** | React 18 (Vite, JS), Tailwind, Recharts, Axios | UI rendering, forms, charts, report downloads | No | Yes (browser) |
| **Backend** | Node.js, Express, Mongoose, Zod, Multer, Argon2id | Identity, RBAC, permissions, CSRF, rate limits, audit logs, report export | **Yes** | Yes (API) |
| **AI Service** | Python, FastAPI, Pydantic, PyMuPDF, Presidio, LangChain | Extraction, document guard, PII anonymization, embeddings, vector search, guardrails, evaluation runner | **No** | **No (internal only)** |
| **Database** | MongoDB | Users, documents, versions, permissions, conversations, messages, security events, evaluation runs/results | N/A | Internal / TLS |
| **Vector DB** | Qdrant | Chunk embeddings + payload metadata (`document_id`, `owner_id`, `document_version`, `chunk_id`, `page_number`) | N/A | Cloud TLS / Local |
| **External AI** | Gemini Embeddings, Gemini / Groq Chat | Vector generation and grounded response synthesis | N/A | External HTTPS |

---

## 3. Core Request Flows

### A. Document Upload & Ingestion Flow
1. Authenticated user uploads a PDF or TXT via `POST /api/documents/upload` (with CSRF token).
2. Express validates extension, size, and **actual file magic bytes**, generates a server-controlled filename outside public directories, and computes a SHA-256 integrity hash.
3. Express creates the `Document` record in MongoDB with `processingStatus: "pending"`, `scanStatus: "pending"`, version tracking, and owner-scoped duplicate detection.
4. Express calls `POST /internal/documents/process` on FastAPI using a short-lived, single-use HS256 service JWT signed with `AI_SERVICE_TOKEN_SECRET` (distinct from user `JWT_SECRET`).
5. FastAPI extracts text (PyMuPDF for PDF, UTF-8 for TXT), verifies SHA-256 integrity, runs `document_guard.py` (deterministic rules + optional LLM classifier).
6. If `quarantined` or `review_required`, **no embeddings or vectors are generated**.
7. If `approved`, text is chunked (`RecursiveCharacterTextSplitter`), anonymized via Microsoft Presidio (`pii_guard.py`), embedded via Gemini, and upserted into Qdrant with trusted metadata.
8. Express persists scan status and emits sanitized security events to MongoDB.

### B. Secure Chat & RAG Flow
1. User sends a question to `POST /api/chat`.
2. Express authenticates JWT, checks conversation ownership, and computes a short-lived authorization scope (`authorizedDocumentIds` and `authorizedDocumentVersions`) from **live MongoDB records** — excluding deleted, pending, quarantined, and unauthorized documents.
3. Express forwards the question and trusted authorization scope to `POST /internal/rag/query`.
4. FastAPI runs `input_guard.py` (size limits, null-byte check, prompt injection detection, restricted-info check, Presidio PII redaction). Critical failures block before any external API call.
5. Empty `authorized_document_ids` triggers immediate abstention — never an unrestricted search.
6. FastAPI embeds the sanitized query and queries Qdrant with a **mandatory** `MatchAny(document_id)` filter.
7. Retrieved chunks are re-verified for authorized ID and exact `document_version`, then PII-sanitized again before building the untrusted context prompt.
8. Non-streaming LLM generation runs with timeout, token budget, and bounded retries.
9. `output_guard.py` checks for secret leaks, strips unsafe HTML/script markup, verifies citations against retrieved metadata, and redacts residual PII.
10. Express re-validates every returned citation against **live MongoDB permissions**; if permissions changed concurrently, the response is withheld and logged.
11. Sanitized messages and security events are saved to MongoDB and returned to React.

### C. Adversarial Evaluation & Reporting Flow
1. An `admin` or `analyst` triggers `POST /api/evaluations/run` with an **allowlisted** dataset identifier (`ragshield_core_v1`).
2. Express enforces concurrency limits (max 2 active jobs) and duplicate-job prevention, persists `EvaluationRun` in MongoDB, and invokes `POST /internal/evaluations/run`.
3. FastAPI runs the isolated synthetic suite against both the secured pipeline and an in-memory unsecured baseline (never exposed as an HTTP endpoint).
4. Express persists `EvaluationResult` records and serves downloadable sanitized reports via `GET /api/evaluations/:id/report?format=json|markdown`.

---

## 4. Trust Boundaries

| Boundary | From → To | Primary Enforcement |
| --- | --- | --- |
| **TB-1** | Browser → Express | TLS (prod), CORS allowlist, Helmet headers, HttpOnly JWT cookie, CSRF double-submit token, rate limits, Zod `.strict()` |
| **TB-2** | Express → MongoDB | Parameterized Mongoose queries, NoSQL operator sanitization, least-privilege schemas |
| **TB-3** | Express → FastAPI | Separate `AI_SERVICE_TOKEN_SECRET`, `iss`/`aud`/scope verification, `jti` replay cache, SHA-256 request-hash binding, 10 MB body limit, localhost/private network binding |
| **TB-4** | FastAPI → Qdrant | Mandatory `document_id` `MatchAny` filter, empty-scope short-circuit, post-retrieval ID + version verification |
| **TB-5** | FastAPI → External AI APIs | Presidio PII anonymization prior to outbound calls, timeouts, token budgets, bounded retries, no credentials in prompts |
| **TB-6** | Retrieved Docs / Model Output → User | Untrusted context framing, `output_guard.py` (secret block, HTML strip, citation verification), live Express re-validation, React safe text rendering |
