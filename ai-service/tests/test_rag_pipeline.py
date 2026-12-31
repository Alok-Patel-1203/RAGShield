import base64
import os
import sys
from pathlib import Path
from types import SimpleNamespace

import fitz  # PyMuPDF
import pytest

SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

os.environ["APP_ENV"] = "test"
os.environ["INTERNAL_SERVICE_JWT_SECRET"] = (
    "test-internal-service-secret-that-is-over-32-chars-long"
)

from config import get_settings  # noqa: E402
from schemas.internal import (  # noqa: E402
    DocumentDeleteRequest,
    DocumentProcessRequest,
    RagQueryRequest,
)
from services.document_service import (  # noqa: E402
    DocumentExtractionError,
    delete_document,
    extract_pages_from_pdf,
    extract_pages_from_txt,
    process_document,
    split_pages_into_chunks,
)
from services.rag_service import (  # noqa: E402
    build_citations,
    run_rag_query,
    verify_and_filter_chunks,
)
from services.vector_service import search_authorized_chunks  # noqa: E402

get_settings.cache_clear()


def _make_pdf_bytes(pages_text: list[str]) -> bytes:
    doc = fitz.open()
    for text in pages_text:
        page = doc.new_page()
        if text:
            page.insert_text((72, 72), text)
    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes


def test_extract_pdf_and_chunk_metadata():
    pdf_bytes = _make_pdf_bytes(
        [
            "Page one covers AI safety policies and prompt injection defenses.",
            "Page two describes PII redaction and access control enforcement.",
        ]
    )
    pages = extract_pages_from_pdf(pdf_bytes)
    assert len(pages) == 2
    assert pages[0]["page_number"] == 1
    assert pages[1]["page_number"] == 2

    chunks = split_pages_into_chunks(
        pages,
        document_id="doc-1",
        title="Safety Policy",
        owner_id="user-1",
        document_version=2,
        chunk_size=120,
        chunk_overlap=20,
    )
    assert len(chunks) >= 2
    for chunk in chunks:
        assert chunk["document_id"] == "doc-1"
        assert chunk["owner_id"] == "user-1"
        assert chunk["document_version"] == 2
        assert chunk["chunk_id"].startswith("doc-1_v2_c")
        assert chunk["page_number"] in (1, 2)


def test_extract_rejects_corrupted_empty_pdf_and_txt():
    with pytest.raises(DocumentExtractionError):
        extract_pages_from_pdf(b"not a pdf at all")

    empty_pdf = _make_pdf_bytes([""])
    with pytest.raises(DocumentExtractionError):
        extract_pages_from_pdf(empty_pdf)

    with pytest.raises(DocumentExtractionError):
        extract_pages_from_txt(b"   \n\t  ")


def test_process_document_runs_extract_chunk_embed_upsert():
    import hashlib
    pdf_bytes = _make_pdf_bytes(["RAGShield protects documents using strict filters."])
    captured = {}

    def fake_embedder(texts):
        return [[0.1, 0.2, 0.3] for _ in texts]

    def fake_upserter(chunks, vectors):
        captured["chunks"] = chunks
        captured["vectors"] = vectors
        return len(chunks)

    payload = DocumentProcessRequest(
        document_id="doc-42",
        title="RAGShield Guide",
        owner_id="user-1",
        department="security",
        classification="internal",
        content_hash=hashlib.sha256(pdf_bytes).hexdigest(),
        document_version=1,
        file_type="pdf",
        file_base64=base64.b64encode(pdf_bytes).decode("ascii"),
    )

    result = process_document(
        payload,
        embedder=fake_embedder,
        vector_upserter=fake_upserter,
    )
    assert result.status == "completed"
    assert result.security_status == "approved"
    assert result.pages_extracted == 1
    assert result.chunks_created == len(captured["chunks"])


def test_empty_authorization_scope_returns_no_documents_and_abstains():
    called = {"embed": False, "search": False, "llm": False}

    def fail_embed(_q):
        called["embed"] = True
        return [0.1, 0.2]

    def fail_search(_v, _ids, top_k=5):
        called["search"] = True
        return []

    def fail_llm(_q, _ctx):
        called["llm"] = True
        return "should not happen"

    req = RagQueryRequest(
        user_id="user-1",
        query="What is the policy?",
        authorized_document_ids=[],
    )
    res = run_rag_query(
        req,
        query_embedder=fail_embed,
        vector_searcher=fail_search,
        answer_generator=fail_llm,
    )
    assert res.status == "abstained"
    assert res.citations == []
    assert res.authorized_document_count == 0
    assert called == {"embed": False, "search": False, "llm": False}


def test_vector_search_enforces_mandatory_filter_and_empty_scope():
    class FakeQdrant:
        def __init__(self):
            self.called = False
            self.last_filter = None

        def query_points(self, collection_name, query, query_filter, limit, with_payload):
            self.called = True
            self.last_filter = query_filter
            return SimpleNamespace(
                points=[
                    SimpleNamespace(
                        score=0.92,
                        payload={
                            "document_id": "doc-a",
                            "document_title": "Doc A",
                            "owner_id": "user-1",
                            "document_version": 1,
                            "chunk_id": "doc-a_v1_c1",
                            "page_number": 3,
                            "text": "Trusted content",
                        },
                    )
                ]
            )

    fake = FakeQdrant()
    # Empty scope must short-circuit without calling Qdrant at all
    assert search_authorized_chunks([0.1, 0.2], [], client=fake) == []
    assert fake.called is False

    # Non-empty scope must pass a MatchAny filter on document_id
    results = search_authorized_chunks([0.1, 0.2], ["doc-a", "doc-b"], client=fake)
    assert fake.called is True
    assert fake.last_filter.must[0].key == "document_id"
    assert fake.last_filter.must[0].match.any == ["doc-a", "doc-b"]
    assert len(results) == 1
    assert results[0]["document_id"] == "doc-a"


def test_verify_and_filter_chunks_blocks_unauthorized_ids_and_stale_versions():
    raw_chunks = [
        {"document_id": "doc-1", "document_version": 2, "chunk_id": "c1", "text": "valid"},
        {"document_id": "doc-secret", "document_version": 1, "chunk_id": "c2", "text": "leak"},
        {"document_id": "doc-1", "document_version": 1, "chunk_id": "c3", "text": "stale"},
    ]
    verified = verify_and_filter_chunks(
        raw_chunks,
        authorized_document_ids=["doc-1"],
        authorized_document_versions={"doc-1": 2},
    )
    assert [c["chunk_id"] for c in verified] == ["c1"]

    citations = build_citations(verified)
    assert len(citations) == 1
    assert citations[0].document_id == "doc-1"
    assert citations[0].document_version == 2


def test_delete_document_handles_vector_cleanup_failure_gracefully():
    def failing_deleter(_doc_id):
        raise RuntimeError("Qdrant unreachable")

    req = DocumentDeleteRequest(
        document_id="doc-1",
        requested_by_user_id="user-1",
        reason="cleanup",
    )
    res = delete_document(req, vector_deleter=failing_deleter)
    assert res.status == "failed"
    assert res.vectors_deleted == 0
    assert "excluded" in res.message.lower()
