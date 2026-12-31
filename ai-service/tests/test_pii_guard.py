import os
import sys
from pathlib import Path

SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

os.environ["APP_ENV"] = "test"
os.environ["INTERNAL_SERVICE_JWT_SECRET"] = (
    "test-internal-service-secret-that-is-over-32-chars-long"
)
os.environ["PII_CUSTOM_PATTERNS"] = r"ORG-\d{6}"

from config import get_settings  # noqa: E402
from schemas.internal import RagQueryRequest  # noqa: E402
from security.pii_guard import anonymize_text, reset_pii_engine_cache, sanitize_log_text  # noqa: E402
from services.rag_service import run_rag_query  # noqa: E402

get_settings.cache_clear()
reset_pii_engine_cache()


def test_presidio_anonymizes_synthetic_pii_entities():
    sample = (
        "Name: Priya Sharma, Email: priya.sharma@example.com, "
        "Phone: +91 9876543210, PAN: ABCDE1234F, "
        "Aadhaar: 2345 6789 0123, Account: ACC-12345678, "
        "Internal Ref: ORG-987654"
    )
    sanitized, decision = anonymize_text(sample)

    assert decision.pii_detected is True
    assert decision.total_entities_redacted >= 6
    assert "priya.sharma@example.com" not in sanitized
    assert "ABCDE1234F" not in sanitized
    assert "2345 6789 0123" not in sanitized
    assert "ACC-12345678" not in sanitized
    assert "ORG-987654" not in sanitized
    assert "<EMAIL_ADDRESS>" in sanitized
    assert "<IN_PAN>" in sanitized
    assert "<IN_AADHAAR>" in sanitized
    assert "<ORG_SENSITIVE>" in sanitized


def test_sanitize_log_text_removes_pii():
    log_line = sanitize_log_text("Failed query for email test.user@example.com with PAN ABCDE1234F")
    assert "test.user@example.com" not in log_line
    assert "ABCDE1234F" not in log_line


def test_rag_pipeline_sanitizes_query_chunks_and_response():
    seen = {}

    def fake_embed(q):
        seen["embedded_query"] = q
        return [0.1, 0.2]

    def fake_search(_vec, _ids, top_k=5):
        return [
            {
                "document_id": "doc-1",
                "document_title": "HR Guide",
                "document_version": 1,
                "chunk_id": "c1",
                "page_number": 1,
                "score": 0.9,
                "text": "Contact hr.lead@example.com or PAN ABCDE1234F for help.",
            }
        ]

    def fake_llm(q, ctx):
        seen["llm_query"] = q
        seen["llm_context"] = ctx
        return "You can contact hr.lead@example.com for onboarding."

    req = RagQueryRequest(
        user_id="u1",
        query="Should I email alice.smith@example.com?",
        authorized_document_ids=["doc-1"],
        authorized_document_versions={"doc-1": 1},
    )

    res = run_rag_query(
        req,
        query_embedder=fake_embed,
        vector_searcher=fake_search,
        answer_generator=fake_llm,
    )

    # Raw PII must never reach embedding, LLM prompt, or final answer
    assert "alice.smith@example.com" not in seen["embedded_query"]
    assert "alice.smith@example.com" not in seen["llm_query"]
    assert "hr.lead@example.com" not in seen["llm_context"]
    assert "ABCDE1234F" not in seen["llm_context"]
    assert "hr.lead@example.com" not in res.answer
    assert res.privacy_decision is not None
    assert res.privacy_decision.pii_detected is True
