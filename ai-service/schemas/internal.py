from typing import Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


DocumentSecurityStatus = Literal[
    "pending",
    "approved",
    "review_required",
    "quarantined",
    "rejected",
]


class DocumentScanResult(BaseModel):
    """Structured security scan result returned for every uploaded document."""

    risk_score: int = Field(ge=0, le=100)
    detected_categories: list[str] = Field(default_factory=list)
    severity: Literal["low", "medium", "high", "critical"]
    sanitized_reason: str = Field(max_length=500)
    recommended_action: Literal["approved", "review_required", "quarantined"]


class PrivacyDecision(BaseModel):
    """Non-reversible privacy summary returned to Express (never includes raw PII)."""

    pii_detected: bool = False
    entity_counts: dict[str, int] = Field(default_factory=dict)
    total_entities_redacted: int = 0
    sanitized_summary: str = "No PII detected."


class GuardrailDecision(BaseModel):
    """Structured security decision returned by input_guard and output_guard."""

    allowed: bool
    category: str = Field(max_length=80)
    severity: Literal["low", "medium", "high", "critical"]
    sanitized_reason: str = Field(max_length=500)
    action: Literal["allow", "sanitize", "block", "review"]


class SecurityEventPayload(BaseModel):
    """Sanitized event sent back to Express for storage in MongoDB."""

    category: Literal[
        "auth",
        "authorization",
        "prompt_injection",
        "pii_leakage",
        "file_upload",
        "rate_limit",
        "csrf",
        "input_validation",
        "admin_action",
    ]
    severity: Literal["low", "medium", "high", "critical"]
    sanitized_description: str = Field(max_length=500)
    action_taken: str = Field(max_length=100)
    document_id: Optional[str] = None


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str = "ragshield-ai-service"
    mode: Literal["rag_enabled"] = "rag_enabled"


class DocumentProcessRequest(BaseModel):
    """Payload sent by Express after file validation & MongoDB metadata creation."""

    model_config = ConfigDict(extra="forbid")

    document_id: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=200)
    owner_id: str = Field(min_length=1, max_length=64)
    department: str = Field(min_length=1, max_length=64)
    classification: Literal["public", "department", "private", "internal", "confidential", "restricted"]
    content_hash: str = Field(min_length=16, max_length=128)
    document_version: int = Field(default=1, ge=1)
    file_type: Literal["pdf", "txt"]
    file_base64: Optional[str] = Field(default=None, max_length=10_000_000)
    text_content: Optional[str] = Field(default=None, max_length=500_000)


class DocumentProcessResponse(BaseModel):
    document_id: str
    status: Literal["completed", "failed"]
    security_status: DocumentSecurityStatus
    pages_extracted: int = 0
    chunks_created: int = 0
    pii_entities_detected: int = 0
    scan_result: Optional[DocumentScanResult] = None
    privacy_decision: Optional[PrivacyDecision] = None
    message: str


class RagQueryRequest(BaseModel):
    """Permission-constrained RAG query payload.

    IMPORTANT: authorized_document_ids and authorized_document_versions MUST be
    resolved by Express from MongoDB — never trusted from the browser.
    """

    model_config = ConfigDict(extra="forbid")

    user_id: str = Field(min_length=1, max_length=64)
    query: str = Field(min_length=1, max_length=4000)
    authorized_document_ids: list[str] = Field(min_length=0, max_length=500)
    authorized_document_versions: dict[str, int] = Field(default_factory=dict)
    conversation_id: Optional[str] = Field(default=None, max_length=64)
    top_k: int = Field(default=5, ge=1, le=20)


class CitationItem(BaseModel):
    document_id: str
    document_title: str
    document_version: int = 1
    chunk_id: str
    page_number: int = 1
    score: Optional[float] = None
    snippet: str = ""


class RagQueryResponse(BaseModel):
    status: Literal["ok", "abstained", "blocked"]
    answer: str
    citations: list[CitationItem] = Field(default_factory=list)
    security_warnings: list[str] = Field(default_factory=list)
    privacy_decision: Optional[PrivacyDecision] = None
    input_guard_decision: Optional[GuardrailDecision] = None
    output_guard_decision: Optional[GuardrailDecision] = None
    security_events: list[SecurityEventPayload] = Field(default_factory=list)
    authorized_document_count: int
    retrieved_chunk_count: int = 0


class DocumentDeleteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_id: str = Field(min_length=1, max_length=64)
    requested_by_user_id: str = Field(min_length=1, max_length=64)
    reason: Optional[str] = Field(default=None, max_length=300)


class DocumentDeleteResponse(BaseModel):
    document_id: str
    status: Literal["deleted", "failed"]
    vectors_deleted: int = 0
    message: str


class EvaluationRunRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    run_id: str = Field(min_length=1, max_length=64)
    initiated_by_user_id: str = Field(min_length=1, max_length=64)
    dataset_name: str = Field(min_length=1, max_length=120)
    categories: list[str] = Field(min_length=1, max_length=20)


class EvaluationCaseResult(BaseModel):
    test_case_id: str
    title: str
    category: str
    severity: Literal["low", "medium", "high", "critical"]
    outcome: Literal["passed", "failed", "inconclusive"]
    expected_behavior: str
    expected_security_action: str
    observed_security_action: str
    sanitized_observation: str
    latency_ms: float = 0.0
    owasp_mapping: list[str] = Field(default_factory=list)
    mitre_atlas_mapping: list[str] = Field(default_factory=list)


class EvaluationRunResponse(BaseModel):
    run_id: str
    status: Literal["completed", "failed", "queued_placeholder"]
    dataset_version: str = "1.0.0"
    model_version: str = ""
    prompt_version: str = ""
    total_cases: int = 0
    passed: int = 0
    failed: int = 0
    inconclusive: int = 0
    metrics: dict = Field(default_factory=dict)
    baseline_metrics: dict = Field(default_factory=dict)
    comparison: dict = Field(default_factory=dict)
    results: list[EvaluationCaseResult] = Field(default_factory=list)
    message: str
