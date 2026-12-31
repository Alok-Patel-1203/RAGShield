# Document Security & Knowledge Base Protection (Phase 5)

## Why Document Scanning Cannot Guarantee Complete Prompt Injection Protection

RAGShield uses a **defense-in-depth** approach:
1. **SHA-256 Integrity Check** — verifies file bytes match the hash computed by Express.
2. **Deterministic Heuristics** — detects instruction overrides, system-prompt extraction, exfiltration patterns, embedded system tags, tool-abuse cues, and hidden zero-width Unicode obfuscation.
3. **Optional Isolated LLM Classifier** — disabled by default (`DOC_GUARD_ENABLE_LLM_CLASSIFIER=false`); when enabled, it runs with **no tools** and **no access to other documents**.
4. **Human Quarantine Review** — uncertain (`review_required`) or high-risk (`quarantined`) documents are never embedded or indexed until an administrator reviews them.

Even with all four layers, **document scanning cannot guarantee 100% protection** against indirect prompt injection because:
- Natural language is infinitely expressive — attackers can paraphrase, translate, encode, or split instructions across multiple sentences or pages.
- LLMs fundamentally mix data and instructions in the same token stream, so no pattern list or classifier can detect every novel attack with zero false negatives and zero false positives.
- Subtle social-engineering instructions may look like ordinary business prose to both regex rules and classifiers.

That is why RAGShield treats **authorization**, **strict Qdrant allowlist filtering**, **untrusted-context delimiters**, **fail-closed defaults**, **least privilege**, and **human review** as mandatory layers alongside scanning.

## Configurable Thresholds (`ai-service/.env`)

- `DOC_GUARD_REVIEW_THRESHOLD=30` (scores 30–64 → `review_required`)
- `DOC_GUARD_QUARANTINE_THRESHOLD=65` (scores 65–100 → `quarantined`)
- `DOC_GUARD_ENABLE_LLM_CLASSIFIER=false` (set `true` to add optional LLM classification)
