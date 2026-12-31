import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";

// General API rate limiter to prevent abuse and basic DoS.
export const apiRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: "Too many requests. Please try again later.",
    code: "RATE_LIMITED",
  },
});

// Stricter rate limiter for login and registration endpoints.
export const authRateLimiter = rateLimit({
  windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
  max: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: false,
  message: {
    error: "Too many authentication attempts. Please try again later.",
    code: "AUTH_RATE_LIMITED",
  },
});
