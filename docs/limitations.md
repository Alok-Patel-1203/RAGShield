# RAGShield — Known Limitations & Honest Security Boundaries

RAGShield is an educational and placement-portfolio AI safety platform. It is **not** claimed to be completely secure, immune to prompt injection, or production-certified.

## 1. AI & Prompt Injection Limitations
- **No perfect prompt injection defense:** Both deterministic regex rules and optional LLM classifiers can be bypassed by novel paraphrasing, indirect semantic framing, or adversarial encodings.
- **No OCR / image injection scanning:** PyMuPDF extracts text layers only; text embedded inside images inside a PDF is not currently scanned.
- **Subtle hallucinations within valid citations:** Citation verification guarantees the referenced chunk ID and version were authorized and retrieved, not that every sentence synthesized by the LLM is 100% entailed unless the optional claim verifier is enabled.
- **PII detection edge cases:** Microsoft Presidio + regex patterns reduce leakage risk significantly, but unusual names, slang, or custom internal identifiers outside configured patterns may be missed.

## 2. Architecture & Deployment Limitations
- **In-memory replay cache:** Service-token `jti` replay protection in FastAPI is stored in process memory. Running multiple FastAPI replicas requires moving this cache to a shared store (e.g., Redis).
- **Local upload filesystem:** Uploaded raw files are stored in a non-public local directory on the Express host rather than encrypted object storage (e.g., S3/GCS with KMS).
- **Audit log immutability:** `SecurityEvent` records live in MongoDB; production deployments should forward logs to an append-only external SIEM.
- **Cloud vector store dependency:** Real end-to-end semantic search requires a reachable Qdrant instance (Cloud or local binary) and valid Gemini/Groq API keys.

## 3. Evaluation & Testing Limitations
- **Synthetic dataset scope:** `ragshield_core_v1` contains 52 deterministic synthetic test cases. Real-world red-teaming requires larger, continuously updated datasets and optional tools such as `garak`.
- **Single-case harness routing bug (`RS-VULN-003`):** `UAR-01` currently hits the input-guard branch in `runner.py` instead of `run_rag_query()` (live RAG service handles empty scopes safely).
- **Two quarantine severity mismatches (`RS-VULN-001`, `RS-VULN-002`):** `IPI-02` and `IPI-05` currently return `review_required` (blocked from auto-indexing) instead of `quarantined`.
