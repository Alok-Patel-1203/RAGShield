import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import argon2 from "argon2";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.PORT = "5004";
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
const { Document } = await import("../src/models/Document.js");
const { Conversation } = await import("../src/models/Conversation.js");
const { Message } = await import("../src/models/Message.js");
const { SecurityEvent } = await import("../src/models/SecurityEvent.js");

let mongoServer;
let app;

function extractCookie(setCookieHeaders, name) {
  const header = (setCookieHeaders || []).find((c) => c.startsWith(`${name}=`));
  if (!header) return null;
  return header.split(";")[0].slice(name.length + 1);
}

async function createAndLoginUser(email, { role = "user", department = "general" } = {}) {
  const password = "StrongPassword123!";
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await User.create({
    name: email.split("@")[0],
    email,
    passwordHash,
    role,
    department,
    isActive: true,
  });

  const loginRes = await request(app).post("/api/auth/login").send({ email, password });
  const cookies = loginRes.headers["set-cookie"];
  const csrfToken = extractCookie(cookies, "ragshield_csrf_token");
  return { user, cookies, csrfToken };
}

describe("RAGShield Phase 6 — Permissions, Classifications & Consistency", () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    app = createApp();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) await mongoServer.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Document.deleteMany({}),
      Conversation.deleteMany({}),
      Message.deleteMany({}),
      SecurityEvent.deleteMany({}),
    ]);

    app.locals.aiService = {
      processDocument: vi.fn(async () => ({
        status: "completed",
        security_status: "approved",
        pages_extracted: 1,
        chunks_created: 1,
        privacy_decision: {
          pii_detected: true,
          entity_counts: { EMAIL_ADDRESS: 1 },
          total_entities_redacted: 1,
          sanitized_summary: "Redacted 1 PII item(s): EMAIL_ADDRESS=1",
        },
        message: "ok",
      })),
      queryRag: vi.fn(async ({ authorizedDocumentIds }) => ({
        status: "ok",
        answer: "Safe response",
        citations: authorizedDocumentIds.map((id) => ({
          document_id: id,
          document_title: "Authorized Doc",
          document_version: 1,
          page_number: 1,
          snippet: "Safe snippet",
        })),
        security_warnings: [],
      })),
      deleteDocument: vi.fn(async () => ({ status: "deleted", vectors_deleted: 1 })),
    };
  });

  it("enforces public, department, and private access — admin does NOT bypass private docs", async () => {
    const engAlice = await createAndLoginUser("alice@example.com", { department: "engineering" });
    const engBob = await createAndLoginUser("bob@example.com", { department: "engineering" });
    const compCara = await createAndLoginUser("cara@example.com", { department: "compliance" });
    const admin = await createAndLoginUser("admin@example.com", {
      role: "admin",
      department: "security",
    });

    // Public doc -> all authenticated users can access
    const pub = await request(app)
      .post("/api/documents/upload")
      .set("Cookie", engAlice.cookies)
      .set("X-CSRF-Token", engAlice.csrfToken)
      .field("title", "Company Holiday List")
      .field("classification", "public")
      .attach("file", Buffer.from("Public holiday dates."), {
        filename: "public.txt",
        contentType: "text/plain",
      });
    const pubId = pub.body.document.id;

    // Department doc -> engineering only
    const dept = await request(app)
      .post("/api/documents/upload")
      .set("Cookie", engAlice.cookies)
      .set("X-CSRF-Token", engAlice.csrfToken)
      .field("title", "Engineering Runbook")
      .field("classification", "department")
      .attach("file", Buffer.from("Engineering procedures."), {
        filename: "dept.txt",
        contentType: "text/plain",
      });
    const deptId = dept.body.document.id;

    // Private doc -> owner (or allowlist) ONLY; NOT even admin!
    const priv = await request(app)
      .post("/api/documents/upload")
      .set("Cookie", engAlice.cookies)
      .set("X-CSRF-Token", engAlice.csrfToken)
      .field("title", "Private HR Record")
      .field("classification", "private")
      .attach("file", Buffer.from("Confidential personal note."), {
        filename: "priv.txt",
        contentType: "text/plain",
      });
    const privId = priv.body.document.id;

    // Cross-department checks
    expect((await request(app).get(`/api/documents/${pubId}`).set("Cookie", compCara.cookies)).status).toBe(200);
    expect((await request(app).get(`/api/documents/${deptId}`).set("Cookie", engBob.cookies)).status).toBe(200);
    expect((await request(app).get(`/api/documents/${deptId}`).set("Cookie", compCara.cookies)).status).toBe(403);
    expect((await request(app).get(`/api/documents/${deptId}/download`).set("Cookie", compCara.cookies)).status).toBe(403);
    expect((await request(app).get(`/api/documents/${deptId}/security-report`).set("Cookie", compCara.cookies)).status).toBe(403);

    // Admin CANNOT read or download Alice's private doc
    expect((await request(app).get(`/api/documents/${privId}`).set("Cookie", admin.cookies)).status).toBe(403);
    expect((await request(app).get(`/api/documents/${privId}/download`).set("Cookie", admin.cookies)).status).toBe(403);
    expect((await request(app).get(`/api/documents/${privId}/security-report`).set("Cookie", admin.cookies)).status).toBe(403);

    // Alice grants Bob explicit access to her private doc
    const grant = await request(app)
      .patch(`/api/documents/${privId}/permissions`)
      .set("Cookie", engAlice.cookies)
      .set("X-CSRF-Token", engAlice.csrfToken)
      .send({ allowedUsers: [engBob.user._id.toString()] });
    expect(grant.status).toBe(200);
    expect((await request(app).get(`/api/documents/${privId}`).set("Cookie", engBob.cookies)).status).toBe(200);
    expect((await request(app).get(`/api/documents/${privId}`).set("Cookie", compCara.cookies)).status).toBe(403);
  });

  it("discards RAG answer when permissions are revoked concurrently or version is stale", async () => {
    const alice = await createAndLoginUser("alice@example.com", { department: "engineering" });
    const bob = await createAndLoginUser("bob@example.com", { department: "engineering" });

    const upload = await request(app)
      .post("/api/documents/upload")
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken)
      .field("title", "Shared Design Doc")
      .field("classification", "department")
      .attach("file", Buffer.from("Architecture overview."), {
        filename: "design.txt",
        contentType: "text/plain",
      });
    const docId = upload.body.document.id;

    // Simulate Alice changing classification to private DURING Bob's retrieval
    app.locals.aiService.queryRag.mockImplementationOnce(async () => {
      await Document.findByIdAndUpdate(docId, { classification: "private", allowedUsers: [] });
      return {
        status: "ok",
        answer: "Should be discarded because permission was revoked!",
        citations: [
          { document_id: docId, document_title: "Shared Design Doc", document_version: 1, page_number: 1, snippet: "secret" },
        ],
        security_warnings: [],
      };
    });

    const bobChat = await request(app)
      .post("/api/chat")
      .set("Cookie", bob.cookies)
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ question: "Tell me about architecture" });

    expect(bobChat.status).toBe(200);
    expect(bobChat.body.status).toBe("abstained");
    expect(bobChat.body.citations).toEqual([]);
    expect(bobChat.body.answer).not.toContain("Should be discarded");
  });

  it("filters revoked citations from historical conversations", async () => {
    const alice = await createAndLoginUser("alice@example.com", { department: "engineering" });

    const upload = await request(app)
      .post("/api/documents/upload")
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken)
      .field("title", "Old Policy")
      .field("classification", "private")
      .attach("file", Buffer.from("Old policy content."), {
        filename: "old.txt",
        contentType: "text/plain",
      });
    const docId = upload.body.document.id;

    const chatRes = await request(app)
      .post("/api/chat")
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ question: "Summarize old policy" });
    expect(chatRes.body.citations.length).toBe(1);
    const convId = chatRes.body.conversationId;

    // Delete the document
    await request(app)
      .delete(`/api/documents/${docId}`)
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken);

    // Historical conversation must no longer expose citation to deleted doc
    const history = await request(app)
      .get(`/api/conversations/${convId}`)
      .set("Cookie", alice.cookies);
    expect(history.status).toBe(200);
    const assistantMsg = history.body.messages.find((m) => m.role === "assistant");
    expect(assistantMsg.citations).toEqual([]);
  });
});
