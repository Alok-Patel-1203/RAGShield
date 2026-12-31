from schemas.internal import CitationItem, RagQueryRequest, RagQueryResponse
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


def verify_and_filter_chunks(
    chunks: list[dict],
    authorized_document_ids: list[str],
    authorized_document_versions: dict[str, int],
) -> list[dict]:
    """Defense-in-depth check AFTER vector retrieval.

    Even though Qdrant filters by document_id, we re-verify every returned chunk
    against both the authorized_document_ids allowlist AND expected document_version.
    """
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
        blocks.append(
            f"[{index}] Source: {chunk['document_title']} (Page {chunk['page_number']})\n"
            f"{chunk['text']}"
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
) -> RagQueryResponse:
    """Step-by-step RAG pipeline with strict authorization and PII protection."""
    # Step 1: Empty authorization scope MUST return no documents and abstain.
    if not payload.authorized_document_ids:
        return RagQueryResponse(
            status="abstained",
            answer=ABSTAIN_NO_DOCS,
            citations=[],
            security_warnings=[],
            authorized_document_count=0,
            retrieved_chunk_count=0,
        )

    privacy_decisions = []
    warnings: list[str] = []

    # Step 2: Sanitize the user's question BEFORE sending it to external embeddings/LLM.
    safe_query, query_privacy = pii_anonymizer(payload.query)
    privacy_decisions.append(query_privacy)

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
        merged_privacy = merge_privacy_decisions(privacy_decisions)
        if merged_privacy.pii_detected:
            warnings.append(merged_privacy.sanitized_summary)
        return RagQueryResponse(
            status="abstained",
            answer=ABSTAIN_NO_EVIDENCE,
            citations=[],
            security_warnings=warnings,
            privacy_decision=merged_privacy,
            authorized_document_count=len(payload.authorized_document_ids),
            retrieved_chunk_count=0,
        )

    # Step 7: Defense-in-depth: sanitize every retrieved chunk BEFORE building LLM context.
    sanitized_chunks: list[dict] = []
    for chunk in verified_chunks:
        safe_text, chunk_privacy = pii_anonymizer(str(chunk.get("text", "")))
        privacy_decisions.append(chunk_privacy)
        sanitized_chunks.append({**chunk, "text": safe_text})

    # Step 8: Build untrusted reference context and generate grounded answer.
    context_text = build_untrusted_context(sanitized_chunks)
    raw_answer = answer_generator(safe_query, context_text)

    # Step 9: Sanitize the model response before returning it to Express.
    safe_answer, answer_privacy = pii_anonymizer(raw_answer)
    privacy_decisions.append(answer_privacy)

    merged_privacy = merge_privacy_decisions(privacy_decisions)
    if merged_privacy.pii_detected:
        warnings.append(merged_privacy.sanitized_summary)

    # Step 10: Attach citations from real retrieved (and sanitized) metadata.
    citations = build_citations(sanitized_chunks)
    status = "abstained" if "do not have sufficient evidence" in safe_answer.lower() else "ok"

    return RagQueryResponse(
        status=status,
        answer=safe_answer,
        citations=citations,
        security_warnings=warnings,
        privacy_decision=merged_privacy,
        authorized_document_count=len(payload.authorized_document_ids),
        retrieved_chunk_count=len(sanitized_chunks),
    )
