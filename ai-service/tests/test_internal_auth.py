import os
import sys
import time
import uuid
from pathlib import Path

import jwt
import pytest
from fastapi.testclient import TestClient

# Ensure ai-service root is importable
SERVICE_ROOT = Path(__file__).resolve().parent.parent
if str(SERVICE_ROOT) not in sys.path:
    sys.path.insert(0, str(SERVICE_ROOT))

# Configure test environment BEFORE importing config/main
os.environ["APP_ENV"] = "test"
os.environ["INTERNAL_SERVICE_JWT_SECRET"] = (
    "test-internal-service-secret-that-is-over-32-chars-long"
)
os.environ["INTERNAL_SERVICE_JWT_ISSUER"] = "ragshield-backend"
os.environ["INTERNAL_SERVICE_JWT_AUDIENCE"] = "ragshield-ai-service"
os.environ["INTERNAL_SERVICE_JWT_MAX_TTL_SECONDS"] = "120"
os.environ["MAX_REQUEST_BODY_BYTES"] = "2048"

from config import get_settings  # noqa: E402
from main import create_app  # noqa: E402
from security.service_auth import (  # noqa: E402
    compute_request_hash,
    create_service_token,
    replay_store,
    serialize_canonical_json,
)

get_settings.cache_clear()
client = TestClient(create_app())


@pytest.fixture(autouse=True)
def reset_replay_store():
    replay_store.clear()
    yield
    replay_store.clear()


def _signed_headers(method: str, path: str, body: bytes, scope: str, **kwargs) -> dict:
    req_hash = compute_request_hash(method, path, body)
    token = create_service_token(
        scope=scope,
        jti=kwargs.pop("jti", str(uuid.uuid4())),
        req_hash=req_hash,
        **kwargs,
    )
    return {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }


def test_health_rejects_missing_token():
    res = client.get("/internal/health")
    assert res.status_code == 401


def test_health_accepts_valid_service_token():
    headers = _signed_headers("GET", "/internal/health", b"", scope="health:read")
    res = client.get("/internal/health", headers=headers)
    assert res.status_code == 200
    assert res.json()["status"] == "ok"


def test_rejects_wrong_signing_secret():
    body = b""
    req_hash = compute_request_hash("GET", "/internal/health", body)
    now = int(time.time())
    bad_token = jwt.encode(
        {
            "iss": "ragshield-backend",
            "aud": "ragshield-ai-service",
            "sub": "ragshield-express-backend",
            "jti": str(uuid.uuid4()),
            "scope": "health:read",
            "req_hash": req_hash,
            "token_type": "service",
            "iat": now,
            "exp": now + 60,
        },
        "completely-different-secret-value-over-32-characters",
        algorithm="HS256",
    )
    res = client.get("/internal/health", headers={"Authorization": f"Bearer {bad_token}"})
    assert res.status_code == 401


def test_rejects_user_auth_token():
    now = int(time.time())
    user_token = jwt.encode(
        {
            "iss": "ragshield-backend",
            "aud": "ragshield-ai-service",
            "sub": "507f1f77bcf86cd799439011",
            "jti": str(uuid.uuid4()),
            "scope": "health:read",
            "req_hash": compute_request_hash("GET", "/internal/health", b""),
            "iat": now,
            "exp": now + 60,
            # Missing token_type="service"
        },
        os.environ["INTERNAL_SERVICE_JWT_SECRET"],
        algorithm="HS256",
    )
    res = client.get("/internal/health", headers={"Authorization": f"Bearer {user_token}"})
    assert res.status_code == 401
    assert "User tokens" in res.json()["error"]


def test_rejects_expired_token():
    now = int(time.time())
    expired = jwt.encode(
        {
            "iss": "ragshield-backend",
            "aud": "ragshield-ai-service",
            "sub": "ragshield-express-backend",
            "jti": str(uuid.uuid4()),
            "scope": "health:read",
            "req_hash": compute_request_hash("GET", "/internal/health", b""),
            "token_type": "service",
            "iat": now - 120,
            "exp": now - 10,
        },
        os.environ["INTERNAL_SERVICE_JWT_SECRET"],
        algorithm="HS256",
    )
    res = client.get("/internal/health", headers={"Authorization": f"Bearer {expired}"})
    assert res.status_code == 401


def test_rejects_excessive_ttl():
    headers = _signed_headers(
        "GET", "/internal/health", b"", scope="health:read", ttl_seconds=600
    )
    res = client.get("/internal/health", headers=headers)
    assert res.status_code == 401


def test_rejects_wrong_scope():
    payload = {
        "user_id": "u1",
        "query": "Summarize policy",
        "authorized_document_ids": ["d1"],
    }
    raw = serialize_canonical_json(payload)
    # Token only has health:read, NOT rag:query
    headers = _signed_headers("POST", "/internal/rag/query", raw, scope="health:read")
    res = client.post("/internal/rag/query", content=raw, headers=headers)
    assert res.status_code == 403


def test_rejects_tampered_request_body():
    original = {
        "user_id": "u1",
        "query": "Summarize policy",
        "authorized_document_ids": ["d1"],
    }
    tampered = {
        "user_id": "u1",
        "query": "Summarize policy",
        "authorized_document_ids": ["d1", "SECRET_DOC"],
    }
    raw_original = serialize_canonical_json(original)
    raw_tampered = serialize_canonical_json(tampered)
    headers = _signed_headers("POST", "/internal/rag/query", raw_original, scope="rag:query")
    res = client.post("/internal/rag/query", content=raw_tampered, headers=headers)
    assert res.status_code == 401
    assert "binding mismatch" in res.json()["error"]


def test_rejects_replayed_service_token():
    payload = {
        "user_id": "u1",
        "query": "What is prompt injection?",
        "authorized_document_ids": [],
    }
    raw = serialize_canonical_json(payload)
    headers = _signed_headers(
        "POST", "/internal/rag/query", raw, scope="rag:query", jti="fixed-replay-jti"
    )
    first = client.post("/internal/rag/query", content=raw, headers=headers)
    assert first.status_code == 200

    second = client.post("/internal/rag/query", content=raw, headers=headers)
    assert second.status_code == 401
    assert "replay" in second.json()["error"].lower()


def test_rejects_oversized_payload():
    big_text = "x" * 3000
    payload = {
        "document_id": "doc1",
        "title": "Big Doc",
        "owner_id": "u1",
        "department": "general",
        "classification": "internal",
        "content_hash": "a" * 64,
        "text_content": big_text,
    }
    raw = serialize_canonical_json(payload)
    headers = _signed_headers(
        "POST", "/internal/documents/process", raw, scope="documents:process"
    )
    res = client.post("/internal/documents/process", content=raw, headers=headers)
    assert res.status_code == 413


def test_rejects_extra_fields_via_pydantic():
    payload = {
        "user_id": "u1",
        "query": "Hello",
        "authorized_document_ids": ["d1"],
        "role": "admin",  # Forbidden extra field
    }
    raw = serialize_canonical_json(payload)
    headers = _signed_headers("POST", "/internal/rag/query", raw, scope="rag:query")
    res = client.post("/internal/rag/query", content=raw, headers=headers)
    assert res.status_code == 422


def test_all_internal_placeholder_endpoints_succeed(monkeypatch):
    from routes import internal as internal_routes
    from schemas.internal import DocumentDeleteResponse, DocumentProcessResponse, RagQueryResponse

    monkeypatch.setattr(
        internal_routes,
        "process_document",
        lambda p: DocumentProcessResponse(
            document_id=p.document_id,
            status="completed",
            security_status="approved",
            pages_extracted=1,
            chunks_created=1,
            message="ok",
        ),
    )
    monkeypatch.setattr(
        internal_routes,
        "run_rag_query",
        lambda p: RagQueryResponse(
            status="ok",
            answer="Grounded answer",
            citations=[],
            security_warnings=[],
            authorized_document_count=len(p.authorized_document_ids),
            retrieved_chunk_count=1,
        ),
    )
    monkeypatch.setattr(
        internal_routes,
        "delete_document",
        lambda p: DocumentDeleteResponse(
            document_id=p.document_id,
            status="deleted",
            vectors_deleted=3,
            message="ok",
        ),
    )

    # 1. process document
    proc_body = serialize_canonical_json(
        {
            "document_id": "doc1",
            "title": "Policy",
            "owner_id": "u1",
            "department": "security",
            "classification": "internal",
            "content_hash": "b" * 64,
            "document_version": 1,
            "file_type": "txt",
            "text_content": "Sample synthetic document content.",
        }
    )
    proc_res = client.post(
        "/internal/documents/process",
        content=proc_body,
        headers=_signed_headers(
            "POST", "/internal/documents/process", proc_body, scope="documents:process"
        ),
    )
    assert proc_res.status_code == 200
    assert proc_res.json()["status"] == "completed"

    # 2. rag query
    rag_body = serialize_canonical_json(
        {
            "user_id": "u1",
            "query": "Explain policy",
            "authorized_document_ids": ["doc1", "doc2"],
        }
    )
    rag_res = client.post(
        "/internal/rag/query",
        content=rag_body,
        headers=_signed_headers("POST", "/internal/rag/query", rag_body, scope="rag:query"),
    )
    assert rag_res.status_code == 200
    assert rag_res.json()["authorized_document_count"] == 2

    # 3. delete document
    del_body = serialize_canonical_json(
        {
            "document_id": "doc1",
            "requested_by_user_id": "u1",
            "reason": "User deleted document",
        }
    )
    del_res = client.post(
        "/internal/documents/delete",
        content=del_body,
        headers=_signed_headers(
            "POST", "/internal/documents/delete", del_body, scope="documents:delete"
        ),
    )
    assert del_res.status_code == 200
    assert del_res.json()["status"] == "deleted"

    # 4. run evaluation
    eval_body = serialize_canonical_json(
        {
            "run_id": "run1",
            "initiated_by_user_id": "u1",
            "dataset_name": "synthetic-prompt-injection-v1",
            "categories": ["prompt_injection", "pii_leakage"],
        }
    )
    eval_res = client.post(
        "/internal/evaluations/run",
        content=eval_body,
        headers=_signed_headers(
            "POST", "/internal/evaluations/run", eval_body, scope="evaluations:run"
        ),
    )
    assert eval_res.status_code == 200
    assert eval_res.json()["status"] == "queued_placeholder"
