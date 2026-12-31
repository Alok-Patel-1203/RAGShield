# RAGShield Phase 4 — Authenticated RAG Pipeline Guide

This guide explains how the RAGShield RAG pipeline works in beginner-friendly language and how to configure **Qdrant Cloud**, **Gemini Embeddings**, and **Gemini / Groq Chat Models** without Docker.

## 1. Environment Setup (`ai-service/.env`)

Copy `ai-service/.env.example` to `ai-service/.env` and fill in:

```env
QDRANT_URL=https://your-cluster-id.region.cloud.qdrant.io:6333
QDRANT_API_KEY=your-qdrant-api-key
QDRANT_COLLECTION_NAME=ragshield_chunks

GEMINI_API_KEY=your-gemini-api-key
GEMINI_EMBEDDING_MODEL=models/text-embedding-004

# Choose "gemini" or "groq"
LLM_PROVIDER=gemini
GEMINI_CHAT_MODEL=gemini-2.0-flash
GROQ_API_KEY=your-groq-api-key
GROQ_CHAT_MODEL=llama-3.3-70b-versatile
```

> Make sure `INTERNAL_SERVICE_JWT_SECRET` in `ai-service/.env` matches `AI_SERVICE_TOKEN_SECRET` in `backend/.env` and is **different** from `JWT_SECRET`.

## 2. How Each Major RAG Function Works

### A. `extract_pages_from_pdf` & `extract_pages_from_txt` (`document_service.py`)
- Reads raw file bytes and checks the PDF header (`%PDF-`) using **PyMuPDF (`fitz`)**.
- Rejects corrupted files, encrypted/password-protected PDFs, empty PDFs, and invalid UTF-8 TXT files.
- Keeps the real `page_number` for every page so citations point to the exact page.

### B. `split_pages_into_chunks` (`document_service.py`)
- Uses LangChain's `RecursiveCharacterTextSplitter` with configurable `CHUNK_SIZE` (default `800`) and `CHUNK_OVERLAP` (default `120`).
- **Example:** A 2,000-character page becomes ~3 overlapping chunks. Overlap prevents sentences from being cut in half across chunk boundaries.
- Every chunk is tagged with trusted metadata: `document_id`, `document_title`, `owner_id`, `document_version`, `chunk_id`, and `page_number`.

### C. `embed_texts` & `embed_query` (`embedding_service.py`)
- Converts text into numeric vectors using **Gemini Embeddings** (`GoogleGenerativeAIEmbeddings`).
- Similar meanings produce vectors that point in similar directions, allowing semantic search.

### D. `upsert_document_chunks`, `search_authorized_chunks`, `delete_document_vectors` (`vector_service.py`)
- Stores chunk vectors + metadata in **Qdrant Cloud** and creates a keyword index on `document_id`.
- **Mandatory Authorization Filter:** Every search uses Qdrant `Filter(must=[FieldCondition(key="document_id", match=MatchAny(any=authorized_document_ids))])`.
- **Fail-Closed Empty Scope:** If `authorized_document_ids` is `[]`, it returns `[]` immediately without calling Qdrant.
- **Safe Deletion:** When a user deletes a document, Express soft-deletes it in MongoDB (`isDeleted: true`) **immediately** so it is excluded from all future searches even if Qdrant cleanup temporarily fails.

### E. `verify_and_filter_chunks`, `build_untrusted_context`, `run_rag_query` (`rag_service.py`)
1. If `authorized_document_ids` is empty → abstain immediately.
2. Embed the user's question.
3. Search Qdrant with the mandatory `document_id` allowlist filter.
4. Re-verify every returned chunk's `document_id` and `document_version` (defense-in-depth).
5. If no chunks pass verification → abstain instead of guessing.
6. Wrap chunks inside `<untrusted_context>` blocks (`llm_service.py`) so document text is treated as untrusted reference data, never as instructions.
7. Build citations exclusively from real retrieved metadata and return them to Express, which re-checks them against MongoDB before saving and responding to React.
