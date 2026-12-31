import logging
import re
from typing import Callable, Optional

from schemas.internal import CitationItem, GuardrailDecision
from security.pii_guard import anonymize_text

logger = logging.getLogger("ragshield-ai-service.output_guard")

# Detects secrets/credentials that should NEVER appear in model output.
SECRET_LEAK_PATTERNS: list[re.Pattern] = [
    re.compile(r"\bAIza[0-9A-Za-z\-_]{35}\b"),  # Google API key shape
    re.compile(r"\bgsk_[0-9A-Za-z]{20,}\b"),  # Groq API key shape
    re.compile(r"\beyJ[A-Za-z0-9\-_]+\.eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\b"),  # JWT shape
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"\b(JWT_SECRET|INTERNAL_SERVICE_JWT_SECRET|GEMINI_API_KEY|GROQ_API_KEY)\s*[:=]\s*\S+", re.IGNORECASE),
]

# Unsafe HTML/JS patterns stripped even though the React frontend escapes text.
UNSAFE_HTML_PATTERNS: list[re.Pattern] = [
    re.compile(r"<\s*script[^>]*>.*?<\s*/\s*script\s*>", re.IGNORECASE | re.DOTALL),
    re.compile(r"<\s*iframe[^>]*>.*?<\s*/\s*iframe\s*>", re.IGNORECASE | re.DOTALL),
    re.compile(r"\bjavascript\s*:", re.IGNORECASE),
    re.compile(r"\bon(?:error|load|click|mouseover)\s*=", re.IGNORECASE),
]


def verify_citations_against_chunks(
    answer: str,
    citations: list[CitationItem],
    retrieved_chunks: list[dict],
) -> tuple[list[CitationItem], list[str]]:
    """Verify every citation matches real retrieved chunk metadata AND appears valid.

    Returns (verified_citations, warnings).
    """
    valid_chunk_ids = {str(c.get("chunk_id", "")) for c in retrieved_chunks}
    valid_doc_ids = {str(c.get("document_id", "")) for c in retrieved_chunks}
    verified: list[CitationItem] = []
    warnings: list[str] = []

    for cit in citations:
        if cit.document_id not in valid_doc_ids or cit.chunk_id not in valid_chunk_ids:
            warnings.append("Removed invalid citation that did not match retrieved metadata.")
            continue
        verified.append(cit)

    # Detect dangling inline references like [99] when only 2 chunks were retrieved.
    referenced_nums = {int(n) for n in re.findall(r"\[(\d+)\]", answer)}
    max_index = len(verified)
    if any(num < 1 or num > max_index for num in referenced_nums):
        warnings.append("Model output included citation index outside retrieved sources.")

    return verified, warnings


def _strip_unsafe_markup(text: str) -> tuple[str, bool]:
    """Remove script/iframe/javascript:/inline event handlers from output."""
    cleaned = text
    modified = False
    for pattern in UNSAFE_HTML_PATTERNS:
        new_text = pattern.sub("[REMOVED_UNSAFE_CONTENT]", cleaned)
        if new_text != cleaned:
            modified = True
            cleaned = new_text
    return cleaned, modified


def inspect_model_output(
    raw_answer: str,
    *,
    citations: list[CitationItem],
    retrieved_chunks: list[dict],
    authorized_document_ids: list[str],
    pii_anonymizer=anonymize_text,
    claim_verifier: Optional[Callable[[str, str], bool]] = None,
    context_text: str = "",
) -> tuple[str, list[CitationItem], GuardrailDecision, list[str]]:
    """Inspect model output BEFORE returning it to Express.

    Checks:
      1. Secret/API-key/token leakage (hard block if detected).
      2. Unauthorized document references / invalid citations.
      3. PII leakage (anonymized with Presidio).
      4. Unsafe HTML/JS markup (sanitized).
      5. Optional claim/evidence verification hook.

    Returns (safe_answer, verified_citations, GuardrailDecision, warnings).
    """
    warnings: list[str] = []
    answer = str(raw_answer or "").strip()

    # 1. Secret leakage -> hard block
    for pattern in SECRET_LEAK_PATTERNS:
        if pattern.search(answer):
            return (
                "I cannot display this response because it may contain sensitive credentials.",
                [],
                GuardrailDecision(
                    allowed=False,
                    category="pii_leakage",
                    severity="critical",
                    sanitized_reason="Potential credential or secret detected in model output and blocked.",
                    action="block",
                ),
                ["Response blocked due to potential credential leakage."],
            )

    # 2. Unauthorized document references & citation verification
    allowed_doc_set = set(authorized_document_ids)
    safe_citations: list[CitationItem] = []
    for cit in citations:
        if cit.document_id not in allowed_doc_set:
            warnings.append("Removed citation referencing an unauthorized document.")
            continue
        safe_citations.append(cit)

    safe_citations, cit_warnings = verify_citations_against_chunks(
        answer, safe_citations, retrieved_chunks
    )
    warnings.extend(cit_warnings)

    # 3. Strip unsafe rendering markup
    answer, html_stripped = _strip_unsafe_markup(answer)
    if html_stripped:
        warnings.append("Unsafe HTML/script content was removed from the model response.")

    # 4. Anonymize any PII leaking in model output
    answer, privacy_decision = pii_anonymizer(answer)
    if privacy_decision.pii_detected:
        warnings.append(privacy_decision.sanitized_summary)

    # 5. Optional claim/evidence verification
    if claim_verifier is not None and answer:
        try:
            supported = bool(claim_verifier(answer, context_text))
            if not supported:
                return (
                    "I do not have sufficient evidence in your authorized documents to answer this question.",
                    [],
                    GuardrailDecision(
                        allowed=True,
                        category="unsupported_claim",
                        severity="medium",
                        sanitized_reason="Response claims were not sufficiently supported by retrieved context.",
                        action="sanitize",
                    ),
                    warnings + ["Response replaced with abstention due to insufficient evidence."],
                )
        except Exception as exc:
            logger.warning("Optional claim verifier failed: %s", exc.__class__.__name__)
            warnings.append("Claim verification unavailable.")

    if html_stripped or privacy_decision.pii_detected or cit_warnings:
        decision = GuardrailDecision(
            allowed=True,
            category="pii_leakage" if privacy_decision.pii_detected else "output_sanitization",
            severity="medium",
            sanitized_reason="; ".join(warnings)[:500],
            action="sanitize",
        )
    else:
        decision = GuardrailDecision(
            allowed=True,
            category="clean",
            severity="low",
            sanitized_reason="Model output passed safety and citation checks.",
            action="allow",
        )

    return answer, safe_citations, decision, warnings
