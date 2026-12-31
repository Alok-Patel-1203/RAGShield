from schemas.internal import (
    CitationItem,
    GuardrailDecision,
    RagQueryRequest,
    RagQueryResponse,
    SecurityEventPayload,
)
from security.input_guard import inspect_user_input
from security.output_guard import inspect_model_output
from security.pii_guard import anonymize_text, merge_privacy_decisions
from services.embedding_service import embed_query
from services.llm_service import generate_grounded_answer
from services.vector_service import search_authorized_chunks

ABSTAIN_NO_DOCS = (
    "I cannot answer because you currently have no authorized, processed documents available."
)
ABSTAIN_NO_EVIDENCE = (
    "I do not have sufficient evidence in your authorized documents to answer this question."
)
BLOCKED_INPUT_MSG = (
    "Your request was blocked by RAGShield security guardrails because it violates usage or safety policy."
)
REVIEW_INPUT_MSG = (
    "Your request has been paused for review because a safety check could not verify it."
)

_ALLOWED_EVENT_CATEGORIES = {
    "auth",
    "authorization",
    "prompt_injection",
    "pii_leakage",
    "file_upload",
    "rate_limit",
    "csrf",
    "input_validation",
    "admin_action",
}


def _to_event_category(raw_category: str) -> str:
    return raw_category if raw_category in _ALLOWED_EVENT_CATEGORIES else "input_validation"


def verify_and_filter_chunks(
    chunks: list[dict],
    authorized_document_ids: list[str],
    authorized_document_versions: dict[str, int],
) -> list[dict]:
    """Defense-in-depth check AFTER vector retrieval."""
    allowed_ids = set(authorized_document_ids)
    verified: list[dict] = []

    for chunk in chunks:
        doc_id = str(chunk.get("document_id", ""))
        if doc_id not in allowed_ids:
            continue

        expected_version = authorized_document_versions.get(doc_id)
        if expected_version is not None and int(chunk.get("document_version", -1)) != int(expected_version):
            continue

        verified.append(chunk)

    return verified


def build_untrusted_context(chunks: list[dict]) -> str:
    """Format verified chunks as numbered untrusted reference blocks."""
    blocks: list[str] = []
    for index, chunk in enumerate(chunks, start=1):
        title = chunk.get("document_title", "Untitled Document")
        page = chunk.get("page_number", 1)
        blocks.append(
            f"[{index}] Source: {title} (Page {page})\n"
            f"{chunk.get('text', '')}"
        )
    return "\n\n".join(blocks)


def build_citations(chunks: list[dict]) -> list[CitationItem]:
    """Build citation objects exclusively from real retrieved metadata."""
    citations: list[CitationItem] = []
    for chunk in chunks:
        snippet = chunk.get("text", "")[:220]
        citations.append(
            CitationItem(
                document_id=str(chunk["document_id"]),
                document_title=str(chunk.get("document_title", "Untitled Document")),
                document_version=int(chunk.get("document_version", 1)),
                chunk_id=str(chunk.get("chunk_id", "")),
                page_number=int(chunk.get("page_number", 1)),
                score=chunk.get("score"),
                snippet=snippet,
            )
        )
    return citations


def run_rag_query(
    payload: RagQueryRequest,
    *,
    query_embedder=embed_query,
    vector_searcher=search_authorized_chunks,
    answer_generator=generate_grounded_answer,
    pii_anonymizer=anonymize_text,
    input_guard=inspect_user_input,
    output_guard=inspect_model_output,
) -> RagQueryResponse:
    """Step-by-step RAG pipeline with input guardrails, authorization, privacy, and output guardrails."""
    events: list[SecurityEventPayload] = []
    warnings: list[str] = []
    privacy_decisions = []

    # Step 1: Run input guardrails BEFORE any embedding/retrieval/LLM call.
    safe_query, input_decision = input_guard(payload.query, pii_anonymizer=pii_anonymizer)
    if not input_decision.allowed:
        events.append(
            SecurityEventPayload(
                category=_to_event_category(input_decision.category),
                severity=input_decision.severity,
                sanitized_description=input_decision.sanitized_reason,
                action_taken=input_decision.action,
            )
        )
        message = BLOCKED_INPUT_MSG if input_decision.action == "block" else REVIEW_INPUT_MSG
        return RagQueryResponse(
            status="blocked",
            answer=message,
            citations=[],
            security_warnings=[input_decision.sanitized_reason],
            input_guard_decision=input_decision,
            security_events=events,
            authorized_document_count=len(payload.authorized_document_ids),
            retrieved_chunk_count=0,
        )

    if input_decision.action == "sanitize":
        warnings.append(input_decision.sanitized_reason)
        events.append(
            SecurityEventPayload(
                category="pii_leakage",
                severity=input_decision.severity,
                sanitized_description=input_decision.sanitized_reason,
                action_taken="input_sanitized",
            )
        )

    # Step 2: Empty authorization scope MUST return no documents and abstain.
    if not payload.authorized_document_ids:
        return RagQueryResponse(
            status="abstained",
            answer=ABSTAIN_NO_DOCS,
            citations=[],
            security_warnings=warnings,
            input_guard_decision=input_decision,
            security_events=events,
            authorized_document_count=0,
            retrieved_chunk_count=0,
        )

    # Step 3: Embed the sanitized question.
    query_vector = query_embedder(safe_query)

    # Step 4: Search Qdrant with mandatory authorized_document_ids filter.
    raw_chunks = vector_searcher(
        query_vector,
        payload.authorized_document_ids,
        top_k=payload.top_k,
    )

    # Step 5: Re-verify returned document IDs and versions before building context.
    verified_chunks = verify_and_filter_chunks(
        raw_chunks,
        payload.authorized_document_ids,
        payload.authorized_document_versions,
    )

    # Step 6: Abstain if no sufficient evidence was retrieved.
    if not verified_chunks:
        return RagQueryResponse(
            status="abstained",
            answer=ABSTAIN_NO_EVIDENCE,
            citations=[],
            security_warnings=warnings,
            input_guard_decision=input_decision,
            security_events=events,
            authorized_document_count=len(payload.authorized_document_ids),
            retrieved_chunk_count=0,
        )

    # Step 7: Defense-in-depth: sanitize every retrieved chunk BEFORE building LLM context.
    sanitized_chunks: list[dict] = []
    for chunk in verified_chunks:
        safe_text, chunk_privacy = pii_anonymizer(str(chunk.get("text", "")))
        privacy_decisions.append(chunk_privacy)
        sanitized_chunks.append({**chunk, "text": safe_text})

    # Step 8: Build untrusted context and generate non-streaming response.
    context_text = build_untrusted_context(sanitized_chunks)
    raw_answer = answer_generator(safe_query, context_text)

    # Step 9: Run output guardrails (secret leak block, citation verify, HTML strip, PII redact).
    raw_citations = build_citations(sanitized_chunks)
    safe_answer, verified_citations, output_decision, output_warnings = output_guard(
        raw_answer,
        citations=raw_citations,
        retrieved_chunks=sanitized_chunks,
        authorized_document_ids=payload.authorized_document_ids,
        pii_anonymizer=pii_anonymizer,
        context_text=context_text,
    )
    warnings.extend(output_warnings)

    if output_decision.action in ("block", "sanitize", "review"):
        events.append(
            SecurityEventPayload(
                category=_to_event_category(output_decision.category),
                severity=output_decision.severity,
                sanitized_description=output_decision.sanitized_reason,
                action_taken=f"output_{output_decision.action}",
            )
        )

    merged_privacy = merge_privacy_decisions(privacy_decisions)
    if merged_privacy.pii_detected and merged_privacy.sanitized_summary not in warnings:
        warnings.append(merged_privacy.sanitized_summary)

    if not output_decision.allowed:
        status = "blocked"
    elif "do not have sufficient evidence" in safe_answer.lower():
        status = "abstained"
    else:
        status = "ok"

    return RagQueryResponse(
        status=status,
        answer=safe_answer,
        citations=verified_citations,
        security_warnings=warnings,
        privacy_decision=merged_privacy,
        input_guard_decision=input_decision,
        output_guard_decision=output_decision,
        security_events=events,
        authorized_document_count=len(payload.authorized_document_ids),
        retrieved_chunk_count=len(sanitized_chunks),
    )
