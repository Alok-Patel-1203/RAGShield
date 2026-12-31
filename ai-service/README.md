# RAGShield AI Service (Phase 3)

Internal-only Python FastAPI service for document processing, permission-constrained RAG, guardrails, and synthetic adversarial evaluation.

> **IMPORTANT:** This service must NEVER be publicly accessible. It does NOT manage users, does NOT accept user authentication tokens, and does NOT connect to MongoDB.

## Folder Structure

```text
ai-service/
├── main.py                    # FastAPI app factory & localhost-only entrypoint
├── config.py                  # pydantic-settings startup validation
├── requirements.txt
├── .env.example
├── schemas/
│   └── internal.py            # Strict Pydantic request/response models (extra="forbid")
├── routes/
│   └── internal.py            # /internal/* endpoints (all authenticated)
├── services/
│   ├── document_service.py    # Placeholder document process/delete logic
│   └── rag_service.py         # Placeholder RAG query logic
├── security/
│   ├── service_auth.py        # Short-lived JWT verification, scope, req_hash, replay protection
│   └── request_limit.py       # Request body size limit middleware
├── evaluation/
│   └── runner.py              # Placeholder adversarial evaluation runner
└── tests/
    └── test_internal_auth.py  # Pytest security tests
```

## Internal Endpoints

| Method | Path | Required Scope | Replay Protected |
|--------|------|----------------|------------------|
| `GET` | `/internal/health` | `health:read` | No (idempotent) |
| `POST` | `/internal/documents/process` | `documents:process` | Yes |
| `POST` | `/internal/rag/query` | `rag:query` | Yes |
| `POST` | `/internal/documents/delete` | `documents:delete` | Yes |
| `POST` | `/internal/evaluations/run` | `evaluations:run` | Yes |

## Local Setup

```powershell
cd ai-service
Copy-Item .env.example .env
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Set `INTERNAL_SERVICE_JWT_SECRET` in `ai-service/.env` to the **exact same** value as `AI_SERVICE_TOKEN_SECRET` in `backend/.env` (and make sure it is **different** from `JWT_SECRET`).

## Run Locally (Localhost Only)

```powershell
.\.venv\Scripts\python.exe main.py
```

By default, it binds strictly to `127.0.0.1:8000` (not `0.0.0.0`).

## Run Security Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
