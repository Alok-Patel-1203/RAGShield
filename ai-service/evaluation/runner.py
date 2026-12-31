from schemas.internal import EvaluationRunRequest, EvaluationRunResponse


def run_evaluation_placeholder(payload: EvaluationRunRequest) -> EvaluationRunResponse:
    """Placeholder for adversarial safety evaluations using synthetic data only."""
    return EvaluationRunResponse(
        run_id=payload.run_id,
        status="queued_placeholder",
        total_cases=0,
        passed=0,
        failed=0,
        inconclusive=0,
        message=f"Evaluation run '{payload.dataset_name}' validated. Execution engine will be added in a future phase.",
    )
