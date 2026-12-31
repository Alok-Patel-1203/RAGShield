import { describe, it, expect, vi } from "vitest";
import jwt from "jsonwebtoken";

process.env.NODE_ENV = "test";
process.env.PORT = "5001";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/ragshield_test_placeholder";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.JWT_SECRET = "user-auth-jwt-secret-that-is-at-least-32-characters-long";
process.env.AI_SERVICE_URL = "http://127.0.0.1:8000";
process.env.AI_SERVICE_TOKEN_SECRET =
  "separate-ai-service-secret-at-least-32-characters-long";
process.env.AI_SERVICE_TOKEN_ISSUER = "ragshield-backend";
process.env.AI_SERVICE_TOKEN_AUDIENCE = "ragshield-ai-service";
process.env.AI_SERVICE_TOKEN_TTL_SECONDS = "60";
process.env.AI_SERVICE_MAX_RETRIES = "2";

const { loadEnv } = await import("../src/config/env.js");
const {
  checkAiServiceHealth,
  computeRequestHash,
  deleteDocumentInAiService,
  queryRagInAiService,
  signServiceToken,
} = await import("../src/services/aiService.js");

describe("Express AI Service Client & Security Config", () => {
  it("rejects reusing JWT_SECRET as AI_SERVICE_TOKEN_SECRET", () => {
    const sharedSecret = "shared-secret-value-that-is-definitely-over-32-chars";
    expect(() =>
      loadEnv({
        MONGODB_URI: "mongodb://127.0.0.1:27017/test",
        CORS_ORIGINS: "http://localhost:5173",
        JWT_SECRET: sharedSecret,
        AI_SERVICE_TOKEN_SECRET: sharedSecret,
      })
    ).toThrow(/different from JWT_SECRET/);
  });

  it("requires https:// for non-loopback AI_SERVICE_URL in production", () => {
    expect(() =>
      loadEnv({
        NODE_ENV: "production",
        MONGODB_URI: "mongodb://127.0.0.1:27017/test",
        CORS_ORIGINS: "https://app.example.com",
        JWT_SECRET: "prod-user-secret-value-at-least-32-characters-long",
        AI_SERVICE_TOKEN_SECRET:
          "prod-ai-service-secret-at-least-32-characters-long",
        AI_SERVICE_URL: "http://ai-service.internal:8000",
      })
    ).toThrow(/https:\/\//);
  });

  it("signs short-lived HS256 service tokens bound to scope and req_hash", () => {
    const hash = computeRequestHash("POST", "/internal/rag/query", '{"a":1}');
    const token = signServiceToken({
      scope: "rag:query",
      reqHash: hash,
      userId: "user-123",
    });

    const decoded = jwt.verify(token, process.env.AI_SERVICE_TOKEN_SECRET, {
      algorithms: ["HS256"],
      issuer: "ragshield-backend",
      audience: "ragshield-ai-service",
    });

    expect(decoded.token_type).toBe("service");
    expect(decoded.scope).toBe("rag:query");
    expect(decoded.req_hash).toBe(hash);
    expect(decoded.user_id).toBe("user-123");
    expect(decoded.jti).toBeTruthy();
    expect(decoded.exp - decoded.iat).toBe(60);
  });

  it("retries idempotent GET /internal/health with a fresh jti per attempt", async () => {
    const seenJtis = [];
    const mockClient = {
      request: vi.fn(async (config) => {
        const token = config.headers.Authorization.replace("Bearer ", "");
        const decoded = jwt.decode(token);
        seenJtis.push(decoded.jti);
        if (seenJtis.length === 1) {
          const err = new Error("Service Unavailable");
          err.response = { status: 503 };
          throw err;
        }
        return { data: { status: "ok" } };
      }),
    };

    const result = await checkAiServiceHealth(mockClient);
    expect(result.status).toBe("ok");
    expect(mockClient.request).toHaveBeenCalledTimes(2);
    expect(seenJtis[0]).not.toBe(seenJtis[1]);
  });

  it("does NOT automatically retry non-idempotent POST operations", async () => {
    const mockClient = {
      request: vi.fn(async () => {
        const err = new Error("Service Unavailable");
        err.response = { status: 503 };
        throw err;
      }),
    };

    await expect(
      queryRagInAiService(
        {
          userId: "u1",
          query: "Test",
          authorizedDocumentIds: ["d1"],
        },
        mockClient
      )
    ).rejects.toMatchObject({ statusCode: 502 });

    expect(mockClient.request).toHaveBeenCalledTimes(1);

    mockClient.request.mockClear();
    await expect(
      deleteDocumentInAiService(
        {
          documentId: "d1",
          requestedByUserId: "u1",
        },
        mockClient
      )
    ).rejects.toMatchObject({ statusCode: 502 });

    expect(mockClient.request).toHaveBeenCalledTimes(1);
  });
});
