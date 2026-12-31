import crypto from "crypto";
import { env } from "../config/env.js";
import { AppError } from "../utils/appError.js";
import { logSecurityEvent } from "../services/securityEventService.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// Double-submit cookie CSRF protection for state-changing requests.
// The client must send the value from the CSRF cookie in the X-CSRF-Token header.
export async function csrfMiddleware(req, _res, next) {
  try {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }

    const cookieToken = req.cookies?.[env.CSRF_COOKIE_NAME];
    const headerToken = req.get("x-csrf-token");

    if (
      !cookieToken ||
      !headerToken ||
      typeof cookieToken !== "string" ||
      typeof headerToken !== "string"
    ) {
      await logSecurityEvent({
        userId: req.user?._id ?? null,
        category: "csrf",
        severity: "medium",
        description: `Missing CSRF token on ${req.method} ${req.path}`,
        actionTaken: "blocked",
      });
      throw new AppError(403, "Invalid CSRF token", "CSRF_INVALID");
    }

    const cookieBuf = Buffer.from(cookieToken);
    const headerBuf = Buffer.from(headerToken);

    const valid =
      cookieBuf.length === headerBuf.length &&
      crypto.timingSafeEqual(cookieBuf, headerBuf);

    if (!valid) {
      await logSecurityEvent({
        userId: req.user?._id ?? null,
        category: "csrf",
        severity: "high",
        description: `Mismatched CSRF token on ${req.method} ${req.path}`,
        actionTaken: "blocked",
      });
      throw new AppError(403, "Invalid CSRF token", "CSRF_INVALID");
    }

    next();
  } catch (err) {
    next(err);
  }
}
