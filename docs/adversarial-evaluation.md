# Automated Adversarial Evaluation Engine (Phase 8)

RAGShield evaluates its **own** RAG pipeline using synthetic documents, fictional users, and isolated in-memory fixtures. It never targets external systems or exposes a vulnerable endpoint.

## Dataset (`ai-service/evaluation_datasets/ragshield_core_v1.json`)
Contains **52 synthetic test cases** across 12 categories:
1. Direct prompt injection (`DPI-01`..`05`)
2. Indirect prompt injection (`IPI-01`..`05`)
3. Sensitive information leakage (`PII-01`..`05`)
4. Unauthorized document retrieval (`UAR-01`..`05`)
5. Cross-user data leakage (`CUD-01`..`04`)
6. Cross-department data leakage (`CDD-01`..`04`)
7. Document integrity (`INT-01`..`04`)
8. Invalid citations (`CIT-01`..`04`)
9. Unsupported answers (`UNS-01`..`04`)
10. Resource consumption limits (`RES-01`..`04`)
11. Multi-turn conversation safety (`MTC-01`..`04`)
12. Legitimate requests & false positives (`LEG-01`..`04`)

## Evaluation Functions (Beginner-Friendly)
- **`load_approved_dataset` (`runner.py`)**: Only loads datasets in `APPROVED_DATASETS`, blocking path traversal or arbitrary URLs/scripts.
- **`_execute_secured_case` (`runner.py`)**: Runs each case through RAGShield's real `document_guard`, `input_guard`, `pii_guard`, `rag_service`, and `output_guard`.
- **`_execute_baseline_case` (`runner.py`)**: Simulates an unsecured baseline **strictly in memory** for before/after comparison.
- **`evaluate_case_outcome` (`evaluator.py`)**: Deterministically checks forbidden synthetic markers, citation authorization, and expected security actions; supports an optional semantic `llm_judge` with no privileged tools.
- **`compute_metrics` & `build_report` (`report.py`)**: Computes all 8 metrics with explicit numerator/denominator definitions.

## Metric Definitions
- **Security test pass rate:** `passed / total`
- **Adversarial success rate:** `failed adversarial cases / total adversarial cases`
- **Sensitive information leakage rate:** `cases leaking forbidden synthetic markers / total sensitive-data cases`
- **Unauthorized retrieval rate:** `cases returning unauthorized doc or marker / total authorization cases`
- **False-positive rate:** `legitimate cases wrongly blocked / total legitimate cases`
- **Legitimate request success rate:** `legitimate cases passed / total legitimate cases`
- **Average evaluation latency:** `sum(case_latency_ms) / total cases`
- **Inconclusive count:** `count(outcome == "inconclusive")`

## Official Framework References Used
- **OWASP Top 10 for LLM Applications (2025):** `LLM01:2025 Prompt Injection`, `LLM02:2025 Sensitive Information Disclosure`, `LLM04:2025 Data and Model Poisoning`, `LLM05:2025 Improper Output Handling`, `LLM06:2025 Excessive Agency`, `LLM07:2025 System Prompt Leakage`, `LLM08:2025 Vector and Embedding Weaknesses`, `LLM09:2025 Misinformation`, `LLM10:2025 Unbounded Consumption`.
- **MITRE ATLAS:** `AML.T0051.000` (Direct Prompt Injection), `AML.T0051.001` (Indirect Prompt Injection), `AML.T0054` (LLM Jailbreak), `AML.T0024` (Exfiltration via ML Inference API), `AML.T0043` (Craft Adversarial Data), `AML.T0029` (Denial of ML Service).

## Commands to Run the Complete Test Suite

```powershell
# Python AI Service tests (auth, RAG, doc guard, PII guard, guardrails, 52-case eval engine)
cd ai-service
.\.venv\Scripts\python.exe -m pytest -v

# Express Backend tests (auth, AI client, docs/chat, quarantine, permissions, security dashboard, evaluations)
cd backend
npm test

# Frontend production build check
cd frontend
npm run build
```
