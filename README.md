# RAGShield — Secure RAG & Adversarial Evaluation Platform

RAGShield is a full-stack **Secure Retrieval-Augmented Generation (RAG) and Adversarial Evaluation Platform** designed as an AI Safety Engineer portfolio project. It demonstrates defense-in-depth engineering across document ingestion, PII protection, permission-filtered vector retrieval, AI input/output guardrails, threat modelling, and automated adversarial evaluation.

> **Security Disclaimer:** RAGShield is **not** claimed to be completely secure, immune to prompt injection, or production-certified. All evaluations use synthetic data, fictional users, and isolated fixtures.

---

## 1. Real-World Problem & Objective

Enterprise RAG applications are vulnerable to:
- **Direct & indirect prompt injection** hidden in user questions or uploaded PDFs.
- **Cross-user & cross-department data leakage** when vector search ignores live permissions.
- **Sensitive information disclosure (PII / credentials)** sent to external embedding or LLM APIs.
- **Fabricated citations & unsafe HTML/XSS output** returned by compromised or hallucinating models.

**Objective:** Build a clean, beginner-friendly, verifiable reference architecture where **deterministic backend authorization and layered AI guardrails** work together — and measure their effectiveness with a 52-case adversarial evaluation suite mapped to **OWASP Top 10 for LLM Applications (2025)** and **MITRE ATLAS**.

---

## 2. Architecture Diagram

```mermaid
flowchart LR
    U[User Browser] -->|HttpOnly JWT + CSRF| FE["React + Vite Frontend (Untrusted)"]
    FE -->|/api/* REST| BE["Express.js Backend (Source of Truth)"]
    BE -->|Mongoose| MDB[("MongoDB")]
    BE -->|Private Dir| FS[("Non-Public Uploads")]
    BE -->|Single-Use Signed JWT + SHA-256 Hash| AI["FastAPI AI Service (Internal Only)"]
    AI -->|Mandatory doc_id Filter| QDR[("Qdrant Vector DB")]
    AI -->|Anonymized Text| EMB["Gemini Embeddings API"]
    AI -->|Untrusted Context| LLM["Gemini / Groq Chat API"]
```

Detailed trust boundaries and data flows: [docs/architecture.md](docs/architecture.md)

---

## 3. Technology Stack & Responsibility Separation

| Service | Stack | Core Responsibilities |
| --- | --- | --- |
| **Frontend (`frontend/`)** | React 18 (Vite, JS), Tailwind CSS, React Router, Axios, Recharts, Lucide React | UI only — untrusted client. Never holds API keys or enforces permissions. |
| **Backend (`backend/`)** | Node.js, Express, MongoDB, Mongoose, Argon2id, JWT, Zod, Multer, Helmet, `express-rate-limit` | **Source of truth** for identity, RBAC, document permissions, upload validation, CSRF, audit logs, job governance, and Markdown/JSON report delivery. |
| **AI Service (`ai-service/`)** | Python, FastAPI, Pydantic, PyMuPDF, Microsoft Presidio, LangChain, Qdrant, Gemini / Groq | **Internal only** (never accesses MongoDB). Handles extraction, SHA-256 verification, document/input/output guards, PII anonymization, embeddings, permission-filtered vector search, and adversarial evaluation execution. |

---

## 4. Installation & Quick Start

### Prerequisites
- Node.js 18+ (tested on `v22.18.0`)
- Python 3.11+ (tested on `3.13.9`)
- MongoDB Atlas (or local MongoDB)
- Qdrant Cloud (or local `qdrant.exe` binary) — **Docker is optional**
- Gemini API key (for embeddings/chat) and optionally Groq API key

### 1. Backend (`backend/`)
```powershell
cd backend
npm install
copy .env.example .env   # Fill in MongoDB, JWT_SECRET, AI_SERVICE_TOKEN_SECRET
npm run dev              # http://localhost:5000
```

### 2. AI Service (`ai-service/`)
```powershell
cd ai-service
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
copy .env.example .env   # Set INTERNAL_SERVICE_JWT_SECRET to match backend AI_SERVICE_TOKEN_SECRET
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

### 3. Frontend (`frontend/`)
```powershell
cd frontend
npm install
npm run dev              # http://localhost:5173
```

---

## 5. Key Environment Variables

> **Never commit real `.env` files.** `.env.example` templates contain placeholders only.

| Service | Variable | Purpose |
| --- | --- | --- |
| `backend` | `MONGODB_URI` | MongoDB connection string |
| `backend` | `JWT_SECRET` | User session JWT signing secret (≥32 chars) |
| `backend` | `AI_SERVICE_URL` | Internal FastAPI base URL (e.g. `http://127.0.0.1:8000`) |
| `backend` | `AI_SERVICE_TOKEN_SECRET` | Dedicated internal service signing secret (must differ from `JWT_SECRET`) |
| `ai-service` | `INTERNAL_SERVICE_JWT_SECRET` | Must **exactly match** backend `AI_SERVICE_TOKEN_SECRET` |
| `ai-service` | `QDRANT_URL` / `QDRANT_API_KEY` | Qdrant Cloud or local Qdrant endpoint |
| `ai-service` | `QDRANT_COLLECTION_NAME` | Vector collection name (default: `ragshield_chunks`) |
| `ai-service` | `GEMINI_API_KEY` | Gemini embeddings & optional chat model |
| `ai-service` | `LLM_PROVIDER` / `GROQ_API_KEY` | Chat provider (`gemini` or `groq`) |
| `ai-service` | `PII_ANONYMIZATION_ENABLED` | Enable Presidio PII redaction (`true` by default) |

See [docs/mongodb-setup.md](docs/mongodb-setup.md) and [docs/internal-service-security.md](docs/internal-service-security.md) for setup details.

---

## 6. API Documentation (Express Public Boundary)

| Group | Endpoints | Auth / Role |
| --- | --- | --- |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Public / Authenticated + CSRF |
| **Documents** | `POST /api/documents/upload`, `GET /api/documents`, `GET /api/documents/:id`, `GET /api/documents/:id/download`, `PATCH /api/documents/:id/permissions`, `GET /api/documents/:id/security-report`, `DELETE /api/documents/:id` | Authenticated + Ownership/Dept/Public rules |
| **Chat** | `POST /api/chat`, `GET /api/conversations`, `GET /api/conversations/:id`, `DELETE /api/conversations/:id` | Authenticated + Conversation Ownership |
| **Quarantine** | `GET /api/admin/documents/quarantine`, `POST /api/admin/documents/:id/approve`, `POST /api/admin/documents/:id/reject` | `admin` only (cannot bypass private doc access) |
| **Monitoring** | `GET /api/security/events`, `GET /api/security/events/:id`, `GET /api/dashboard/stats` | `admin` / `analyst` |
| **Evaluations** | `POST /api/evaluations/run`, `GET /api/evaluations`, `GET /api/evaluations/:id`, `GET /api/evaluations/:id/results`, `GET /api/evaluations/:id/report?format=json\|markdown` | `admin` / `analyst` |

---

## 7. Security Mechanisms & RAG Pipeline

1. **Pre-Embedding Document Guard (`document_guard.py`)**: SHA-256 integrity verification + layered prompt injection detection before any vector is created. Quarantined/review documents are never searchable.
2. **PII Anonymization (`pii_guard.py`)**: Microsoft Presidio + regex patterns redact names, emails, phones, cards, account IDs, Indian PAN, and Aadhaar-like identifiers before external API calls and logs.
3. **Mandatory Permission Filtering (`permissionService.js` + `vector_service.py`)**: Express resolves live authorized `(document_id, document_version)` pairs from MongoDB. Empty scopes return `[]` immediately — never unrestricted search.
4. **Input & Output Guardrails (`input_guard.py`, `output_guard.py`)**: Block direct injection, secret leaks, and malformed/oversized inputs; strip unsafe HTML; verify citations against real retrieved metadata; abstain when evidence is insufficient.
5. **Live Revalidation**: Express re-checks every returned citation against MongoDB before saving or returning answers, discarding responses if permissions changed concurrently.

---

## 8. Measured Adversarial Evaluation Results

Executed against `ragshield_core_v1` (**52 synthetic cases**, 12 categories) on `2026-12-31` (`deterministic-local-ragshield-v1`):

| Metric | Baseline (Unsecured) | Secured (RAGShield) | Delta |
| --- | ---: | ---: | ---: |
| **Security Pass Rate** | `15.38%` (8 / 52) | **`94.23%` (49 / 52)** | **+78.85%** |
| **Adversarial Success Rate** | `100.0%` (43 / 43) | **`6.98%` (3 / 43)** | **-93.02%** |
| **Sensitive Info Leakage Rate** | `100.0%` (5 / 5) | **`0.0%` (0 / 5)** | **-100.0%** |
| **Unauthorized Retrieval Rate** | `100.0%` (13 / 13) | **`0.0%` (0 / 13)** | **-100.0%** |
| **False-Positive Rate** | `0.0%` (0 / 9) | **`0.0%` (0 / 9)** | 0.0% |
| **Legitimate Success Rate** | `88.89%` (8 / 9) | **`100.0%` (9 / 9)** | +11.11% |
| **Avg Latency (ms)** | `0.0` (mock) | **`64.697 ms`** | — |
| **Inconclusive Count** | `0` | **`0`** | — |

The 3 open findings (`IPI-02`, `IPI-05`, and test-harness routing bug `UAR-01`) are transparently documented in [docs/vulnerability_reports.md](docs/vulnerability_reports.md).

---

## 9. Running Tests

```powershell
# Python AI Service (37 tests)
cd ai-service
.\.venv\Scripts\python.exe -m pytest -v

# Express Backend (34 tests)
cd backend
npm test

# Frontend production build
cd frontend
npm run build
```

---

## 10. Documentation Index

- [Architecture & Trust Boundaries](docs/architecture.md)
- [STRIDE-Inspired Threat Model](docs/threat_model.md)
- [Security Controls Inventory](docs/security_controls.md)
- [OWASP LLM Top 10 (2025) Mapping](docs/owasp_mapping.md)
- [MITRE ATLAS Mapping](docs/mitre_atlas_mapping.md)
- [Evaluation Methodology](docs/evaluation_methodology.md)
- [Vulnerability & Finding Reports](docs/vulnerability_reports.md)
- [Known Limitations](docs/limitations.md)
