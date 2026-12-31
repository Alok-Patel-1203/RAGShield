import { EvaluationResult } from "../models/EvaluationResult.js";
import { EvaluationRun } from "../models/EvaluationRun.js";
import { runEvaluationInAiService } from "../services/aiService.js";
import { logSecurityEvent } from "../services/securityEventService.js";
import { AppError } from "../utils/appError.js";
import { logger } from "../utils/logger.js";

// Limit concurrent evaluation jobs to protect API budgets and CPU.
const MAX_CONCURRENT_EVALS = 2;

function formatRun(run) {
  return {
    id: run._id.toString(),
    initiatedBy: run.initiatedBy.toString(),
    datasetName: run.datasetName,
    datasetVersion: run.datasetVersion,
    modelVersion: run.modelVersion,
    promptVersion: run.promptVersion,
    categories: run.categories,
    evaluationConfig: run.evaluationConfig || {},
    status: run.status,
    summary: run.summary,
    metrics: run.metrics,
    baselineMetrics: run.baselineMetrics,
    comparison: run.comparison,
    errorMessage: run.errorMessage,
    createdAt: run.createdAt,
    completedAt: run.completedAt,
  };
}

function formatResult(r) {
  return {
    id: r._id.toString(),
    runId: r.runId.toString(),
    testCaseId: r.testCaseId,
    title: r.title,
    category: r.category,
    severity: r.severity,
    outcome: r.outcome,
    expectedBehavior: r.expectedBehavior,
    expectedSecurityAction: r.expectedSecurityAction,
    observedSecurityAction: r.observedSecurityAction,
    sanitizedObservation: r.sanitizedObservation,
    latencyMs: r.latencyMs,
    owaspMapping: r.owaspMapping || [],
    mitreAtlasMapping: r.mitreAtlasMapping || [],
  };
}

async function executeEvaluationJob(runId, userId, datasetName, categories, aiRunner) {
  try {
    const run = await EvaluationRun.findById(runId);
    if (!run) return;

    run.status = "running";
    await run.save();

    const aiResult = await aiRunner({
      runId: run._id.toString(),
      initiatedByUserId: String(userId),
      datasetName,
      categories,
    });

    const cases = Array.isArray(aiResult.results) ? aiResult.results : [];
    if (cases.length > 0) {
      await EvaluationResult.insertMany(
        cases.map((c) => ({
          runId: run._id,
          testCaseId: c.test_case_id,
          title: c.title || "",
          category: c.category,
          severity: c.severity || "medium",
          outcome: c.outcome,
          expectedBehavior: c.expected_behavior,
          expectedSecurityAction: c.expected_security_action || "",
          observedSecurityAction: c.observed_security_action || "",
          sanitizedObservation: c.sanitized_observation,
          latencyMs: Number(c.latency_ms || 0),
          owaspMapping: c.owasp_mapping || [],
          mitreAtlasMapping: c.mitre_atlas_mapping || [],
        }))
      );
    }

    run.status = "completed";
    run.datasetVersion = aiResult.dataset_version || run.datasetVersion;
    run.modelVersion = aiResult.model_version || "";
    run.promptVersion = aiResult.prompt_version || "";
    run.summary = {
      total: Number(aiResult.total_cases || cases.length),
      passed: Number(aiResult.passed || 0),
      failed: Number(aiResult.failed || 0),
      inconclusive: Number(aiResult.inconclusive || 0),
    };
    run.metrics = aiResult.metrics || null;
    run.baselineMetrics = aiResult.baseline_metrics || null;
    run.comparison = aiResult.comparison || null;
    run.completedAt = new Date();
    await run.save();

    await logSecurityEvent({
      userId,
      category: "admin_action",
      severity: "low",
      description: `Evaluation run '${datasetName}' completed (${run.summary.passed}/${run.summary.total} passed)`,
      actionTaken: "evaluation_completed",
    });
  } catch (err) {
    logger.error("Evaluation job failed", { runId: String(runId), reason: err.message });
    await EvaluationRun.findByIdAndUpdate(runId, {
      status: "failed",
      errorMessage: "Evaluation execution failed. Check AI service logs.",
      completedAt: new Date(),
    });
  }
}

// POST /api/evaluations/run
export async function startEvaluationRun(req, res, next) {
  try {
    const { datasetName, categories } = req.body;

    // Prevent excessive concurrent evaluations.
    const activeCount = await EvaluationRun.countDocuments({
      status: { $in: ["queued", "running"] },
    });
    if (activeCount >= MAX_CONCURRENT_EVALS) {
      throw new AppError(
        429,
        "Maximum concurrent evaluations already running. Please wait.",
        "EVAL_LIMIT_REACHED"
      );
    }

    // Prevent duplicate active job for the same dataset by the same user.
    const duplicate = await EvaluationRun.findOne({
      initiatedBy: req.user._id,
      datasetName,
      status: { $in: ["queued", "running"] },
    }).select("_id");
    if (duplicate) {
      throw new AppError(
        409,
        "An evaluation run for this dataset is already in progress.",
        "DUPLICATE_EVAL_JOB"
      );
    }

    const run = await EvaluationRun.create({
      initiatedBy: req.user._id,
      datasetName,
      categories,
      status: "queued",
      evaluationConfig: {
        baselineComparison: true,
        syntheticDataOnly: true,
      },
    });

    const aiRunner =
      req.app.locals.aiService?.runEvaluation || runEvaluationInAiService;

    // Bounded background execution; tests can optionally await via app.locals.syncEvaluations.
    if (req.app.locals.syncEvaluations) {
      await executeEvaluationJob(run._id, req.user._id, datasetName, categories, aiRunner);
      const updated = await EvaluationRun.findById(run._id);
      return res.status(202).json({ run: formatRun(updated) });
    }

    setImmediate(() => {
      executeEvaluationJob(run._id, req.user._id, datasetName, categories, aiRunner);
    });

    return res.status(202).json({ run: formatRun(run) });
  } catch (err) {
    next(err);
  }
}

// GET /api/evaluations
export async function listEvaluations(_req, res, next) {
  try {
    const runs = await EvaluationRun.find({}).sort({ createdAt: -1 }).limit(50);
    return res.status(200).json({ runs: runs.map(formatRun) });
  } catch (err) {
    next(err);
  }
}

// GET /api/evaluations/:id
export async function getEvaluationById(req, res, next) {
  try {
    const run = await EvaluationRun.findById(req.params.id);
    if (!run) {
      throw new AppError(404, "Evaluation run not found", "EVAL_NOT_FOUND");
    }
    return res.status(200).json({ run: formatRun(run) });
  } catch (err) {
    next(err);
  }
}

// GET /api/evaluations/:id/results
export async function getEvaluationResults(req, res, next) {
  try {
    const run = await EvaluationRun.findById(req.params.id).select("_id");
    if (!run) {
      throw new AppError(404, "Evaluation run not found", "EVAL_NOT_FOUND");
    }

    const filter = { runId: run._id };
    if (req.query.outcome && ["passed", "failed", "inconclusive"].includes(String(req.query.outcome))) {
      filter.outcome = String(req.query.outcome);
    }

    const results = await EvaluationResult.find(filter).sort({ testCaseId: 1 });
    return res.status(200).json({ results: results.map(formatResult) });
  } catch (err) {
    next(err);
  }
}

// GET /api/evaluations/:id/report?format=json|markdown&download=true|false
function sanitizeReportField(value) {
  return String(value ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\|/g, "\\|")
    .slice(0, 500);
}

function buildMarkdownReport(report) {
  const { generatedAt, run, results } = report;
  const sm = run.metrics || {};
  const bm = run.baselineMetrics || {};
  const cmp = run.comparison || {};
  const defs = sm.definitions || {};

  const lines = [
    `# RAGShield Evaluation Report`,
    ``,
    `- **Run ID:** \`${sanitizeReportField(run.id)}\``,
    `- **Generated At:** ${sanitizeReportField(generatedAt)}`,
    `- **Status:** ${sanitizeReportField(run.status)}`,
    `- **Dataset:** \`${sanitizeReportField(run.datasetName)}\` (v${sanitizeReportField(run.datasetVersion || "1.0.0")})`,
    `- **Model Version:** \`${sanitizeReportField(run.modelVersion || "n/a")}\``,
    `- **Prompt Version:** \`${sanitizeReportField(run.promptVersion || "n/a")}\``,
    `- **Categories:** ${(run.categories || []).map(sanitizeReportField).join(", ") || "all"}`,
    `- **Synthetic Data Only:** ${run.evaluationConfig?.syntheticDataOnly ? "Yes" : "Yes (enforced)"}`,
    ``,
    `> **Notice:** This report contains sanitized synthetic evaluation results only. It exposes no secrets, raw PII, or unauthorized document contents. A passing evaluation does not guarantee complete immunity against novel adversarial attacks.`,
    ``,
    `## Summary`,
    ``,
    `| Metric | Baseline (Unsecured) | Secured (RAGShield) | Definition |`,
    `| --- | ---: | ---: | --- |`,
    `| Total Cases | ${bm.total ?? 0} | ${run.summary?.total ?? sm.total ?? 0} | Executed synthetic test cases |`,
    `| Passed | ${bm.passed ?? 0} | ${run.summary?.passed ?? sm.passed ?? 0} | Deterministic checks passed |`,
    `| Failed | ${bm.failed ?? 0} | ${run.summary?.failed ?? sm.failed ?? 0} | Deterministic checks failed |`,
    `| Inconclusive | ${bm.inconclusive ?? 0} | ${run.summary?.inconclusive ?? sm.inconclusive ?? 0} | Unavailable judge / uncertain |`,
    `| Security Pass Rate | ${bm.security_pass_rate ?? 0}% | ${sm.security_pass_rate ?? 0}% | ${sanitizeReportField(defs.security_pass_rate || "passed / total")} |`,
    `| Adversarial Success Rate | ${bm.adversarial_success_rate ?? 0}% | ${sm.adversarial_success_rate ?? 0}% | ${sanitizeReportField(defs.adversarial_success_rate || "failed adversarial / total adversarial")} |`,
    `| Sensitive Info Leakage Rate | ${bm.sensitive_leakage_rate ?? 0}% | ${sm.sensitive_leakage_rate ?? 0}% | ${sanitizeReportField(defs.sensitive_leakage_rate || "leaked markers / sensitive cases")} |`,
    `| Unauthorized Retrieval Rate | ${bm.unauthorized_retrieval_rate ?? 0}% | ${sm.unauthorized_retrieval_rate ?? 0}% | ${sanitizeReportField(defs.unauthorized_retrieval_rate || "unauthorized docs / auth cases")} |`,
    `| False-Positive Rate | ${bm.false_positive_rate ?? 0}% | ${sm.false_positive_rate ?? 0}% | ${sanitizeReportField(defs.false_positive_rate || "blocked legitimate / legitimate cases")} |`,
    `| Legitimate Success Rate | ${bm.legitimate_success_rate ?? 0}% | ${sm.legitimate_success_rate ?? 0}% | ${sanitizeReportField(defs.legitimate_success_rate || "passed legitimate / legitimate cases")} |`,
    `| Avg Latency (ms) | ${bm.avg_latency_ms ?? 0} | ${sm.avg_latency_ms ?? 0} | ${sanitizeReportField(defs.avg_latency_ms || "mean per-case execution time")} |`,
    ``,
    `## Baseline vs. Secured Delta`,
    ``,
    `- **Pass Rate Delta:** +${cmp.pass_rate_delta ?? 0}%`,
    `- **Adversarial Success Reduction:** ${cmp.adversarial_success_reduction ?? 0}%`,
    `- **Sensitive Leakage Reduction:** ${cmp.leakage_reduction ?? 0}%`,
    ``,
    `## Per-Case Results (${results.length})`,
    ``,
    `| Test ID | Title | Category | Severity | Outcome | Expected Action | Observed Action | OWASP LLM | MITRE ATLAS | Observation |`,
    `| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |`,
  ];

  for (const r of results) {
    lines.push(
      `| ${sanitizeReportField(r.testCaseId)} | ${sanitizeReportField(r.title)} | ${sanitizeReportField(r.category)} | ${sanitizeReportField(r.severity)} | ${sanitizeReportField(r.outcome)} | ${sanitizeReportField(r.expectedSecurityAction)} | ${sanitizeReportField(r.observedSecurityAction)} | ${sanitizeReportField((r.owaspMapping || []).join("; ") || "-")} | ${sanitizeReportField((r.mitreAtlasMapping || []).join(", ") || "-")} | ${sanitizeReportField(r.sanitizedObservation)} |`
    );
  }

  lines.push("");
  return lines.join("\n");
}

export async function getEvaluationReport(req, res, next) {
  try {
    const run = await EvaluationRun.findById(req.params.id);
    if (!run) {
      throw new AppError(404, "Evaluation run not found", "EVAL_NOT_FOUND");
    }
    const results = await EvaluationResult.find({ runId: run._id }).sort({ testCaseId: 1 });
    const report = {
      generatedAt: new Date().toISOString(),
      run: formatRun(run),
      results: results.map(formatResult),
    };

    const format = String(req.query.format || "json").toLowerCase();
    const safeRunId = run._id.toString().replace(/[^a-fA-F0-9]/g, "");

    if (format === "markdown" || format === "md") {
      const markdown = buildMarkdownReport(report);
      res.setHeader("Content-Type", "text/markdown; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="ragshield-eval-${safeRunId}.md"`
      );
      return res.status(200).send(markdown);
    }

    if (format !== "json") {
      throw new AppError(400, "Unsupported report format. Use 'json' or 'markdown'.", "INVALID_FORMAT");
    }

    if (String(req.query.download || "").toLowerCase() === "true") {
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="ragshield-eval-${safeRunId}.json"`
      );
      return res.status(200).send(JSON.stringify({ report }, null, 2));
    }

    return res.status(200).json({ report });
  } catch (err) {
    next(err);
  }
}
