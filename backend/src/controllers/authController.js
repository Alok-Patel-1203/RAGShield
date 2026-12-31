import argon2 from "argon2";
import { User } from "../models/User.js";
import { RevokedToken } from "../models/RevokedToken.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/appError.js";
import {
  generateCsrfToken,
  getAuthCookieOptions,
  getCsrfCookieOptions,
  signAccessToken,
} from "../services/tokenService.js";
import { logSecurityEvent } from "../services/securityEventService.js";

// Explicitly pick safe fields for responses.
function formatUserResponse(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

// POST /api/auth/register
// Always creates a low-privilege ordinary user ("user" / "general").
export async function register(req, res, next) {
  try {
    const { name, email, password } = req.body;

    const existingUser = await User.findOne({ email }).select("_id");
    if (existingUser) {
      throw new AppError(409, "An account with this email already exists", "EMAIL_EXISTS");
    }

    // Hash password with Argon2id (recommended password hashing algorithm).
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
    });

    // Explicitly assign fields to prevent mass assignment.
    const user = await User.create({
      name,
      email,
      passwordHash,
      role: "user",
      department: "general",
      isActive: true,
    });

    await logSecurityEvent({
      userId: user._id,
      category: "auth",
      severity: "low",
      description: "New ordinary user registered",
      actionTaken: "account_created",
    });

    return res.status(201).json({
      user: formatUserResponse(user),
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/login
export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    // Explicitly request passwordHash since select: false hides it by default.
    const user = await User.findOne({ email }).select(
      "name email passwordHash role department isActive createdAt updatedAt"
    );

    if (!user || !user.isActive) {
      await logSecurityEvent({
        userId: user?._id ?? null,
        category: "auth",
        severity: "medium",
        description: "Failed login attempt (unknown or inactive account)",
        actionTaken: "blocked",
      });
      throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
    }

    const passwordValid = await argon2.verify(user.passwordHash, password);
    if (!passwordValid) {
      await logSecurityEvent({
        userId: user._id,
        category: "auth",
        severity: "medium",
        description: "Failed login attempt (invalid password)",
        actionTaken: "blocked",
      });
      throw new AppError(401, "Invalid email or password", "INVALID_CREDENTIALS");
    }

    const { token } = signAccessToken(user);
    const csrfToken = generateCsrfToken();

    res.cookie(env.COOKIE_NAME, token, getAuthCookieOptions());
    res.cookie(env.CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions());

    await logSecurityEvent({
      userId: user._id,
      category: "auth",
      severity: "low",
      description: "User logged in successfully",
      actionTaken: "session_created",
    });

    return res.status(200).json({
      user: formatUserResponse(user),
      csrfToken,
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/auth/logout
// Revokes the current JWT server-side and clears auth + CSRF cookies.
export async function logout(req, res, next) {
  try {
    const { jti, exp } = req.auth;
    const expiresAt = exp
      ? new Date(exp * 1000)
      : new Date(Date.now() + 15 * 60 * 1000);

    await RevokedToken.updateOne(
      { jti },
      { $setOnInsert: { jti, userId: req.user._id, expiresAt } },
      { upsert: true }
    );

    res.clearCookie(env.COOKIE_NAME, getAuthCookieOptions());
    res.clearCookie(env.CSRF_COOKIE_NAME, getCsrfCookieOptions());

    await logSecurityEvent({
      userId: req.user._id,
      category: "auth",
      severity: "low",
      description: "User logged out and session token revoked",
      actionTaken: "session_revoked",
    });

    return res.status(200).json({ message: "Logged out successfully" });
  } catch (err) {
    next(err);
  }
}

// GET /api/auth/me
// Returns the currently authenticated user's profile and refreshes CSRF cookie if missing.
export async function me(req, res, next) {
  try {
    let csrfToken = req.cookies?.[env.CSRF_COOKIE_NAME];
    if (!csrfToken) {
      csrfToken = generateCsrfToken();
      res.cookie(env.CSRF_COOKIE_NAME, csrfToken, getCsrfCookieOptions());
    }

    return res.status(200).json({
      user: formatUserResponse(req.user),
      csrfToken,
    });
  } catch (err) {
    next(err);
  }
}
