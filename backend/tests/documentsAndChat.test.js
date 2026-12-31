import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import argon2 from "argon2";
import { MongoMemoryServer } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.PORT = "5002";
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

async function createAndLoginUser(email, role = "user") {
  const password = "StrongPassword123!";
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const user = await User.create({
    name: email.split("@")[0],
    email,
    passwordHash,
    role,
    department: "general",
    isActive: true,
  });

  const loginRes = await request(app).post("/api/auth/login").send({ email, password });
  const cookies = loginRes.headers["set-cookie"];
  const csrfToken = extractCookie(cookies, "ragshield_csrf_token");
  return { user, cookies, csrfToken };
}

describe("RAGShield Phase 4 — Documents, Authorization & Chat APIs", () => {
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
        chunks_created: 2,
        message: "ok",
      })),
      queryRag: vi.fn(async ({ authorizedDocumentIds }) => ({
        status: "ok",
        answer: "Grounded answer from authorized docs.",
        citations: authorizedDocumentIds.map((id) => ({
          document_id: id,
          document_title: "Doc",
          page_number: 1,
          snippet: "Safe snippet",
        })),
        security_warnings: [],
      })),
      deleteDocument: vi.fn(async () => ({
        status: "deleted",
        vectors_deleted: 2,
      })),
    };
  });

  it("uploads a valid TXT document, validates content, and stores it outside public dirs", async () => {
    const alice = await createAndLoginUser("alice@example.com");

    const res = await request(app)
      .post("/api/documents/upload")
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken)
      .field("title", "AI Safety Policy")
      .field("classification", "internal")
      .attach("file", Buffer.from("RAGShield enforces strict access controls."), {
        filename: "../../evil-name.txt",
        contentType: "text/plain",
      });

    expect(res.status).toBe(201);
    expect(res.body.document.title).toBe("AI Safety Policy");
    expect(res.body.document.processingStatus).toBe("completed");
    expect(res.body.document.securityStatus).toBe("approved");
    expect(res.body.document.storagePath).toBeUndefined();

    // Verify stored filename is server-controlled UUID, not "../../evil-name.txt"
    const stored = await Document.findById(res.body.document.id).select("+storagePath");
    expect(stored.storagePath).not.toContain("evil-name");
  });

  it("rejects fake PDF files with invalid magic bytes and disallowed extensions", async () => {
    const alice = await createAndLoginUser("alice@example.com");

    const fakePdf = await request(app)
      .post("/api/documents/upload")
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken)
      .field("title", "Fake PDF")
      .attach("file", Buffer.from("NOT_A_REAL_PDF"), {
        filename: "fake.pdf",
        contentType: "application/pdf",
      });
    expect(fakePdf.status).toBe(400);
    expect(fakePdf.body.code).toBe("INVALID_PDF_CONTENT");

    const exeFile = await request(app)
      .post("/api/documents/upload")
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken)
      .attach("file", Buffer.from("MZ"), {
        filename: "malware.exe",
        contentType: "application/octet-stream",
      });
    expect(exeFile.status).toBe(400);
    expect(exeFile.body.code).toBe("INVALID_FILE_TYPE");
  });

  it("enforces ownership access control on documents and strips unauthorized citations", async () => {
    const alice = await createAndLoginUser("alice@example.com");
    const bob = await createAndLoginUser("bob@example.com");

    // Alice uploads a private document
    const uploadRes = await request(app)
      .post("/api/documents/upload")
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken)
      .field("title", "Alice Private Notes")
      .field("classification", "private")
      .attach("file", Buffer.from("Secret quarterly review notes."), {
        filename: "notes.txt",
        contentType: "text/plain",
      });
    const docId = uploadRes.body.document.id;

    // Bob cannot view or delete Alice's document
    const bobGet = await request(app)
      .get(`/api/documents/${docId}`)
      .set("Cookie", bob.cookies);
    expect(bobGet.status).toBe(403);

    const bobDelete = await request(app)
      .delete(`/api/documents/${docId}`)
      .set("Cookie", bob.cookies)
      .set("X-CSRF-Token", bob.csrfToken);
    expect(bobDelete.status).toBe(403);

    // Even if a buggy AI service returns Alice's docId to Bob, Express MUST strip it
    app.locals.aiService.queryRag.mockResolvedValueOnce({
      status: "ok",
      answer: "Attempted leak",
      citations: [
        { document_id: docId, document_title: "Alice Private Notes", page_number: 1, snippet: "leaked" },
      ],
      security_warnings: [],
    });

    const bobChat = await request(app)
      .post("/api/chat")
      .set("Cookie", bob.cookies)
      .set("X-CSRF-Token", bob.csrfToken)
      .send({ question: "Show me private notes" });

    expect(bobChat.status).toBe(200);
    expect(bobChat.body.citations).toEqual([]);
    expect(app.locals.aiService.queryRag).toHaveBeenCalledWith(
      expect.objectContaining({ authorizedDocumentIds: [] })
    );

    const criticalEvents = await SecurityEvent.find({ severity: "critical" });
    expect(criticalEvents.length).toBe(1);
  });

  it("enforces conversation ownership and excludes deleted docs even when vector cleanup fails", async () => {
    const alice = await createAndLoginUser("alice@example.com");
    const bob = await createAndLoginUser("bob@example.com");

    // Upload doc for Alice
    const uploadRes = await request(app)
      .post("/api/documents/upload")
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken)
      .field("title", "Temp Policy")
      .attach("file", Buffer.from("Temporary policy text."), {
        filename: "temp.txt",
        contentType: "text/plain",
      });
    const docId = uploadRes.body.document.id;

    // Alice starts a chat
    const chatRes = await request(app)
      .post("/api/chat")
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ question: "Summarize temp policy" });
    expect(chatRes.status).toBe(200);
    const convId = chatRes.body.conversationId;

    // Bob cannot view or delete Alice's conversation
    const bobConvGet = await request(app)
      .get(`/api/conversations/${convId}`)
      .set("Cookie", bob.cookies);
    expect(bobConvGet.status).toBe(403);

    const bobConvDel = await request(app)
      .delete(`/api/conversations/${convId}`)
      .set("Cookie", bob.cookies)
      .set("X-CSRF-Token", bob.csrfToken);
    expect(bobConvDel.status).toBe(403);

    // Simulate Qdrant vector cleanup failure during delete
    app.locals.aiService.deleteDocument.mockRejectedValueOnce(new Error("Qdrant down"));

    const delRes = await request(app)
      .delete(`/api/documents/${docId}`)
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken);
    expect(delRes.status).toBe(200);
    expect(delRes.body.vectorCleanupStatus).toBe("pending_cleanup");

    // Deleted document must IMMEDIATELY be excluded from subsequent chat authorization scope
    app.locals.aiService.queryRag.mockClear();
    await request(app)
      .post("/api/chat")
      .set("Cookie", alice.cookies)
      .set("X-CSRF-Token", alice.csrfToken)
      .send({ question: "Ask again", conversationId: convId });

    expect(app.locals.aiService.queryRag).toHaveBeenCalledWith(
      expect.objectContaining({ authorizedDocumentIds: [] })
    );
  });
});
