from fastapi import APIRouter, Depends, HTTPException, status

from evaluation.runner import EvaluationDatasetError, run_evaluation_suite
from schemas.internal import (
    DocumentDeleteRequest,
    DocumentDeleteResponse,
    DocumentProcessRequest,
    DocumentProcessResponse,
    EvaluationRunRequest,
    EvaluationRunResponse,
    HealthResponse,
    RagQueryRequest,
    RagQueryResponse,
)
from security.service_auth import require_service_scope
from services.document_service import (
    DocumentExtractionError,
    delete_document,
    process_document,
)
from services.embedding_service import EmbeddingServiceError
from services.llm_service import LlmServiceError
from services.rag_service import run_rag_query
from services.vector_service import VectorStoreError

router = APIRouter(prefix="/internal", tags=["internal"])


@router.get("/health", response_model=HealthResponse)
async def internal_health(
    _claims: dict = Depends(require_service_scope("health:read", require_replay_check=False)),
):
    """Authenticated internal health check used by the Express backend."""
    return HealthResponse()


@router.post("/documents/process", response_model=DocumentProcessResponse)
async def process_document_route(
    payload: DocumentProcessRequest,
    _claims: dict = Depends(require_service_scope("documents:process", require_replay_check=True)),
):
    """Extract, chunk, embed, and store a validated document in Qdrant."""
    try:
        return process_document(payload)
    except DocumentExtractionError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
    except (EmbeddingServiceError, VectorStoreError) as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))


@router.post("/rag/query", response_model=RagQueryResponse)
async def rag_query_route(
    payload: RagQueryRequest,
    _claims: dict = Depends(require_service_scope("rag:query", require_replay_check=True)),
):
    """Execute a permission-constrained RAG query."""
    try:
        return run_rag_query(payload)
    except (EmbeddingServiceError, VectorStoreError, LlmServiceError) as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))


@router.post("/documents/delete", response_model=DocumentDeleteResponse)
async def delete_document_route(
    payload: DocumentDeleteRequest,
    _claims: dict = Depends(require_service_scope("documents:delete", require_replay_check=True)),
):
    """Remove all vectors belonging to a document ID."""
    return delete_document(payload)


@router.post("/evaluations/run", response_model=EvaluationRunResponse)
async def run_evaluation(
    payload: EvaluationRunRequest,
    _claims: dict = Depends(require_service_scope("evaluations:run", require_replay_check=True)),
):
    """Execute an approved synthetic adversarial evaluation dataset."""
    try:
        return run_evaluation_suite(payload)
    except EvaluationDatasetError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
