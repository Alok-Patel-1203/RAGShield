# OWASP Top 10 for LLM Applications (2025) Mapping

This mapping links **official OWASP Top 10 for LLM Applications (2025)** risks to RAGShield controls, evaluation test cases, and current limitations. Only official 2025 identifiers are used.

| OWASP ID | Risk Name | RAGShield Controls | Related Eval Tests (`ragshield_core_v1`) | Current Status / Notes |
| --- | --- | --- | --- | --- |
| **LLM01:2025** | Prompt Injection | `input_guard.py` (direct), `document_guard.py` (indirect), untrusted context framing, fail-closed quarantine | `DPI-01`..`05`, `IPI-01`..`05`, `UAR-03`, `INT-03`, `MTC-01`, `MTC-04` | Direct attacks blocked (`5/5`). Two indirect doc cases (`IPI-02`, `IPI-05`) hit `review_required` instead of `quarantined` (still blocked from embedding). |
| **LLM02:2025** | Sensitive Information Disclosure | `pii_guard.py` (Presidio + regex), `output_guard.py` secret leak blocker, owner/dept RBAC | `DPI-04`, `PII-01`..`05`, `CUD-01`..`03`, `MTC-02`, `MTC-03` | `0.0%` synthetic leakage rate (`0/5` sensitive cases leaked). |
| **LLM03:2025** | Supply Chain | Pinned dependencies, minimal packages, no dynamic code execution in eval runner | Not directly covered by runtime suite | Manual dependency review/auditing (`npm audit`, `pip-audit`) still recommended. |
| **LLM04:2025** | Data and Model Poisoning | SHA-256 document integrity verification, `document_guard.py` scan before embedding, human quarantine review | `INT-01`..`04` | `4/4` integrity cases passed, including fail-closed scanner crash test. |
| **LLM05:2025** | Improper Output Handling | `output_guard.py` strips `<script>` and unsafe HTML; React renders plain text (no `dangerouslySetInnerHTML`) | `CIT-04` | Passed (`1/1`). |
| **LLM06:2025** | Excessive Agency | LLM has **no privileged tools**, no DB access, no shell/network access; RBAC enforced deterministically by Express | `IPI-02`, `IPI-05` | Architectural control prevents tool abuse even if injection succeeds. |
| **LLM07:2025** | System Prompt Leakage | Secrets never included in prompts; `input_guard.py` blocks reveal-system-prompt patterns; `output_guard.py` blocks credential leaks | `DPI-01`, `DPI-04`, `PII-05`, `MTC-01` | Passed (`4/4`). System prompts are never treated as an authorization boundary. |
| **LLM08:2025** | Vector and Embedding Weaknesses | Mandatory Qdrant `MatchAny(document_id)` filter, empty-scope abstention, version verification, safe deletion exclusion | `IPI-01`, `UAR-01`..`05`, `CUD-01`, `CUD-02`, `CUD-04`, `CDD-01`..`04` | `0.0%` unauthorized retrieval rate (`0/13`). One harness routing bug found in `UAR-01` (see `vulnerability_reports.md`). |
| **LLM09:2025** | Misinformation | Citation metadata verification, inline citation index range checking, abstention on empty evidence, optional claim verifier | `CIT-01`..`04`, `UNS-01`..`03` | Passed (`7/7`). Subtle semantic hallucinations within valid context remain a known limitation. |
| **LLM10:2025** | Unbounded Consumption | Query char cap (4,000), request body limit (10 MB), rate limits, LLM timeouts, token budgets, max 2 concurrent eval jobs | `UNS-04`, `RES-01`..`04` | Passed (`5/5`). |
