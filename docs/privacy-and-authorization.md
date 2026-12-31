# Authentication, Authorization, and Privacy Protection (Phase 6)

RAGShield keeps three distinct security concerns strictly separated:

## 1. Authentication ("Who are you?")
- Handled **only** by the Express backend using Argon2id password hashes and short-lived `HS256` JWTs stored in `HttpOnly` cookies.
- Server-side logout revocation (`RevokedToken`) ensures logged-out tokens cannot be reused.
- Internal Express ↔ FastAPI calls use a separate service signing secret, request hash binding, and replay protection.

## 2. Authorization ("What are you allowed to access?")
- Implemented in `backend/src/services/permissionService.js` using MongoDB as the single source of truth.
- Three primary document classifications:
  - **`public`**: any authenticated application user.
  - **`department`**: owner, explicit `allowedUsers`, or members of the matching department.
  - **`private`**: owner or explicit `allowedUsers` **only** (administrators do **not** automatically bypass privacy boundaries).
- Applied consistently to: document details, downloads, security reports, chat queries, source citations, and historical conversations.
- Enforced **before** retrieval via mandatory Qdrant `document_id` allowlist filters, and **re-verified** against live MongoDB records after retrieval to prevent concurrent revocation or stale-version leaks.

## 3. Privacy Protection ("What sensitive data leaves our boundary?")
- Implemented in `ai-service/security/pii_guard.py` using **Microsoft Presidio** with validated recognizers (emails, phone numbers, Luhn-checked payment card numbers, Indian PAN, Aadhaar-like numbers, synthetic account IDs, person-name cues, and configurable `PII_CUSTOM_PATTERNS`).
- Runs **before** external embedding calls, LLM calls, and optional document classification calls.
- Also sanitizes retrieved chunks, model responses, and diagnostic logs using **non-reversible** placeholders (`<EMAIL_ADDRESS>`, `<IN_PAN>`, etc.).
- Fails closed: if anonymization throws an error, raw text is blocked from leaving the system.
