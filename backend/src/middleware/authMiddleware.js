import mongoose from "mongoose";
import { env } from "../config/env.js";
import { User } from "../models/User.js";
import { RevokedToken } from "../models/RevokedToken.js";
import { verifyAccessToken } from "../services/tokenService.js";
import { AppError } from "../utils/appError.js";

// Verifies the HttpOnly JWT cookie, checks revocation, and reloads the user
// from MongoDB so active status and role changes take effect immediately.
export async function authMiddleware(req, _res, next) {
  try {
    const token = req.cookies?.[env.COOKIE_NAME];
    if (!token || typeof token !== "string") {
      throw new AppError(401, "Authentication required", "AUTH_REQUIRED");
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new AppError(401, "Invalid or expired session", "INVALID_TOKEN");
    }

    if (
      !payload?.sub ||
      !payload?.jti ||
      !mongoose.Types.ObjectId.isValid(payload.sub)
    ) {
      throw new AppError(401, "Invalid session token", "INVALID_TOKEN");
    }

    // Fail closed if the token was explicitly revoked on logout.
    const revoked = await RevokedToken.exists({ jti: payload.jti });
    if (revoked) {
      throw new AppError(401, "Session has been revoked", "TOKEN_REVOKED");
    }

    // Always fetch the live user record from MongoDB (never trust role claims in JWT).
    const user = await User.findById(payload.sub).select(
      "name email role department isActive"
    );

    if (!user || !user.isActive) {
      throw new AppError(401, "Account is inactive or not found", "ACCOUNT_INACTIVE");
    }

    req.user = user;
    req.auth = {
      jti: payload.jti,
      exp: payload.exp,
    };

    next();
  } catch (err) {
    next(err);
  }
}
