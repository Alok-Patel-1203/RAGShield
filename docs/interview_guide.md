# RAGShield — AI Safety Engineer Interview Guide

Use this guide to explain RAGShield clearly in MERN, RAG, AI security, and system architecture interviews.

---

## 1. 30-Second Elevator Pitch
> "RAGShield is a secure full-stack RAG platform with an automated adversarial evaluation engine. It separates an untrusted React frontend, an Express/MongoDB authorization backend, and an internal FastAPI AI service connected via short-lived, single-use, body-hash-bound JWTs. Before any document becomes searchable, it passes SHA-256 verification, indirect prompt injection scanning, and Presidio PII anonymization. During chat, Qdrant retrieval is strictly filtered by live MongoDB permissions and revalidated after generation. Finally, a 52-case synthetic evaluation suite compares our secured pipeline against an unsecured baseline and exports sanitized JSON/Markdown reports mapped to OWASP LLM Top 10 (2025) and MITRE ATLAS."

---

## 2. MERN & System Architecture Questions

**Q1: Why did you split Express (Node.js) and FastAPI (Python)?**
- **Answer:** Express is strong for web auth, cookies, CSRF, Multer uploads, and MongoDB CRUD. Python is the standard ecosystem for PyMuPDF, Microsoft Presidio, LangChain, and adversarial evaluation. Keeping Python internal-only with no MongoDB credentials enforces least privilege and clean separation of concerns.

**Q2: How do you secure Express ↔ FastAPI communication?**
- **Answer:** Separate signing secret (`AI_SERVICE_TOKEN_SECRET` ≠ user `JWT_SECRET`), HS256 algorithm pinning, short TTL (≤120s), explicit `iss`/`aud`/`scope`, unique `jti` replay cache, and a SHA-256 `req_hash` over `METHOD\nPATH\nBODY` so intercepted tokens cannot be tampered with or replayed.

**Q3: Why use HttpOnly cookies instead of `localStorage` for user JWTs?**
- **Answer:** JavaScript cannot read HttpOnly cookies, which reduces JWT theft risk if an XSS vulnerability ever occurs. To protect cookie-based sessions from CSRF, all state-changing routes require a matching `X-CSRF-Token` double-submit header.

**Q4: How do you prevent NoSQL injection and mass assignment in Express?**
- **Answer:** Recursive middleware rejects `$`-prefixed and dotted keys. Zod `.strict()` schemas reject unexpected fields like `role`, `department`, or `passwordHash` on registration and updates.

---

## 3. RAG & Vector Security Questions

**Q5: How do you prevent cross-user or cross-department data leakage in Qdrant?**
- **Answer:** Three layers: (1) Express computes authorized `(document_id, document_version)` pairs from live MongoDB records (admins do **not** bypass `private` docs); (2) FastAPI passes a mandatory `MatchAny(document_id)` filter to Qdrant and returns `[]` immediately if the scope is empty; (3) Express revalidates every returned citation against live MongoDB state and withholds the answer if permissions changed concurrently.

**Q6: Why can't system prompts be your authorization mechanism?**
- **Answer:** LLMs are probabilistic and susceptible to prompt injection/jailbreaks. Authorization must be enforced deterministically *before* retrieval and *after* generation by trusted backend code.

**Q7: How do you handle document deletion when vector cleanup fails?**
- **Answer:** Express marks/removes the document record in MongoDB first so it is **immediately excluded** from all future authorized scopes, even if Qdrant deletion fails temporarily.

---

## 4. AI Security & Evaluation Questions

**Q8: Why can't document scanning guarantee 100% protection against prompt injection?**
- **Answer:** Novel phrasing, multilingual obfuscation, semantic reframing, or text embedded in images can evade both regex heuristics and LLM classifiers. That's why we pair scanning with architectural controls: no privileged tools, strict RBAC, untrusted context delimiters, output guardrails, and human quarantine review.

**Q9: How do you measure whether your security controls actually help?**
- **Answer:** Using our 52-case synthetic suite (`ragshield_core_v1`), we run every case against both an isolated in-memory unsecured baseline and RAGShield's real security modules, computing explicit numerator/denominator metrics (pass rate, adversarial success rate, leakage rate, unauthorized retrieval rate, false-positive rate, latency, inconclusive count).

**Q10: What real findings did your own evaluation catch?**
- **Answer:** Our initial run passed 49/52 (`94.23%`), catching two indirect-injection rules (`IPI-02`, `IPI-05`) that scored `review_required` instead of `quarantined` and one test-harness routing bug (`UAR-01`). We fixed all three and re-ran regression tests transparently rather than hiding them.

**Q11: What are the top things you would change before deploying to production?**
- **Answer:** Move the `jti` replay cache to Redis for multi-replica FastAPI, move raw uploads to encrypted object storage (S3/KMS), ship audit logs to an immutable SIEM, enable TLS everywhere, add PDF OCR scanning, and run continuous red-teaming with `garak`.
