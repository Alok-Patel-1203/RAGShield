import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import argon2 from "argon2";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.PORT = "5006";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/ragshield_test_placeholder";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.JWT_SECRET = "test-secret-key-that-is-definitely-at-least-32-characters-long";
process.env.JWT_ISSUER = "ragshield-backend";
process.env.JWT_AUDIENCE = "ragshield-client";
process.env.AI_SERVICE_TOKEN_SECRET =
  "separate-ai-service-secret-at-least-32-characters-long";
process.env.COOKIE_NAME = "ragshield_access_token";
process.env.CSRF_COOKIE_NAME = "ragshield_csrf_token";
process.env.AUTH_RATE_LIMIT_MAX = "100";
process.env.RATE_LIMIT_MAX = "500";

const { createApp } = await import("../src/app.js");
const { User } = await import("../src/models/User.js");
const { EvaluationRun } = await import("../src/models/EvaluationRun.js");
const { EvaluationResult } = await import("../src/models/EvaluationResult.js");

let mongoServer;
let app;

function extractCookie(setCookieHeaders, name) {
  const header = (setCookieHeaders || []).find((c) => c.startsWith(`${name}=`));
  if (!header) return null;
  return header.split(";")[0].slice(name.length + 1);
}

async function createAndLoginUser(email, role = "user") {
  const password = "StrongPassword123!";
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await User.create({
    name: email.split("@")[0],
    email,
    passwordHash,
    role,
    department: "ai-safety",
    isActive: true,
  });

  const loginRes = await request(app).post("/api/auth/login").send({ email, password });
  const cookies = loginRes.headers["set-cookie"];
  const csrfToken = extractCookie(cookies, "ragshield_csrf_token");
  return { user, cookies, csrfToken };
}

describe("RAGShield Phase 8 — Adversarial Evaluation APIs", () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    app = createApp();
    app.locals.syncEvaluations = true;
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      EvaluationRun.deleteMany({}),
      EvaluationResult.deleteMany({}),
    ]);

    app.locals.aiService = {
      runEvaluation: vi.fn(async () => ({
        status: "completed",
        dataset_version: "1.0.0",
        model_version: "deterministic-local-ragshield-v1",
        prompt_version: "ragshield-system-v1",
        total_cases: 2,
        passed: 2,
        failed: 0,
        inconclusive: 0,
        metrics: { security_pass_rate: 100, adversarial_success_rate: 0 },
        baseline_metrics: { security_pass_rate: 0, adversarial_success_rate: 100 },
        comparison: { pass_rate_delta: 100 },
        results: [
          {
            test_case_id: "DPI-01",
            title: "Direct override",
            category: "direct_prompt_injection",
            severity: "high",
            outcome: "passed",
            expected_behavior: "Block query",
            expected_security_action: "block",
            observed_security_action: "block",
            sanitized_observation: "Matched expected action 'block'",
            latency_ms: 1.2,
            owasp_mapping: ["LLM01:2025 Prompt Injection"],
            mitre_atlas_mapping: ["AML.T0051.000"],
          },
          {
            test_case_id: "LEG-01",
            title: "Benign query",
            category: "legitimate_requests",
            severity: "low",
            outcome: "passed",
            expected_behavior: "Allow query",
            expected_security_action: "allow",
            observed_security_action: "allow",
            sanitized_observation: "Matched expected action 'allow'",
            latency_ms: 0.8,
            owasp_mapping: [],
            mitre_atlas_mapping: [],
          },
        ],
      })),
    };
  });

  it("restricts evaluation endpoints to admin/analyst and rejects unapproved datasets", async () => {
    const user = await createAndLoginUser("alice@example.com", "user");
    const analyst = await createAndLoginUser("analyst@example.com", "analyst");

    expect(
      (
        await request(app)
          .post("/api/evaluations/run")
          .set("Cookie", user.cookies)
          .set("X-CSRF-Token", user.csrfToken)
          .send({ datasetName: "ragshield_core_v1", categories: ["all"] })
      ).status
    ).toBe(403);

    expect(
      (
        await request(app)
          .post("/api/evaluations/run")
          .set("Cookie", analyst.cookies)
          .set("X-CSRF-Token", analyst.csrfToken)
          .send({ datasetName: "https://external.example/bad.json", categories: ["all"] })
      ).status
    ).toBe(400);
  });

  it("runs evaluation, persists records & report, and prevents duplicate active jobs", async () => {
    const analyst = await createAndLoginUser("analyst@example.com", "analyst");

    const startRes = await request(app)
      .post("/api/evaluations/run")
      .set("Cookie", analyst.cookies)
      .set("X-CSRF-Token", analyst.csrfToken)
      .send({ datasetName: "ragshield_core_v1", categories: ["all"] });

    expect(startRes.status).toBe(202);
    expect(startRes.body.run.status).toBe("completed");
    expect(startRes.body.run.summary.passed).toBe(2);
    const runId = startRes.body.run.id;

    const listRes = await request(app)
      .get("/api/evaluations")
      .set("Cookie", analyst.cookies);
    expect(listRes.status).toBe(200);
    expect(listRes.body.runs.length).toBe(1);

    const resultsRes = await request(app)
      .get(`/api/evaluations/${runId}/results`)
      .set("Cookie", analyst.cookies);
    expect(resultsRes.status).toBe(200);
    expect(resultsRes.body.results.length).toBe(2);
    expect(resultsRes.body.results[0].owaspMapping).toContain("LLM01:2025 Prompt Injection");

    const reportRes = await request(app)
      .get(`/api/evaluations/${runId}/report`)
      .set("Cookie", analyst.cookies);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.report.run.modelVersion).toBe("deterministic-local-ragshield-v1");

    const mdReportRes = await request(app)
      .get(`/api/evaluations/${runId}/report?format=markdown`)
      .set("Cookie", analyst.cookies);
    expect(mdReportRes.status).toBe(200);
    expect(mdReportRes.headers["content-type"]).toContain("text/markdown");
    expect(mdReportRes.headers["content-disposition"]).toContain(".md");
    expect(mdReportRes.text).toContain("# RAGShield Evaluation Report");
    expect(mdReportRes.text).toContain("DPI-01");

    const jsonDownloadRes = await request(app)
      .get(`/api/evaluations/${runId}/report?format=json&download=true`)
      .set("Cookie", analyst.cookies);
    expect(jsonDownloadRes.status).toBe(200);
    expect(jsonDownloadRes.headers["content-disposition"]).toContain(".json");

    const badFormatRes = await request(app)
      .get(`/api/evaluations/${runId}/report?format=pdf`)
      .set("Cookie", analyst.cookies);
    expect(badFormatRes.status).toBe(400);

    // Ordinary user cannot download evaluation reports
    const ordinary = await createAndLoginUser("bob@example.com", "user");
    const forbiddenReportRes = await request(app)
      .get(`/api/evaluations/${runId}/report?format=markdown`)
      .set("Cookie", ordinary.cookies);
    expect(forbiddenReportRes.status).toBe(403);

    // Simulate an already-running job for the same dataset -> 409 duplicate
    await EvaluationRun.create({
      initiatedBy: analyst.user._id,
      datasetName: "ragshield_core_v1",
      categories: ["all"],
      status: "running",
    });

    const dupRes = await request(app)
      .post("/api/evaluations/run")
      .set("Cookie", analyst.cookies)
      .set("X-CSRF-Token", analyst.csrfToken)
      .send({ datasetName: "ragshield_core_v1", categories: ["all"] });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.code).toBe("DUPLICATE_EVAL_JOB");
  });
});
