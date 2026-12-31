import logging
import uuid
from typing import Optional

from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    MatchAny,
    MatchValue,
    PayloadSchemaType,
    PointStruct,
    VectorParams,
)

from config import get_settings

logger = logging.getLogger("ragshield-ai-service.vectors")


class VectorStoreError(Exception):
    """Raised when Qdrant storage, search, or deletion fails."""


def get_qdrant_client() -> QdrantClient:
    """Connect to Qdrant Cloud (or a local Qdrant server). Docker is optional."""
    settings = get_settings()
    if not settings.qdrant_url:
        raise VectorStoreError("QDRANT_URL is not configured.")

    return QdrantClient(
        url=settings.qdrant_url,
        api_key=settings.qdrant_api_key or None,
        timeout=15,
    )


def ensure_collection(client: QdrantClient, collection_name: str, vector_size: int) -> None:
    """Create the Qdrant collection and payload index on document_id if missing."""
    existing = [c.name for c in client.get_collections().collections]
    if collection_name not in existing:
        client.create_collection(
            collection_name=collection_name,
            vectors_config=VectorParams(size=vector_size, distance=Distance.COSINE),
        )
        # Index document_id so mandatory authorization filtering is fast.
        client.create_payload_index(
            collection_name=collection_name,
            field_name="document_id",
            field_schema=PayloadSchemaType.KEYWORD,
        )


def upsert_document_chunks(
    chunks: list[dict],
    vectors: list[list[float]],
    *,
    client: Optional[QdrantClient] = None,
) -> int:
    """Store chunk embeddings and trusted authorization metadata in Qdrant."""
    if not chunks or not vectors:
        return 0
    if len(chunks) != len(vectors):
        raise VectorStoreError("Chunk count does not match vector count.")

    settings = get_settings()
    qdrant = client or get_qdrant_client()
    ensure_collection(qdrant, settings.qdrant_collection_name, len(vectors[0]))

    points: list[PointStruct] = []
    for chunk, vector in zip(chunks, vectors):
        point_id = str(uuid.uuid5(uuid.NAMESPACE_URL, chunk["chunk_id"]))
        points.append(
            PointStruct(
                id=point_id,
                vector=vector,
                payload={
                    "document_id": chunk["document_id"],
                    "document_title": chunk["document_title"],
                    "owner_id": chunk["owner_id"],
                    "document_version": int(chunk["document_version"]),
                    "chunk_id": chunk["chunk_id"],
                    "page_number": int(chunk["page_number"]),
                    "text": chunk["text"],
                },
            )
        )

    qdrant.upsert(collection_name=settings.qdrant_collection_name, points=points)
    return len(points)


def search_authorized_chunks(
    query_vector: list[float],
    authorized_document_ids: list[str],
    *,
    top_k: Optional[int] = None,
    min_score: Optional[float] = None,
    client: Optional[QdrantClient] = None,
) -> list[dict]:
    """Run similarity search with a MANDATORY document_id allowlist filter.

    CRITICAL SECURITY INVARIANT:
    If authorized_document_ids is empty, this function returns [] immediately.
    It NEVER performs an unrestricted search across all documents.
    """
    if not authorized_document_ids:
        return []

    settings = get_settings()
    limit = top_k if top_k is not None else settings.default_top_k
    threshold = min_score if min_score is not None else settings.min_similarity_score
    qdrant = client or get_qdrant_client()

    auth_filter = Filter(
        must=[
            FieldCondition(
                key="document_id",
                match=MatchAny(any=list(authorized_document_ids)),
            )
        ]
    )

    try:
        response = qdrant.query_points(
            collection_name=settings.qdrant_collection_name,
            query=query_vector,
            query_filter=auth_filter,
            limit=limit,
            with_payload=True,
        )
        points = response.points
    except Exception as exc:
        logger.error("Qdrant search failed: %s", exc.__class__.__name__)
        raise VectorStoreError("Vector search failed.") from exc

    results: list[dict] = []
    for point in points:
        score = float(point.score) if point.score is not None else 0.0
        if score < threshold:
            continue
        payload = point.payload or {}
        results.append(
            {
                "document_id": str(payload.get("document_id", "")),
                "document_title": str(payload.get("document_title", "Untitled Document")),
                "owner_id": str(payload.get("owner_id", "")),
                "document_version": int(payload.get("document_version", 1)),
                "chunk_id": str(payload.get("chunk_id", "")),
                "page_number": int(payload.get("page_number", 1)),
                "text": str(payload.get("text", "")),
                "score": score,
            }
        )
    return results


def delete_document_vectors(
    document_id: str,
    *,
    client: Optional[QdrantClient] = None,
) -> int:
    """Delete every vector whose payload.document_id matches document_id."""
    if not document_id:
        raise VectorStoreError("document_id is required for vector deletion.")

    settings = get_settings()
    qdrant = client or get_qdrant_client()

    doc_filter = Filter(
        must=[
            FieldCondition(
                key="document_id",
                match=MatchValue(value=str(document_id)),
            )
        ]
    )

    try:
        # Count first for accurate reporting (best-effort).
        count_result = qdrant.count(
            collection_name=settings.qdrant_collection_name,
            count_filter=doc_filter,
            exact=True,
        )
        to_delete = int(count_result.count)

        qdrant.delete(
            collection_name=settings.qdrant_collection_name,
            points_selector=doc_filter,
        )
        return to_delete
    except Exception as exc:
        logger.error("Qdrant delete failed for %s: %s", document_id, exc.__class__.__name__)
        raise VectorStoreError("Failed to delete vectors from Qdrant.") from exc
