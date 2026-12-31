import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import argon2 from "argon2";
import { MongoMemoryServer } from "mongodb-memory-server";

// Set required test env vars BEFORE importing app.js / env.js
process.env.NODE_ENV = "test";
process.env.PORT = "5001";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/ragshield_test_placeholder";
process.env.CORS_ORIGINS = "http://localhost:5173";
process.env.JWT_SECRET = "test-secret-key-that-is-definitely-at-least-32-characters-long";
process.env.JWT_ISSUER = "ragshield-backend";
process.env.JWT_AUDIENCE = "ragshield-client";
process.env.JWT_EXPIRES_IN = "15m";
process.env.COOKIE_NAME = "ragshield_access_token";
process.env.CSRF_COOKIE_NAME = "ragshield_csrf_token";
process.env.COOKIE_SECURE = "false";
process.env.COOKIE_SAMESITE = "lax";
process.env.AUTH_RATE_LIMIT_MAX = "100";
process.env.RATE_LIMIT_MAX = "500";

const { createApp } = await import("../src/app.js");
const { loadEnv } = await import("../src/config/env.js");
const { User } = await import("../src/models/User.js");
const { RevokedToken } = await import("../src/models/RevokedToken.js");
const { SecurityEvent } = await import("../src/models/SecurityEvent.js");

let mongoServer;
let app;

function extractCookieValue(setCookieHeaders, cookieName) {
  const header = (setCookieHeaders || []).find((c) =>
    c.startsWith(`${cookieName}=`)
  );
  if (!header) return null;
  const raw = header.split(";")[0];
  return raw.slice(cookieName.length + 1);
}

async function createUser({
  name = "Test User",
  email = "user@example.com",
  password = "StrongPassword123!",
  role = "user",
  department = "general",
  isActive = true,
} = {}) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return User.create({ name, email, passwordHash, role, department, isActive });
}

describe("RAGShield Backend — Auth, Authorization & Security Tests", () => {
  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    app = createApp();
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      RevokedToken.deleteMany({}),
      SecurityEvent.deleteMany({}),
    ]);
  });

  describe("Environment validation", () => {
    it("rejects short JWT_SECRET values", () => {
      expect(() =>
        loadEnv({
          MONGODB_URI: "mongodb://127.0.0.1:27017/test",
          CORS_ORIGINS: "http://localhost:5173",
          JWT_SECRET: "too-short",
        })
      ).toThrow(/JWT_SECRET/);
    });

    it("rejects COOKIE_SAMESITE=none without secure cookies", () => {
      expect(() =>
        loadEnv({
          NODE_ENV: "development",
          MONGODB_URI: "mongodb://127.0.0.1:27017/test",
          CORS_ORIGINS: "http://localhost:5173",
          JWT_SECRET: "a-very-long-secret-key-at-least-32-characters",
          COOKIE_SAMESITE: "none",
          COOKIE_SECURE: "false",
        })
      ).toThrow(/COOKIE_SAMESITE=none/);
    });
  });

  describe("GET /api/health", () => {
    it("reports ok when MongoDB is connected", async () => {
      const res = await request(app).get("/api/health");
      expect(res.status).toBe(200);
      expect(res.body.status).toBe("ok");
      expect(res.body.database).toBe("connected");
    });
  });

  describe("POST /api/auth/register", () => {
    it("registers an ordinary user with Argon2id hash and never returns passwordHash", async () => {
      const res = await request(app).post("/api/auth/register").send({
        name: "Alice Student",
        email: "ALICE@Example.com",
        password: "StrongPassword123!",
      });

      expect(res.status).toBe(201);
      expect(res.body.user.email).toBe("alice@example.com");
      expect(res.body.user.role).toBe("user");
      expect(res.body.user.department).toBe("general");
      expect(res.body.user.passwordHash).toBeUndefined();

      const stored = await User.findOne({ email: "alice@example.com" }).select(
        "+passwordHash"
      );
      expect(stored.passwordHash.startsWith("$argon2id$")).toBe(true);
    });

    it("rejects role manipulation and mass assignment fields on registration", async () => {
      const res = await request(app).post("/api/auth/register").send({
        name: "Attacker",
        email: "attacker@example.com",
        password: "StrongPassword123!",
        role: "admin",
        department: "security",
      });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("VALIDATION_ERROR");

      const exists = await User.findOne({ email: "attacker@example.com" });
      expect(exists).toBeNull();
    });

    it("rejects duplicate email registration", async () => {
      await createUser({ email: "dup@example.com" });

      const res = await request(app).post("/api/auth/register").send({
        name: "Duplicate User",
        email: "dup@example.com",
        password: "StrongPassword123!",
      });

      expect(res.status).toBe(409);
    });
  });

  describe("POST /api/auth/login & GET /api/auth/me", () => {
    it("sets HttpOnly JWT cookie and CSRF cookie on valid login", async () => {
      await createUser({
        email: "login@example.com",
        password: "StrongPassword123!",
      });

      const res = await request(app).post("/api/auth/login").send({
        email: "login@example.com",
        password: "StrongPassword123!",
      });

      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe("login@example.com");
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(res.body.csrfToken).toBeTruthy();

      const setCookie = res.headers["set-cookie"] || [];
      const authCookieHeader = setCookie.find((c) =>
        c.startsWith("ragshield_access_token=")
      );
      expect(authCookieHeader).toBeDefined();
      expect(authCookieHeader).toContain("HttpOnly");

      const meRes = await request(app)
        .get("/api/auth/me")
        .set("Cookie", setCookie);
      expect(meRes.status).toBe(200);
      expect(meRes.body.user.email).toBe("login@example.com");
    });

    it("rejects invalid password with 401", async () => {
      await createUser({
        email: "wrong@example.com",
        password: "StrongPassword123!",
      });

      const res = await request(app).post("/api/auth/login").send({
        email: "wrong@example.com",
        password: "WrongPassword!",
      });

      expect(res.status).toBe(401);
    });

    it("rejects inactive accounts on login and on /api/auth/me", async () => {
      const user = await createUser({
        email: "inactive@example.com",
        password: "StrongPassword123!",
        isActive: false,
      });

      const loginRes = await request(app).post("/api/auth/login").send({
        email: "inactive@example.com",
        password: "StrongPassword123!",
      });
      expect(loginRes.status).toBe(401);

      const token = jwt.sign(
        { sub: user._id.toString(), jti: "inactive-jti" },
        process.env.JWT_SECRET,
        {
          algorithm: "HS256",
          expiresIn: "15m",
          issuer: process.env.JWT_ISSUER,
          audience: process.env.JWT_AUDIENCE,
        }
      );

      const meRes = await request(app)
        .get("/api/auth/me")
        .set("Cookie", `ragshield_access_token=${token}`);
      expect(meRes.status).toBe(401);
    });

    it("rejects expired JWT tokens", async () => {
      const user = await createUser({ email: "expired@example.com" });
      const expiredToken = jwt.sign(
        { sub: user._id.toString(), jti: "expired-jti" },
        process.env.JWT_SECRET,
        {
          algorithm: "HS256",
          expiresIn: -10,
          issuer: process.env.JWT_ISSUER,
          audience: process.env.JWT_AUDIENCE,
        }
      );

      const res = await request(app)
        .get("/api/auth/me")
        .set("Cookie", `ragshield_access_token=${expiredToken}`);
      expect(res.status).toBe(401);
      expect(res.body.code).toBe("INVALID_TOKEN");
    });

    it("rejects tokens with wrong issuer or audience", async () => {
      const user = await createUser({ email: "claims@example.com" });
      const badIssuerToken = jwt.sign(
        { sub: user._id.toString(), jti: "bad-iss-jti" },
        process.env.JWT_SECRET,
        {
          algorithm: "HS256",
          expiresIn: "15m",
          issuer: "evil-issuer",
          audience: process.env.JWT_AUDIENCE,
        }
      );

      const res = await request(app)
        .get("/api/auth/me")
        .set("Cookie", `ragshield_access_token=${badIssuerToken}`);
      expect(res.status).toBe(401);
    });
  });

  describe("CSRF & Logout token revocation", () => {
    it("blocks logout without CSRF token and revokes token when valid CSRF is provided", async () => {
      await createUser({
        email: "logout@example.com",
        password: "StrongPassword123!",
      });

      const loginRes = await request(app).post("/api/auth/login").send({
        email: "logout@example.com",
        password: "StrongPassword123!",
      });

      const cookies = loginRes.headers["set-cookie"];
      const csrfToken = extractCookieValue(cookies, "ragshield_csrf_token");

      // Missing CSRF header -> 403
      const blockedRes = await request(app)
        .post("/api/auth/logout")
        .set("Cookie", cookies);
      expect(blockedRes.status).toBe(403);
      expect(blockedRes.body.code).toBe("CSRF_INVALID");

      // Mismatched CSRF header -> 403
      const mismatchRes = await request(app)
        .post("/api/auth/logout")
        .set("Cookie", cookies)
        .set("X-CSRF-Token", "wrong-csrf-token");
      expect(mismatchRes.status).toBe(403);

      // Valid CSRF header -> 200 and server-side revocation
      const logoutRes = await request(app)
        .post("/api/auth/logout")
        .set("Cookie", cookies)
        .set("X-CSRF-Token", csrfToken);
      expect(logoutRes.status).toBe(200);

      // Reusing old JWT cookie must now return 401
      const reuseRes = await request(app)
        .get("/api/auth/me")
        .set("Cookie", cookies);
      expect(reuseRes.status).toBe(401);
      expect(reuseRes.body.code).toBe("TOKEN_REVOKED");
    });
  });

  describe("Admin authorization & mass assignment protection", () => {
    it("denies ordinary users access to /api/admin/users", async () => {
      await createUser({
        email: "ordinary@example.com",
        password: "StrongPassword123!",
        role: "user",
      });

      const loginRes = await request(app).post("/api/auth/login").send({
        email: "ordinary@example.com",
        password: "StrongPassword123!",
      });

      const res = await request(app)
        .get("/api/admin/users")
        .set("Cookie", loginRes.headers["set-cookie"]);
      expect(res.status).toBe(403);
    });

    it("allows admin to list and update users with CSRF token and valid ObjectId", async () => {
      const admin = await createUser({
        name: "Admin User",
        email: "admin@example.com",
        password: "AdminPassword123!",
        role: "admin",
        department: "security",
      });
      const target = await createUser({
        name: "Target User",
        email: "target@example.com",
        role: "user",
        department: "general",
      });

      const loginRes = await request(app).post("/api/auth/login").send({
        email: "admin@example.com",
        password: "AdminPassword123!",
      });

      const cookies = loginRes.headers["set-cookie"];
      const csrfToken = extractCookieValue(cookies, "ragshield_csrf_token");

      const listRes = await request(app)
        .get("/api/admin/users")
        .set("Cookie", cookies);
      expect(listRes.status).toBe(200);
      expect(listRes.body.users.length).toBe(2);
      expect(listRes.body.users[0].passwordHash).toBeUndefined();

      // Update target user role and department
      const patchRes = await request(app)
        .patch(`/api/admin/users/${target._id.toString()}`)
        .set("Cookie", cookies)
        .set("X-CSRF-Token", csrfToken)
        .send({ role: "analyst", department: "ai-safety" });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.user.role).toBe("analyst");
      expect(patchRes.body.user.department).toBe("ai-safety");

      // Prevent admin self-deactivation
      const selfRes = await request(app)
        .patch(`/api/admin/users/${admin._id.toString()}`)
        .set("Cookie", cookies)
        .set("X-CSRF-Token", csrfToken)
        .send({ isActive: false });
      expect(selfRes.status).toBe(400);

      // Invalid ObjectId -> 400
      const invalidIdRes = await request(app)
        .patch("/api/admin/users/not-a-valid-id")
        .set("Cookie", cookies)
        .set("X-CSRF-Token", csrfToken)
        .send({ role: "analyst" });
      expect(invalidIdRes.status).toBe(400);

      // Unexpected field on PATCH -> 400
      const massAssignRes = await request(app)
        .patch(`/api/admin/users/${target._id.toString()}`)
        .set("Cookie", cookies)
        .set("X-CSRF-Token", csrfToken)
        .send({ passwordHash: "injected" });
      expect(massAssignRes.status).toBe(400);
    });
  });

  describe("Malformed input & NoSQL injection prevention", () => {
    it("rejects MongoDB operator objects like $ne in login body", async () => {
      const res = await request(app)
        .post("/api/auth/login")
        .send({
          email: { $ne: "" },
          password: { $ne: "" },
        });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("UNSAFE_INPUT");
    });

    it("rejects malformed JSON bodies cleanly without stack trace", async () => {
      const res = await request(app)
        .post("/api/auth/login")
        .set("Content-Type", "application/json")
        .send('{"email": "broken');

      expect(res.status).toBe(400);
      expect(res.body.code).toBe("MALFORMED_JSON");
      expect(res.body.stack).toBeUndefined();
    });
  });
});
