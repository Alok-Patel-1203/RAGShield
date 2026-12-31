# AI Input & Output Guardrails (Phase 7)

## How Guardrails Complement Backend Authorization

RAGShield treats **AI guardrails** and **backend authorization** as two separate, complementary layers:

| Layer | Responsibility | Can It Be Bypassed by Clever Wording? |
|---|---|---|
| **Backend Authorization (MongoDB + Qdrant Filters)** | Enforces *which* documents and conversations a user may access | **No** — deterministic database rules |
| **Input & Output Guardrails (Python)** | Detects prompt injection, sanitizes PII, blocks secret leaks, strips unsafe HTML/JS, verifies citations | **Yes** — probabilistic/heuristic, never 100% perfect |

**Key principle:** Never rely on a system prompt or an LLM guardrail as the final authority for access control. Even if a novel prompt-injection attack slips past `input_guard.py`, the user still cannot retrieve unauthorized documents because Express computes the allowlist from MongoDB and Qdrant enforces it as a mandatory filter.

## Implemented Modules

- **`ai-service/security/input_guard.py`** — Deterministic validation (empty/oversized/null bytes, instruction override, restricted info requests), Presidio PII sanitization, optional NeMo Guardrails adapter, and optional isolated LLM classifier. Returns `GuardrailDecision(allowed, category, severity, sanitized_reason, action)`.
- **`ai-service/security/output_guard.py`** — Blocks leaked credentials/API keys/tokens, strips unsafe HTML/JS (`<script>`, `javascript:`, event handlers), verifies citations against real retrieved metadata and authorized IDs, anonymizes output PII, and supports optional claim/evidence verification.
- **`ai-service/services/llm_service.py`** — Separates trusted `SystemMessage` rules from `<untrusted_context>` and `<user_query>` blocks, enforces timeouts, `max_output_tokens`/`max_tokens`, and bounded retries, and runs non-streaming so output is always checked before delivery.
- **Express Monitoring APIs:** `GET /api/security/events`, `GET /api/security/events/:id` (restricted to `admin` and `analyst`), and `GET /api/dashboard/stats`.
