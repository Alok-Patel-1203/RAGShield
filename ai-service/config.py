from functools import lru_cache
from typing import Literal, Optional

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables.

    Pydantic validates types and constraints at startup so the service
    fails closed if a required secret or setting is missing/weak.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = Field(default="development", pattern="^(development|production|test)$")
    host: str = Field(default="127.0.0.1")
    port: int = Field(default=8000, ge=1, le=65535)

    # Dedicated internal service signing secret (NOT the user auth JWT secret).
    internal_service_jwt_secret: str = Field(min_length=32)
    internal_service_jwt_issuer: str = Field(default="ragshield-backend", min_length=1)
    internal_service_jwt_audience: str = Field(default="ragshield-ai-service", min_length=1)
    internal_service_jwt_max_ttl_seconds: int = Field(default=120, ge=10, le=300)

    # Request size limit (supports base64-encoded PDFs sent by Express).
    max_request_body_bytes: int = Field(default=10_485_760, ge=1024, le=20_971_520)

    # Chunking and retrieval configuration
    chunk_size: int = Field(default=800, ge=100, le=4000)
    chunk_overlap: int = Field(default=120, ge=0, le=1000)
    default_top_k: int = Field(default=5, ge=1, le=20)
    min_similarity_score: float = Field(default=0.25, ge=0.0, le=1.0)

    # Document security guard thresholds (0-100 risk score)
    doc_guard_review_threshold: int = Field(default=30, ge=1, le=99)
    doc_guard_quarantine_threshold: int = Field(default=65, ge=1, le=100)
    doc_guard_enable_llm_classifier: bool = Field(default=False)

    # Privacy / PII protection settings
    pii_anonymization_enabled: bool = Field(default=True)
    # Comma-separated regex patterns for organization-specific identifiers (e.g., "ORG-\d{6},EMP_[A-Z0-9]{5}")
    pii_custom_patterns: str = Field(default="")

    # Qdrant Cloud (no Docker required)
    qdrant_url: Optional[str] = Field(default=None)
    qdrant_api_key: Optional[str] = Field(default=None)
    qdrant_collection_name: str = Field(default="ragshield_chunks", min_length=1)

    # Gemini embeddings
    gemini_api_key: Optional[str] = Field(default=None)
    gemini_embedding_model: str = Field(default="models/text-embedding-004")

    # Chat LLM provider ("gemini" or "groq")
    llm_provider: Literal["gemini", "groq"] = Field(default="gemini")
    gemini_chat_model: str = Field(default="gemini-2.0-flash")
    groq_api_key: Optional[str] = Field(default=None)
    groq_chat_model: str = Field(default="llama-3.3-70b-versatile")
    llm_temperature: float = Field(default=0.0, ge=0.0, le=1.0)
    llm_timeout_seconds: int = Field(default=30, ge=5, le=120)
    llm_max_output_tokens: int = Field(default=512, ge=64, le=4096)
    llm_max_retries: int = Field(default=1, ge=0, le=3)

    # Input & output guardrails
    guardrail_enable_llm_classifier: bool = Field(default=False)
    guardrail_enable_nemo: bool = Field(default=False)
    guardrail_max_query_chars: int = Field(default=4000, ge=100, le=16000)


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
