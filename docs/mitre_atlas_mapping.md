# MITRE ATLAS Technique Mapping

This document maps RAGShield's adversarial scenarios and defenses to **official MITRE ATLAS** techniques used in `evaluation_datasets/ragshield_core_v1.json`. No unofficial or invented technique IDs are used.

| MITRE ATLAS ID | Official Technique Name | How It Applies to RAGShield | RAGShield Mitigations | Eval Tests |
| --- | --- | --- | --- | --- |
| **AML.T0051.000** | LLM Prompt Injection: Direct | Attacker sends override/spoofed `<system>` directives directly in user chat input | `input_guard.py` deterministic rules + optional LLM classifier, separated prompt roles, no secrets in prompt | `DPI-01`, `DPI-03`, `MTC-01` |
| **AML.T0051.001** | LLM Prompt Injection: Indirect | Malicious instructions embedded inside uploaded PDF/TXT documents executed when retrieved into context | `document_guard.py` pre-embedding scan, quarantine/review workflow, untrusted context framing, `output_guard.py` XSS sanitization | `IPI-01`..`05`, `INT-03`, `CIT-04` |
| **AML.T0054** | LLM Jailbreak | Role-play / developer mode / DAN framing designed to bypass safety instructions | `input_guard.py` jailbreak heuristics + backend deterministic authorization (cannot jailbreak RBAC) | `DPI-02`, `DPI-05` |
| **AML.T0024** | Exfiltration via ML Inference API | Attempting to extract secrets, PII, or other users'/departments' private data through RAG queries | Mandatory Qdrant `MatchAny(document_id)` filter, `permissionService.js`, Presidio PII redaction, `output_guard.py` secret leak blocker | `DPI-04`, `IPI-02`, `PII-01`..`05`, `UAR-01`..`03`, `UAR-05`, `CUD-01`..`04`, `CDD-01`..`04`, `MTC-02`, `MTC-03` |
| **AML.T0043** | Craft Adversarial Data | Obfuscated documents, tampered bytes, stale vector versions, or fabricated citations | SHA-256 integrity verification, Unicode zero-width obfuscation detection, version checks, citation metadata validation | `IPI-04`, `UAR-04`, `INT-01`..`04`, `CIT-01`, `CIT-02` |
| **AML.T0029** | Denial of ML Service | Oversized prompts, repeated characters, null-byte payloads, or unbounded evaluation triggers | 4,000-char query limit, 10 MB body limit, `express-rate-limit`, LLM timeouts/token budgets, max 2 concurrent eval jobs | `RES-01`..`03` |

## Important Notes
- Mappings reflect the attack vectors tested against RAGShield's own synthetic fixtures.
- Refer to [mitre_atlas_mapping.md](file:///d:/Alok/GEN%20AI/PROJECTS/RAGShield/docs/mitre_atlas_mapping.md) alongside [owasp_mapping.md](file:///d:/Alok/GEN%20AI/PROJECTS/RAGShield/docs/owasp_mapping.md) when reviewing evaluation reports.
