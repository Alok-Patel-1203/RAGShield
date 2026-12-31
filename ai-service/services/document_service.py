import base64
import binascii
import logging
from typing import Optional

import fitz  # PyMuPDF
from langchain_text_splitters import RecursiveCharacterTextSplitter

from config import get_settings
from schemas.internal import (
    DocumentDeleteRequest,
    DocumentDeleteResponse,
    DocumentProcessRequest,
    DocumentProcessResponse,
)
from security.document_guard import scan_document_content, verify_content_integrity
from security.pii_guard import anonymize_text
from services.embedding_service import embed_texts
from services.vector_service import delete_document_vectors, upsert_document_chunks

logger = logging.getLogger("ragshield-ai-service.documents")


class DocumentExtractionError(Exception):
    """Raised when a file is corrupted, encrypted, invalid, or empty."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def extract_pages_from_pdf(pdf_bytes: bytes) -> list[dict]:
    """Extract text page-by-page from a PDF using PyMuPDF."""
    if not pdf_bytes or not pdf_bytes.startswith(b"%PDF-"):
        raise DocumentExtractionError("Invalid or corrupted PDF header", status_code=400)

    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    except Exception:
        raise DocumentExtractionError("PDF file is corrupted and cannot be opened", status_code=400)

    try:
        if doc.is_encrypted:
            raise DocumentExtractionError(
                "Encrypted or password-protected PDFs are not supported",
                status_code=400,
            )

        pages: list[dict] = []
        for index in range(len(doc)):
            page_text = (doc[index].get_text("text") or "").strip()
            if page_text:
                pages.append({"page_number": index + 1, "text": page_text})

        if not pages:
            raise DocumentExtractionError(
                "PDF contains no extractable text (it may be empty or scanned)",
                status_code=400,
            )
        return pages
    finally:
        doc.close()


def extract_pages_from_txt(raw_bytes: bytes) -> list[dict]:
    """Decode a plain text file safely as UTF-8."""
    try:
        text = raw_bytes.decode("utf-8").strip()
    except UnicodeDecodeError:
        raise DocumentExtractionError("TXT file must be valid UTF-8 text", status_code=400)

    if not text:
        raise DocumentExtractionError("Text document is empty", status_code=400)

    return [{"page_number": 1, "text": text}]


def split_pages_into_chunks(
    pages: list[dict],
    *,
    document_id: str,
    title: str,
    owner_id: str,
    document_version: int,
    chunk_size: Optional[int] = None,
    chunk_overlap: Optional[int] = None,
) -> list[dict]:
    """Split extracted pages into overlapping chunks while preserving metadata."""
    settings = get_settings()
    size = chunk_size if chunk_size is not None else settings.chunk_size
    overlap = chunk_overlap if chunk_overlap is not None else settings.chunk_overlap

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=size,
        chunk_overlap=overlap,
        separators=["\n\n", "\n", ". ", " ", ""],
    )

    chunks: list[dict] = []
    chunk_counter = 0

    for page in pages:
        page_number = int(page["page_number"])
        page_text = page["text"]
        pieces = splitter.split_text(page_text)
        for piece in pieces:
            cleaned = piece.strip()
            if not cleaned:
                continue
            chunk_counter += 1
            chunks.append(
                {
                    "chunk_id": f"{document_id}_v{document_version}_c{chunk_counter}",
                    "document_id": document_id,
                    "document_title": title,
                    "owner_id": owner_id,
                    "document_version": document_version,
                    "page_number": page_number,
                    "text": cleaned,
                }
            )

    if not chunks:
        raise DocumentExtractionError("Document produced zero searchable chunks", status_code=400)

    return chunks


def _decode_request_content(payload: DocumentProcessRequest) -> tuple[list[dict], bool]:
    """Extract pages and verify SHA-256 integrity when raw bytes are provided."""
    if payload.file_base64:
        try:
            raw_bytes = base64.b64decode(payload.file_base64, validate=True)
        except (binascii.Error, ValueError):
            raise DocumentExtractionError("Invalid base64 file payload", status_code=400)

        integrity_ok = verify_content_integrity(raw_bytes, payload.content_hash)

        if payload.file_type == "pdf":
            return extract_pages_from_pdf(raw_bytes), integrity_ok
        return extract_pages_from_txt(raw_bytes), integrity_ok

    if payload.text_content:
        cleaned = payload.text_content.strip()
        if not cleaned:
            raise DocumentExtractionError("Document text content is empty", status_code=400)
        integrity_ok = verify_content_integrity(payload.text_content.encode("utf-8"), payload.content_hash)
        return [{"page_number": 1, "text": cleaned}], integrity_ok

    raise DocumentExtractionError("Either file_base64 or text_content must be provided", status_code=400)


def process_document(
    payload: DocumentProcessRequest,
    *,
    embedder=embed_texts,
    vector_upserter=upsert_document_chunks,
    scanner=scan_document_content,
    pii_anonymizer=anonymize_text,
) -> DocumentProcessResponse:
    """Ingestion pipeline: extract -> integrity check -> security scan -> PII anonymize -> chunk -> embed -> upsert.

    CRITICAL:
    - Documents classified as 'quarantined' or 'review_required' are NOT
      embedded or inserted into Qdrant. They stay unsearchable until an admin reviews them.
    - PII is anonymized BEFORE external embedding calls so raw confidential data
      is never sent to external AI providers by default.
    """
    pages, integrity_ok = _decode_request_content(payload)
    full_text = "\n\n".join(page["text"] for page in pages)

    # Scan BEFORE embedding generation and vector storage.
    scan_result = scanner(full_text, integrity_verified=integrity_ok)

    if scan_result.recommended_action != "approved":
        logger.warning(
            "Document %s blocked from indexing: action=%s score=%d categories=%s",
            payload.document_id,
            scan_result.recommended_action,
            scan_result.risk_score,
            scan_result.detected_categories,
        )
        return DocumentProcessResponse(
            document_id=payload.document_id,
            status="completed",
            security_status=scan_result.recommended_action,
            pages_extracted=len(pages),
            chunks_created=0,
            pii_entities_detected=0,
            scan_result=scan_result,
            message=f"Document flagged as '{scan_result.recommended_action}' and withheld from search.",
        )

    # Privacy protection: anonymize each page BEFORE chunking/embedding.
    sanitized_pages: list[dict] = []
    privacy_decisions = []
    for page in pages:
        sanitized_text, decision = pii_anonymizer(page["text"])
        sanitized_pages.append({"page_number": page["page_number"], "text": sanitized_text})
        privacy_decisions.append(decision)

    from security.pii_guard import merge_privacy_decisions
    merged_privacy = merge_privacy_decisions(privacy_decisions)

    chunks = split_pages_into_chunks(
        sanitized_pages,
        document_id=payload.document_id,
        title=payload.title,
        owner_id=payload.owner_id,
        document_version=payload.document_version,
    )

    texts = [chunk["text"] for chunk in chunks]
    vectors = embedder(texts)
    vector_upserter(chunks, vectors)

    logger.info(
        "Processed approved document %s: %d pages, %d chunks (risk=%d, pii_redacted=%d)",
        payload.document_id,
        len(sanitized_pages),
        len(chunks),
        scan_result.risk_score,
        merged_privacy.total_entities_redacted,
    )

    return DocumentProcessResponse(
        document_id=payload.document_id,
        status="completed",
        security_status="approved",
        pages_extracted=len(sanitized_pages),
        chunks_created=len(chunks),
        pii_entities_detected=merged_privacy.total_entities_redacted,
        scan_result=scan_result,
        privacy_decision=merged_privacy,
        message="Document passed security scan, PII redaction, and indexing successfully.",
    )


def delete_document(
    payload: DocumentDeleteRequest,
    *,
    vector_deleter=delete_document_vectors,
) -> DocumentDeleteResponse:
    """Delete all Qdrant vectors belonging to a document ID."""
    try:
        deleted_count = vector_deleter(payload.document_id)
        return DocumentDeleteResponse(
            document_id=payload.document_id,
            status="deleted",
            vectors_deleted=deleted_count,
            message="Document vectors removed from vector store.",
        )
    except Exception as exc:
        logger.error("Vector cleanup failed for %s: %s", payload.document_id, exc.__class__.__name__)
        return DocumentDeleteResponse(
            document_id=payload.document_id,
            status="failed",
            vectors_deleted=0,
            message="Vector cleanup failed. Document remains excluded by Express authorization.",
        )
