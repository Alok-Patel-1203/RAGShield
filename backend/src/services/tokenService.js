import crypto from "crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

// Pin the signing algorithm explicitly so "alg: none" and key-confusion
// attacks are rejected.
const JWT_ALGORITHM = "HS256";

export function signAccessToken(user) {
  const jti = crypto.randomUUID();

  const token = jwt.sign(
    {
      sub: user._id.toString(),
      jti,
    },
    env.JWT_SECRET,
    {
      algorithm: JWT_ALGORITHM,
      expiresIn: env.JWT_EXPIRES_IN,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    }
  );

  return { token, jti };
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_SECRET, {
    algorithms: [JWT_ALGORITHM],
    issuer: env.JWT_ISSUER,
    audience: env.JWT_AUDIENCE,
  });
}

export function generateCsrfToken() {
  return crypto.randomBytes(32).toString("hex");
}

export function getAuthCookieOptions() {
  return {
    httpOnly: true, // Prevents JavaScript access (mitigates XSS token theft)
    secure: env.cookieSecure, // HTTPS-only in production
    sameSite: env.COOKIE_SAMESITE,
    path: "/",
  };
}

export function getCsrfCookieOptions() {
  return {
    // Readable by our frontend JS so it can echo it in X-CSRF-Token header
    // (double-submit cookie CSRF pattern).
    httpOnly: false,
    secure: env.cookieSecure,
    sameSite: env.COOKIE_SAMESITE,
    path: "/",
  };
}
