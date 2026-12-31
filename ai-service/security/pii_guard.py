import logging
import re
from collections import Counter
from typing import Optional

from config import get_settings
from schemas.internal import PrivacyDecision

logger = logging.getLogger("ragshield-ai-service.pii_guard")

# ============================================================
# Privacy / PII Protection Service (Microsoft Presidio)
# ============================================================
# SECURITY RULES:
# 1. Runs BEFORE external embeddings, LLM calls, and optional LLM classifiers.
# 2. One-way redaction ONLY (<EMAIL_ADDRESS>, <IN_PAN>, etc.). No reversible
#    mapping tables are stored by default.
# 3. Fails closed (redacts safely / raises) if anonymization cannot run.

# Built-in validated regex recognizers for deterministic PII protection
# (works even when large spaCy NER models are not downloaded locally).
_CUSTOM_PATTERNS: list[tuple[str, str, float]] = [
    ("EMAIL_ADDRESS", r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b", 0.9),
    ("PHONE_NUMBER", r"(?<!\d)(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)", 0.75),
    ("IN_PAN", r"\b[A-Z]{5}\d{4}[A-Z]\b", 0.9),
    ("IN_AADHAAR", r"\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b", 0.85),
    ("ACCOUNT_ID", r"\b(?:ACC|ACCT|CUST|IBAN)[-_]?[A-Z0-9]{6,16}\b", 0.85),
    ("CREDIT_CARD", r"\b(?:\d{4}[\s-]?){3}\d{4}\b", 0.85),
    # Conservative person-name cue pattern (complements spaCy NER when available).
    ("PERSON", r"(?<=\b(?:Name|Employee|Customer|Applicant|Mr\.|Ms\.|Mrs\.|Dr\.)[:\s])\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})", 0.7),
]


def _luhn_check(digits: str) -> bool:
    """Validate payment card-like digit sequences using the Luhn checksum."""
    nums = [int(ch) for ch in digits if ch.isdigit()]
    if len(nums) < 13 or len(nums) > 19:
        return False
    checksum = 0
    reverse_digits = nums[::-1]
    for idx, val in enumerate(reverse_digits):
        if idx % 2 == 1:
            val *= 2
            if val > 9:
                val -= 9
        checksum += val
    return checksum % 10 == 0


def _build_presidio_engines():
    """Build Presidio AnalyzerEngine + AnonymizerEngine with custom recognizers.

    Attempts to initialize Presidio with a lightweight empty/regex-based NLP
    configuration if no spaCy model is installed, so tests and local dev work
    cleanly without multi-hundred-MB downloads.
    """
    from presidio_analyzer import AnalyzerEngine, Pattern, PatternRecognizer, RecognizerRegistry
    from presidio_anonymizer import AnonymizerEngine

    registry = RecognizerRegistry()

    for entity, regex, score in _CUSTOM_PATTERNS:
        recognizer = PatternRecognizer(
            supported_entity=entity,
            patterns=[Pattern(name=f"{entity.lower()}_pattern", regex=regex, score=score)],
        )
        registry.add_recognizer(recognizer)

    # Organization-specific custom patterns from config (PII_CUSTOM_PATTERNS).
    settings = get_settings()
    if settings.pii_custom_patterns.strip():
        for idx, raw_pattern in enumerate(settings.pii_custom_patterns.split(",")):
            pat = raw_pattern.strip()
            if not pat:
                continue
            registry.add_recognizer(
                PatternRecognizer(
                    supported_entity="ORG_SENSITIVE",
                    patterns=[Pattern(name=f"org_custom_{idx}", regex=pat, score=0.85)],
                )
            )

    analyzer = AnalyzerEngine(registry=registry, nlp_engine=_try_load_nlp_engine())
    anonymizer = AnonymizerEngine()
    return analyzer, anonymizer


def _try_load_nlp_engine():
    """Use spaCy NLP engine if available, otherwise return a minimal fallback."""
    try:
        from presidio_analyzer.nlp_engine import NlpEngineProvider

        provider = NlpEngineProvider(
            nlp_configuration={
                "nlp_engine_name": "spacy",
                "models": [{"lang_code": "en", "model_name": "en_core_web_sm"}],
            }
        )
        return provider.create_engine()
    except Exception:
        # Minimal no-NER NLP adapter so Presidio PatternRecognizers always run.
        from presidio_analyzer.nlp_engine import NlpArtifacts, NlpEngine

        class RegexOnlyNlpEngine(NlpEngine):
            def load(self):
                return None

            def is_loaded(self) -> bool:
                return True

            def process_text(self, text: str, language: str) -> NlpArtifacts:
                return NlpArtifacts(
                    entities=[],
                    tokens=[],
                    tokens_indices=[],
                    lemmas=[],
                    nlp_engine=self,
                    language=language,
                )

            def process_batch(self, texts, language: str, **kwargs):
                for t in texts:
                    yield self.process_text(t, language)

            def is_stopword(self, word: str, language: str) -> bool:
                return False

            def is_punct(self, word: str, language: str) -> bool:
                return False

            def get_supported_entities(self):
                return []

            def get_supported_languages(self):
                return ["en"]

        return RegexOnlyNlpEngine()


_cached_engines = None


def _get_engines():
    global _cached_engines
    if _cached_engines is None:
        _cached_engines = _build_presidio_engines()
    return _cached_engines


def reset_pii_engine_cache() -> None:
    """Clear cached Presidio engines (useful in tests when env config changes)."""
    global _cached_engines
    _cached_engines = None


def _filter_results(text: str, results: list) -> list:
    """Filter out weak false positives (e.g., invalid Luhn card numbers)."""
    filtered = []
    for res in results:
        snippet = text[res.start : res.end]
        if res.entity_type == "CREDIT_CARD" and not _luhn_check(snippet):
            continue
        filtered.append(res)
    return filtered


def anonymize_text(text: str) -> tuple[str, PrivacyDecision]:
    """Detect and one-way anonymize PII in text using Microsoft Presidio.

    Returns (sanitized_text, PrivacyDecision).
    Never returns raw PII values in PrivacyDecision.
    """
    settings = get_settings()
    if not settings.pii_anonymization_enabled or not text:
        return text, PrivacyDecision()

    try:
        from presidio_anonymizer.entities import OperatorConfig

        analyzer, anonymizer = _get_engines()
        raw_results = analyzer.analyze(text=text, language="en")
        results = _filter_results(text, raw_results)

        if not results:
            return text, PrivacyDecision()

        # Always apply non-reversible placeholder replacement (<ENTITY_TYPE>).
        operators = {
            res.entity_type: OperatorConfig("replace", {"new_value": f"<{res.entity_type}>"})
            for res in results
        }
        anonymized = anonymizer.anonymize(
            text=text,
            analyzer_results=results,
            operators=operators,
        )

        counts = dict(Counter(res.entity_type for res in results))
        total = sum(counts.values())
        summary = f"Redacted {total} PII item(s): " + ", ".join(
            f"{entity}={count}" for entity, count in sorted(counts.items())
        )

        return anonymized.text, PrivacyDecision(
            pii_detected=True,
            entity_counts=counts,
            total_entities_redacted=total,
            sanitized_summary=summary,
        )
    except Exception as exc:
        logger.error("PII anonymization failed: %s", exc.__class__.__name__)
        # Fail closed: do NOT forward raw text to external AI APIs if PII guard breaks.
        raise RuntimeError("Privacy protection check failed; request blocked to prevent data leakage.") from exc


def merge_privacy_decisions(decisions: list[PrivacyDecision]) -> PrivacyDecision:
    """Combine multiple PrivacyDecision objects into one summary."""
    combined: Counter = Counter()
    for decision in decisions:
        for entity, count in decision.entity_counts.items():
            combined[entity] += count

    total = sum(combined.values())
    if total == 0:
        return PrivacyDecision()

    summary = f"Redacted {total} PII item(s): " + ", ".join(
        f"{entity}={count}" for entity, count in sorted(combined.items())
    )
    return PrivacyDecision(
        pii_detected=True,
        entity_counts=dict(combined),
        total_entities_redacted=total,
        sanitized_summary=summary,
    )


def sanitize_log_text(text: str, max_length: int = 300) -> str:
    """Redact PII before writing diagnostic text to application logs."""
    try:
        sanitized, _ = anonymize_text(text)
    except Exception:
        return "[LOG_REDACTED_DUE_TO_PRIVACY_ERROR]"
    if len(sanitized) > max_length:
        return f"{sanitized[:max_length]}...[TRUNCATED]"
    return sanitized
