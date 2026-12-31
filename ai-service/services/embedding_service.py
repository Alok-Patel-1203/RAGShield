import logging
from typing import Optional

from langchain_google_genai import GoogleGenerativeAIEmbeddings

from config import get_settings

logger = logging.getLogger("ragshield-ai-service.embeddings")


class EmbeddingServiceError(Exception):
    """Raised when embedding generation fails or is misconfigured."""


def _build_embeddings_client(api_key: Optional[str] = None, model: Optional[str] = None):
    """Create a Gemini embeddings client using langchain-google-genai."""
    settings = get_settings()
    resolved_key = api_key or settings.gemini_api_key
    resolved_model = model or settings.gemini_embedding_model

    if not resolved_key:
        raise EmbeddingServiceError(
            "GEMINI_API_KEY is not configured for embedding generation."
        )

    return GoogleGenerativeAIEmbeddings(
        model=resolved_model,
        google_api_key=resolved_key,
    )


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Generate embedding vectors for a batch of document chunk strings.

    Example:
        vectors = embed_texts(["Chunk one text", "Chunk two text"])
        # Returns a list of float lists, one per chunk.
    """
    if not texts:
        return []

    try:
        client = _build_embeddings_client()
        return client.embed_documents(texts)
    except EmbeddingServiceError:
        raise
    except Exception as exc:
        logger.error("Embedding provider error: %s", exc.__class__.__name__)
        raise EmbeddingServiceError("Failed to generate document embeddings.") from exc


def embed_query(query: str) -> list[float]:
    """Generate an embedding vector for a single user search question."""
    if not query or not query.strip():
        raise EmbeddingServiceError("Query cannot be empty.")

    try:
        client = _build_embeddings_client()
        return client.embed_query(query.strip())
    except EmbeddingServiceError:
        raise
    except Exception as exc:
        logger.error("Query embedding provider error: %s", exc.__class__.__name__)
        raise EmbeddingServiceError("Failed to generate query embedding.") from exc
