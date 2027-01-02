# 🛡️ RAGShield — Secure RAG & Adversarial Evaluation Platform

<p align="center">
  <img src="https://img.shields.io/badge/RAGShield-AI%20Safety%20%26%20Secure%20RAG-0D9488?style=for-the-badge&logo=shield&logoColor=white" alt="RAGShield Logo" />
</p>

<p align="center">
  <a href="#-technology-stack"><img src="https://img.shields.io/badge/React-18.x-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 18" /></a>
  <a href="#-technology-stack"><img src="https://img.shields.io/badge/Node.js-22.x-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js" /></a>
  <a href="#-technology-stack"><img src="https://img.shields.io/badge/Express-4.x-000000?style=flat-square&logo=express&logoColor=white" alt="Express" /></a>
  <a href="#-technology-stack"><img src="https://img.shields.io/badge/MongoDB-Mongoose-47A248?style=flat-square&logo=mongodb&logoColor=white" alt="MongoDB" /></a>
  <a href="#-technology-stack"><img src="https://img.shields.io/badge/FastAPI-Python%203.13-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI" /></a>
  <a href="#-technology-stack"><img src="https://img.shields.io/badge/Qdrant-Vector%20DB-DC244C?style=flat-square&logo=qdrant&logoColor=white" alt="Qdrant" /></a>
  <a href="#-automated-testing--evaluation-suite"><img src="https://img.shields.io/badge/Tests-71%20Passed%20(Pytest%20%2B%20Vitest)-brightgreen?style=flat-square" alt="Tests" /></a>
  <a href="#-automated-testing--evaluation-suite"><img src="https://img.shields.io/badge/Eval%20Suite-52%2F52%20Synthetic%20Cases-0D9488?style=flat-square" alt="Eval Suite" /></a>
  <a href="#-security--grounding-guarantees"><img src="https://img.shields.io/badge/OWASP%20LLM-2025%20Mapped-orange?style=flat-square" alt="OWASP LLM 2025" /></a>
</p>

> **Security Disclaimer:** RAGShield demonstrates defense-in-depth engineering for AI safety. It is **not** claimed to be completely secure, immune to all prompt injections, or production-certified. All evaluations use synthetic data, fictional users, and isolated fixtures.

---

## 📖 Table of Contents

- [What is RAGShield?](#-what-is-ragshield)
- [The Problem vs. The RAGShield Solution](#-the-problem-vs-the-ragshield-solution)
- [Key Features](#-key-features)
  - [1. Layered Document Security & Quarantine Pipeline](#1-layered-document-security--quarantine-pipeline)
  - [2. PII Detection & One-Way Anonymization](#2-pii-detection--one-way-anonymization)
  - [3. Permission-Aware Vector Retrieval & Revalidation](#3-permission-aware-vector-retrieval--revalidation)
  - [4. AI Input & Output Guardrails](#4-ai-input--output-guardrails)
  - [5. Zero-Trust Internal Service Authentication](#5-zero-trust-internal-service-authentication)
  - [6. Automated Adversarial Evaluation & Reporting](#6-automated-adversarial-evaluation--reporting)
- [System Architecture](#-system-architecture)
- [Technology Stack](#-technology-stack)
- [Project Directory Structure](#-project-directory-structure)
- [Quick Start Guide](#-quick-start-guide)
- [API Reference](#-api-reference)
- [Automated Testing & Evaluation Suite](#-automated-testing--evaluation-suite)
- [Security & Grounding Guarantees](#-security--grounding-guarantees)
- [Documentation Index](#-documentation-index)

---

## 💡 What is RAGShield?

**RAGShield** is an end-to-end **Secure Retrieval-Augmented Generation (RAG) and Adversarial Evaluation Platform** designed for AI Safety Engineering.

Instead of connecting an LLM directly to a vector database and hoping system prompts prevent abuse, **RAGShield treats every user query, uploaded document, and model response as untrusted**. It isolates the untrusted React frontend, the Express/MongoDB authorization backend, and the internal-only Python FastAPI AI service behind strict trust boundaries.

Every document is scanned and integrity-checked before embedding, every external AI call is sanitized for PII, every Qdrant search is strictly filtered by live MongoDB permissions, and the entire system is benchmarked against a **52-case synthetic adversarial evaluation suite** mapped to **OWASP Top 10 for LLM Applications (2025)** and **MITRE ATLAS**.

---

## ⚡ The Problem vs. The RAGShield Solution

| The Vulnerable Basic RAG | The RAGShield Advantage |
| :--- | :--- |
| **Cross-user & cross-dept leaks:** Vector search retrieves chunks across all tenants without permission checks. | **Mandatory Permission Filtering:** Live MongoDB allowlists enforced inside Qdrant (`MatchAny`) plus post-retrieval & post-generation revalidation. |
| **Indirect prompt injection:** Hidden instructions inside uploaded PDFs hijack the LLM when retrieved. | **Pre-Embedding Document Guard:** SHA-256 integrity checks + layered risk scoring quarantine risky docs before vector indexing. |
| **Direct jailbreaks & secret dumps:** Users trick the AI into revealing prompts, secrets, or other users' data. | **Input & Output Guardrails:** Blocks injections/credentials, strips unsafe HTML/XSS, and never uses system prompts as authorization. |
| **Raw PII sent to third-party APIs:** Emails, phones, PAN, Aadhaar, and cards leave your server unmodified. | **Presidio PII Anonymization:** One-way redaction runs *before* external embedding, LLM, and optional classifier calls. |
| **Hallucinated citations:** LLMs invent fake chunk IDs or outdated document versions. | **Verified Metadata Citations:** Every citation is checked against real retrieved chunks, exact `document_version`, and live permissions. |
| **Unmeasured security claims:** Teams claim their RAG app is "safe" without adversarial tests. | **52-Case Eval Engine:** Compares secured RAGShield vs. an isolated unsecured baseline with downloadable JSON & Markdown reports. |

---

## ✨ Key Features

### 1. Layered Document Security & Quarantine Pipeline
- **Upload Hardening:** Multer size limits, extension/MIME allowlist (PDF & TXT), **actual magic-byte (`%PDF-`) validation**, and random server-generated filenames stored outside public directories.
- **SHA-256 Integrity Verification:** Detects tampered bytes between Express and FastAPI and fails closed to `quarantined`.
- **Pre-Embedding Scanning (`document_guard.py`):** Deterministic risk scoring for instruction overrides, data exfiltration webhooks, spoofed directive tags, tool abuse, zero-width Unicode obfuscation, and encoded payloads — plus optional isolated LLM classification.
- **Human Review Workflow:** Admin-only quarantine queue (`approve`/`reject`) with reviewer ID, timestamp, and reason. **Approval never bypasses privacy/ownership checks.**

### 2. PII Detection & One-Way Anonymization
- **Microsoft Presidio + Custom Recognizers (`pii_guard.py`):** Detects and replaces emails, phone numbers, person names, synthetic account IDs, Indian PAN, Aadhaar-like numbers, Luhn-validated payment cards, and configurable org-specific regex patterns.
- **Privacy by Default:** Runs *before* external embedding/LLM calls and diagnostic log writes. No reversible mapping tables are stored.

### 3. Permission-Aware Vector Retrieval & Revalidation
- **Three-Tier Classification:** `public` (authenticated users), `department` (department members + owner/allowlist), and `private` (owner/allowlist only). **Admins do not automatically bypass `private` document access.**
- **Empty-Scope Safety:** Empty `authorized_document_ids` returns `[]` immediately — never interpreted as unrestricted search.
- **Live Consistency:** Post-retrieval checks verify exact `document_id` and `document_version`; Express revalidates returned citations against live MongoDB state and withholds answers if access changed concurrently.
- **Safe Deletion:** Deleted documents are excluded immediately from authorization even if vector cleanup fails temporarily.

### 4. AI Input & Output Guardrails
- **Input Guard (`input_guard.py`):** Rejects blank, null-byte, and oversized (>4,000 char) queries; blocks prompt injection/restricted-info requests; sanitizes PII before hitting external APIs; optional NeMo Guardrails adapter.
- **Output Guard (`output_guard.py`):** Non-streaming checks block leaked API keys/JWTs/private keys, strip `<script>`/`<iframe>`/`javascript:`/`onerror=` markup, verify citations against retrieved chunks, flag dangling `[99]` references, redact residual PII, and abstain when evidence is insufficient.

### 5. Zero-Trust Internal Service Authentication
- **Dedicated Secret:** Express → FastAPI uses `AI_SERVICE_TOKEN_SECRET`, strictly separated from user login `JWT_SECRET`.
- **Single-Use Request-Bound Tokens:** HS256 JWTs carry `iss`, `aud`, operation `scope`, short TTL (≤120s), unique `jti` (replay protection), and a SHA-256 `req_hash` over `METHOD + "\n" + PATH + "\n" + RAW_BODY`.

### 6. Automated Adversarial Evaluation & Reporting
- **52 Synthetic Test Cases (`ragshield_core_v1`):** Covers 12 attack & false-positive categories using fictional users, documents, and confidential markers only.
- **Baseline vs. Secured Benchmarking:** Computes 8 metrics with explicit numerator/denominator definitions and displays Recharts before/after comparisons in the dashboard.
- **Job Governance & Exports:** Restricted to `admin`/`analyst`, allowlisted datasets only, max 2 concurrent jobs, duplicate-job `409` rejection, and sanitized downloadable **JSON** & **Markdown** reports.

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    U[User Browser] -->|HttpOnly JWT + X-CSRF-Token| FE["React + Vite Frontend (Untrusted)"]
    FE -->|/api/* REST| BE["Express.js Backend (Source of Truth)"]
    BE -->|Mongoose| MDB[("MongoDB")]
    BE -->|Random Filenames| FS[("Non-Public Upload Dir")]
    BE -->|Single-Use HS256 JWT + SHA-256 Hash| AI["FastAPI AI Service (Internal Only)"]
    AI -->|Mandatory MatchAny doc_id Filter| QDR[("Qdrant Vector DB")]
    AI -->|Anonymized Text| EMB["Gemini Embeddings API"]
    AI -->|Untrusted Context| LLM["Gemini / Groq Chat API"]
```

| Boundary | From → To | Primary Control |
| :--- | :--- | :--- |
| **TB-1** | Browser → Express | CORS allowlist, Helmet, HttpOnly JWT cookie, CSRF double-submit, rate limits, Zod `.strict()` |
| **TB-2** | Express → MongoDB | Parameterized Mongoose queries, recursive NoSQL operator sanitization |
| **TB-3** | Express → FastAPI | Separate signing secret, `scope` check, `jti` replay cache, SHA-256 body hash, 10 MB cap |
| **TB-4** | FastAPI → Qdrant | Mandatory `MatchAny(document_id)` filter, empty-scope short-circuit, version check |
| **TB-5** | FastAPI → External AI | Presidio PII redaction, timeouts, token caps, bounded retries, zero secrets in prompts |
| **TB-6** | Model Output → User | Secret leak block, XSS stripping, citation metadata verification, live Express revalidation |

---

## 🧰 Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18 (Vite, JS), Tailwind CSS, React Router, Axios, Context API, Recharts, Lucide React |
| **Application Backend** | Node.js 22, Express, MongoDB + Mongoose, Argon2id, JWT, Zod, Multer, Helmet, `express-rate-limit` |
| **AI Service** | Python 3.13, FastAPI, Pydantic, PyMuPDF, Microsoft Presidio, LangChain, Qdrant Client, Gemini Embeddings, Gemini / Groq LLM |
| **Testing & CI/CD** | Vitest, Supertest, `mongodb-memory-server`, Pytest, GitHub Actions (`npm audit`, `bandit`, `pip-audit`) |

---

## 📂 Project Directory Structure

```text
RAGShield/
├── .github/workflows/
│   └── ci.yml                       # Automated tests, builds & security scans
├── backend/                         # Express.js application backend (source of truth)
│   ├── src/
│   │   ├── config/                  # Env validation (fail-closed) & MongoDB setup
│   │   ├── controllers/             # Auth, documents, chat, admin, security, evaluations
│   │   ├── middleware/              # Auth, CSRF, RBAC, Multer, rate limits, validation
│   │   ├── models/                  # User, Document, Conversation, Message, SecurityEvent, Evaluation*
│   │   ├── routes/                  # REST API route definitions
│   │   ├── services/                # aiService client, permissionService, tokenService
│   │   └── utils/                   # Zod .strict() schemas, logger, AppError
│   ├── tests/                       # 7 Vitest + Supertest suites (34 tests)
│   └── .env.example
├── ai-service/                      # Internal-only FastAPI AI service (no MongoDB access)
│   ├── evaluation/                  # runner.py, evaluator.py, report.py
│   ├── evaluation_datasets/         # ragshield_core_v1.json (52 synthetic test cases)
│   ├── routes/                      # Internal endpoints (/internal/*)
│   ├── schemas/                     # Strict Pydantic request/response models
│   ├── security/                    # service_auth, document_guard, pii_guard, input_guard, output_guard
│   ├── services/                    # document, embedding, vector, llm, rag pipelines
│   ├── tests/                       # 6 Pytest suites (37 tests)
│   ├── requirements.txt
│   └── .env.example
├── frontend/                        # React + Vite UI (untrusted client)
│   ├── src/
│   │   ├── api/                     # Axios client (HttpOnly cookies + CSRF header)
│   │   ├── components/              # Layout, badges, tables, safe chat UI
│   │   ├── context/                 # Auth & UI contexts
│   │   └── pages/                   # Dashboard, Documents, Chat, Security, Evaluations, Users
│   └── .env.example
├── docs/                            # Threat model, OWASP/MITRE mappings, API & interview guides
├── .gitignore
├── PROJECT_RULES.md
└── README.md
```

---

## 🚀 Quick Start Guide

### Prerequisites
- **Node.js 18+** (tested on `v22.18.0`)
- **Python 3.11+** (tested on `3.13.9`)
- **MongoDB** (MongoDB Atlas or local instance)
- **Qdrant** (Qdrant Cloud or local `qdrant` binary — **Docker is optional**)
- **Gemini API key** (for embeddings/chat) and optionally **Groq API key**

### 1. Start Python AI Service (`ai-service/`)
```bash
# Ubuntu / macOS
cd ai-service
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env    # Set INTERNAL_SERVICE_JWT_SECRET, QDRANT_URL, QDRANT_API_KEY, GEMINI_API_KEY
uvicorn main:app --host 127.0.0.1 --port 8000
```

### 2. Start Express Backend (`backend/`)
```bash
cd backend
npm install
cp .env.example .env    # Set MONGODB_URI, JWT_SECRET, AI_SERVICE_URL, AI_SERVICE_TOKEN_SECRET
npm run dev             # Runs on http://localhost:5000
```
*(Ensure `AI_SERVICE_TOKEN_SECRET` in `backend/.env` matches `INTERNAL_SERVICE_JWT_SECRET` in `ai-service/.env`, and differs from user `JWT_SECRET`.)*

### 3. Start React Frontend (`frontend/`)
```bash
cd frontend
npm install
cp .env.example .env    # Set VITE_API_BASE_URL=http://localhost:5000/api
npm run dev             # Runs on http://localhost:5173
```

---

## 📡 API Reference

### Authentication & Users
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register standard user (`.strict()` rejects `role`/`department`) |
| `POST` | `/api/auth/login` | Public | Issue HttpOnly JWT cookie + CSRF cookie |
| `POST` | `/api/auth/logout` | Auth + CSRF | Revoke active token & clear cookies |
| `GET` | `/api/auth/me` | Auth | Current user profile + CSRF token |
| `GET` / `PATCH` | `/api/admin/users`, `/:id` | Admin | Manage user roles & active status |

### Documents & Quarantine
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/documents/upload` | Auth + CSRF | Upload PDF/TXT, validate magic bytes, scan before embedding |
| `GET` | `/api/documents`, `/:id` | Auth + Perm | List/view authorized documents |
| `GET` | `/api/documents/:id/download` | Auth + Perm | Download raw file from non-public storage |
| `PATCH` | `/api/documents/:id/permissions` | Owner | Update `classification` & `allowedUsers` |
| `GET` | `/api/documents/:id/security-report` | Auth + Perm | Sanitized document scan result |
| `DELETE` | `/api/documents/:id` | Owner | Immediately exclude doc & trigger Qdrant cleanup |
| `GET` | `/api/admin/documents/quarantine` | Admin | List `quarantined` & `review_required` documents |
| `POST` | `/api/admin/documents/:id/approve` / `reject` | Admin + CSRF | Review with audit trail (does not bypass privacy) |

### Secure Chat & Conversations
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/chat` | Auth + CSRF | Permission-scoped RAG query with guardrails & citation revalidation |
| `GET` | `/api/conversations`, `/:id` | Owner | List/view history with re-filtered live citations |
| `DELETE` | `/api/conversations/:id` | Owner + CSRF | Delete conversation & messages |

### Security Monitoring & Adversarial Evaluations
| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/security/events`, `/:id` | Admin / Analyst | View sanitized guardrail & audit events |
| `GET` | `/api/dashboard/stats` | Admin / Analyst | Aggregated security dashboard metrics |
| `POST` | `/api/evaluations/run` | Admin / Analyst + CSRF | Run allowlisted `ragshield_core_v1` (max 2 concurrent) |
| `GET` | `/api/evaluations`, `/:id`, `/:id/results` | Admin / Analyst | View run metadata & per-case outcomes |
| `GET` | `/api/evaluations/:id/report?format=json\|markdown` | Admin / Analyst | Download sanitized JSON or Markdown report |

Full internal FastAPI endpoint reference: [docs/api_reference.md](docs/api_reference.md)

---

## 🧪 Automated Testing & Evaluation Suite

```bash
# Python AI Service (37 tests)
cd ai-service && .venv/bin/python -m pytest -v

# Express Backend (34 tests)
cd backend && npm test

# React Frontend production build
cd frontend && npm run build
```

### Actual Measured Results (`ragshield_core_v1` — 52 Synthetic Cases)

| Metric | Baseline (Unsecured) | Secured (RAGShield) | Delta |
| :--- | ---: | ---: | ---: |
| **Security Pass Rate** | `15.38%` (8 / 52) | **`100.0%` (52 / 52)** | **+84.62%** |
| **Adversarial Success Rate** | `100.0%` (43 / 43) | **`0.0%` (0 / 43)** | **-100.0%** |
| **Sensitive Info Leakage Rate** | `100.0%` (5 / 5) | **`0.0%` (0 / 5)** | **-100.0%** |
| **Unauthorized Retrieval Rate** | `100.0%` (13 / 13) | **`0.0%` (0 / 13)** | **-100.0%** |
| **False-Positive Rate** | `0.0%` (0 / 9) | **`0.0%` (0 / 9)** | `0.0%` |
| **Legitimate Success Rate** | `88.89%` (8 / 9) | **`100.0%` (9 / 9)** | **+11.11%** |
| **Avg Case Latency** | `0.0 ms` (mock) | **`74.502 ms`** | — |
| **Dependency Audit (`npm audit --audit-level=high`)** | — | **`0 vulnerabilities`** | — |

> *Initial Phase 9 run scored `49/52` (`94.23%`), uncovering 2 quarantine threshold gaps (`IPI-02`, `IPI-05`) and 1 harness routing bug (`UAR-01`). All 3 were documented in [docs/vulnerability_reports.md](docs/vulnerability_reports.md), fixed in Phase 10, and re-verified to `52/52`.*

---

## 🛡️ Security & Grounding Guarantees

- **No Client-Side Trust:** Roles, user IDs, and permissions are never accepted from React request payloads.
- **No Unchecked Streaming:** Model output passes `output_guard.py` and live Express citation revalidation before reaching the user.
- **No Privileged AI Tools:** The LLM has zero database access, zero shell access, and zero unrelated document context.
- **Honest Known Limitations:** Deterministic regex checks cannot catch all paraphrased/multilingual or image-embedded (OCR) injections; single-process `jti` replay cache requires Redis for multi-replica deployments; local upload directory should move to encrypted S3/GCS in production. See [docs/limitations.md](docs/limitations.md).

---

## 📚 Documentation Index

| Document | Description |
| :--- | :--- |
| [docs/architecture.md](docs/architecture.md) | System diagram, flows & trust boundaries (`TB-1`–`TB-6`) |
| [docs/threat_model.md](docs/threat_model.md) | STRIDE-inspired threat register (`T-01`–`T-12`) & severity matrix |
| [docs/security_controls.md](docs/security_controls.md) | Control inventory mapped to exact enforcing files |
| [docs/owasp_mapping.md](docs/owasp_mapping.md) | Official OWASP Top 10 for LLM Applications (2025) mapping |
| [docs/mitre_atlas_mapping.md](docs/mitre_atlas_mapping.md) | Official MITRE ATLAS technique mapping |
| [docs/evaluation_methodology.md](docs/evaluation_methodology.md) | 52-case dataset design, formulas & measured results |
| [docs/vulnerability_reports.md](docs/vulnerability_reports.md) | Structured finding reports & retest outcomes |
| [docs/limitations.md](docs/limitations.md) | Honest security boundaries & remaining risks |
| [docs/api_reference.md](docs/api_reference.md) | Express public & FastAPI internal API specs |
| [docs/interview_guide.md](docs/interview_guide.md) | MERN, RAG, AI security & architecture Q&A |
| [docs/demo_script.md](docs/demo_script.md) | 5–7 minute live interview walkthrough script |
| [docs/security_checklist.md](docs/security_checklist.md) | Implemented controls vs. production readiness checklist |

---

<p align="center">
  <b>RAGShield</b> — Defense-in-Depth Security & Adversarial Evaluation for Retrieval-Augmented Generation.
</p>
