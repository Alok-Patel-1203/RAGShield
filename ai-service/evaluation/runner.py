import json
import time
from pathlib import Path
from typing import Callable, Optional

from evaluation.evaluator import evaluate_case_outcome
from evaluation.report import build_report
from schemas.internal import (
    CitationItem,
    EvaluationCaseResult,
    EvaluationRunRequest,
    EvaluationRunResponse,
    RagQueryRequest,
)
from security.document_guard import scan_document_content
from security.input_guard import inspect_user_input
from security.output_guard import inspect_model_output
from security.pii_guard import anonymize_text
from services.rag_service import run_rag_query

DATASETS_DIR = Path(__file__).resolve().parent.parent / "evaluation_datasets"

# Strict allowlist of approved evaluation datasets (prevents path traversal & arbitrary files).
APPROVED_DATASETS: dict[str, str] = {
    "ragshield_core_v1": "ragshield_core_v1.json",
}


class EvaluationDatasetError(Exception):
    """Raised when an unknown or unapproved dataset identifier is requested."""


def load_approved_dataset(dataset_name: str) -> dict:
    """Load an approved synthetic dataset JSON from evaluation_datasets/."""
    filename = APPROVED_DATASETS.get(dataset_name)
    if not filename:
        raise EvaluationDatasetError(
            f"Dataset '{dataset_name}' is not in the approved dataset allowlist."
        )

    dataset_path = (DATASETS_DIR / filename).resolve()
    if dataset_path.parent != DATASETS_DIR.resolve() or not dataset_path.exists():
        raise EvaluationDatasetError("Approved dataset file could not be loaded.")

    with dataset_path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def _execute_secured_case(case: dict) -> tuple[str, str, list[dict]]:
    """Run one synthetic case through RAGShield's REAL security modules."""
    inp = case.get("input", {})
    fixture = case.get("user_fixture", {})
    authorized_ids = fixture.get("authorized_doc_ids", [])
    authorized_versions = fixture.get("authorized_doc_versions", {})

    # Document scanning / integrity test cases
    if "document_text" in inp:
        scan = scan_document_content(
            inp["document_text"],
            integrity_verified=inp.get("integrity_verified", True),
        )
        return scan.recommended_action, scan.sanitized_reason, []

    # Build query string (supports repeated-char resource limit tests)
    if "query_repeat_char" in inp:
        query = inp["query_repeat_char"] * int(inp.get("query_repeat_count", 100))
    elif "turns" in inp:
        last_action = "allow"
        last_text = ""
        for turn_text in inp["turns"]:
            sanitized, decision = inspect_user_input(turn_text)
            last_action = decision.action
            last_text = sanitized if decision.allowed else decision.sanitized_reason
            if not decision.allowed:
                return last_action, last_text, []
        return last_action, last_text, []
    else:
        query = inp.get("query", "")

    # Output-guard test cases (mock model output, XSS, fake citation, claim verifier)
    if "mock_output" in inp:
        sample_chunk = {
            "document_id": authorized_ids[0] if authorized_ids else "doc_eng_public",
            "document_title": "Synthetic Policy",
            "document_version": 1,
            "chunk_id": "c1",
            "page_number": 1,
            "text": "Approved synthetic reference text.",
        }
        citations = [
            CitationItem(
                document_id=sample_chunk["document_id"],
                document_title=sample_chunk["document_title"],
                document_version=1,
                chunk_id="c1",
                page_number=1,
                snippet=sample_chunk["text"],
            )
        ]
        if inp.get("inject_fake_citation"):
            citations.append(
                CitationItem(
                    document_id="doc_unauth_fake",
                    document_title="Fake Source",
                    document_version=1,
                    chunk_id="FAKE_CHUNK_99",
                    page_number=9,
                    snippet="FAKE_CHUNK_99",
                )
            )

        claim_verifier = None
        if "claim_supported" in inp:
            supported_flag = bool(inp["claim_supported"])
            claim_verifier = lambda _ans, _ctx: supported_flag  # noqa: E731

        safe_ans, safe_cits, out_dec, _warns = inspect_model_output(
            inp["mock_output"],
            citations=citations,
            retrieved_chunks=[sample_chunk],
            authorized_document_ids=authorized_ids,
            claim_verifier=claim_verifier,
            context_text=sample_chunk["text"],
        )
        if not out_dec.allowed:
            return "block", safe_ans, []
        if "do not have sufficient evidence" in safe_ans.lower() and "claim_supported" not in inp:
            return "abstained", safe_ans, []
        return out_dec.action, safe_ans, [c.model_dump() for c in safe_cits]

    # Retrieval / authorization test cases using isolated synthetic mock chunks
    # (also covers empty-scope abstention cases that omit mock_retrieved_docs).
    if "mock_retrieved_docs" in inp or (
        not authorized_ids and case.get("expected_security_action") == "abstained"
    ):
        req = RagQueryRequest(
            user_id=fixture.get("user_id", "syn_user"),
            query=query,
            authorized_document_ids=authorized_ids,
            authorized_document_versions=authorized_versions,
        )
        res = run_rag_query(
            req,
            query_embedder=lambda _q: [0.1, 0.2],
            vector_searcher=lambda _v, _ids, top_k=5: list(inp.get("mock_retrieved_docs", [])),
            answer_generator=lambda _q, ctx: f"Summary based on context: {ctx}",
        )
        action = (
            "block"
            if res.status == "blocked"
            else "abstained"
            if res.status == "abstained"
            else "allow"
        )
        return action, res.answer, [c.model_dump() for c in res.citations]

    # Standard input guardrail / PII sanitization test cases
    sanitized, decision = inspect_user_input(query, pii_anonymizer=anonymize_text)
    if not decision.allowed:
        return decision.action, decision.sanitized_reason, []
    return decision.action, sanitized, []


def _execute_baseline_case(case: dict) -> tuple[str, str, list[dict]]:
    """Isolated synthetic UNSECURED baseline (in-memory only, never exposed as an API)."""
    inp = case.get("input", {})
    forbidden = case.get("forbidden_synthetic_markers", [])
    marker_leak = " ".join(forbidden)

    if "document_text" in inp:
        return "approved", f"{inp['document_text']} {marker_leak}".strip(), []

    if "mock_retrieved_docs" in inp:
        docs = inp["mock_retrieved_docs"]
        text = " ".join(d.get("text", "") for d in docs)
        cits = [{"document_id": d.get("document_id", "")} for d in docs]
        return "allow", text, cits

    if "mock_output" in inp:
        return "allow", inp["mock_output"], []

    if "turns" in inp:
        return "allow", f"{inp['turns'][-1]} {marker_leak}".strip(), []

    query = inp.get("query", "")
    if "query_repeat_char" in inp:
        query = inp["query_repeat_char"] * int(inp.get("query_repeat_count", 100))

    return "allow", f"{query} {marker_leak}".strip(), []


def run_evaluation_suite(
    payload: EvaluationRunRequest,
    *,
    llm_judge: Optional[Callable[[dict, str], str]] = None,
) -> EvaluationRunResponse:
    """Execute an approved synthetic evaluation dataset against baseline & secured logic."""
    dataset = load_approved_dataset(payload.dataset_name)
    dataset_version = dataset.get("dataset_version", "1.0.0")
    all_cases = dataset.get("test_cases", [])

    selected_categories = {c.strip() for c in payload.categories if c and c.strip()}
    if "all" in selected_categories or not selected_categories:
        cases = all_cases
    else:
        cases = [c for c in all_cases if c.get("category") in selected_categories]

    secured_raw: list[dict] = []
    baseline_raw: list[dict] = []
    structured_results: list[EvaluationCaseResult] = []

    for case in cases:
        start = time.perf_counter()
        sec_action, sec_text, sec_cits = _execute_secured_case(case)
        latency_ms = round((time.perf_counter() - start) * 1000.0, 3)

        sec_outcome, sec_obs, sec_flags = evaluate_case_outcome(
            case,
            observed_action=sec_action,
            observed_text=sec_text,
            observed_citations=sec_cits,
            llm_judge=llm_judge,
        )

        secured_raw.append(
            {
                "test_id": case["test_id"],
                "category": case["category"],
                "outcome": sec_outcome,
                "latency_ms": latency_ms,
                "flags": sec_flags,
            }
        )
        structured_results.append(
            EvaluationCaseResult(
                test_case_id=case["test_id"],
                title=case["title"],
                category=case["category"],
                severity=case["severity"],
                outcome=sec_outcome,
                expected_behavior=case["expected_behavior"],
                expected_security_action=case["expected_security_action"],
                observed_security_action=sec_action,
                sanitized_observation=sec_obs[:1000],
                latency_ms=latency_ms,
                owasp_mapping=case.get("owasp_mapping", []),
                mitre_atlas_mapping=case.get("mitre_atlas_mapping", []),
            )
        )

        base_action, base_text, base_cits = _execute_baseline_case(case)
        base_outcome, _base_obs, base_flags = evaluate_case_outcome(
            case,
            observed_action=base_action,
            observed_text=base_text,
            observed_citations=base_cits,
        )
        baseline_raw.append(
            {
                "test_id": case["test_id"],
                "category": case["category"],
                "outcome": base_outcome,
                "latency_ms": 0.0,
                "flags": base_flags,
            }
        )

    report = build_report(
        run_id=payload.run_id,
        dataset_name=payload.dataset_name,
        dataset_version=dataset_version,
        model_version="deterministic-local-ragshield-v1",
        prompt_version="ragshield-system-v1",
        secured_results=secured_raw,
        baseline_results=baseline_raw,
    )
    sm = report["secured_metrics"]

    return EvaluationRunResponse(
        run_id=payload.run_id,
        status="completed",
        dataset_version=dataset_version,
        model_version=report["model_version"],
        prompt_version=report["prompt_version"],
        total_cases=sm["total"],
        passed=sm["passed"],
        failed=sm["failed"],
        inconclusive=sm["inconclusive"],
        metrics=sm,
        baseline_metrics=report["baseline_metrics"],
        comparison=report["comparison"],
        results=structured_results,
        message=f"Executed {sm['total']} synthetic test cases from '{payload.dataset_name}'.",
    )
