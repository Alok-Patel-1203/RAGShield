import dotenv from "dotenv";
import { z } from "zod";

// Load environment variables from .env (does not override already-set vars).
dotenv.config();

// Strict startup validation so the server fails closed if misconfigured.
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z
    .string()
    .min(1, "MONGODB_URI is required")
    .refine(
      (val) => val.startsWith("mongodb://") || val.startsWith("mongodb+srv://"),
      "MONGODB_URI must start with mongodb:// or mongodb+srv://"
    ),
  CORS_ORIGINS: z
    .string()
    .min(1, "CORS_ORIGINS is required")
    .transform((val) =>
      val
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
    ),
  JWT_SECRET: z
    .string()
    .min(32, "JWT_SECRET must be at least 32 characters long"),
  JWT_ISSUER: z.string().min(1).default("ragshield-backend"),
  JWT_AUDIENCE: z.string().min(1).default("ragshield-client"),
  JWT_EXPIRES_IN: z.string().min(1).default("15m"),
  COOKIE_NAME: z.string().min(1).default("ragshield_access_token"),
  CSRF_COOKIE_NAME: z.string().min(1).default("ragshield_csrf_token"),
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .optional()
    .transform((val) => val === "true"),
  COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(200),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),

  // Internal FastAPI AI service configuration
  AI_SERVICE_URL: z
    .string()
    .url("AI_SERVICE_URL must be a valid URL")
    .default("http://127.0.0.1:8000"),
  AI_SERVICE_TOKEN_SECRET: z
    .string()
    .min(32, "AI_SERVICE_TOKEN_SECRET must be at least 32 characters long")
    .optional(),
  AI_SERVICE_TOKEN_ISSUER: z.string().min(1).default("ragshield-backend"),
  AI_SERVICE_TOKEN_AUDIENCE: z.string().min(1).default("ragshield-ai-service"),
  AI_SERVICE_TOKEN_TTL_SECONDS: z.coerce.number().int().min(10).max(120).default(60),
  AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(10000),
  AI_SERVICE_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(2),
});

export function loadEnv(source = process.env) {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${details}`);
  }

  const config = parsed.data;
  const isProduction = config.NODE_ENV === "production";
  const cookieSecure = isProduction ? true : Boolean(config.COOKIE_SECURE);

  if (config.COOKIE_SAMESITE === "none" && !cookieSecure) {
    throw new Error(
      "Invalid environment configuration: COOKIE_SAMESITE=none requires COOKIE_SECURE=true"
    );
  }

  // Separate signing secret is MANDATORY in production and whenever provided.
  if (isProduction && !config.AI_SERVICE_TOKEN_SECRET) {
    throw new Error(
      "Invalid environment configuration: AI_SERVICE_TOKEN_SECRET is required in production"
    );
  }
  if (
    config.AI_SERVICE_TOKEN_SECRET &&
    config.AI_SERVICE_TOKEN_SECRET === config.JWT_SECRET
  ) {
    throw new Error(
      "Invalid environment configuration: AI_SERVICE_TOKEN_SECRET must be different from JWT_SECRET"
    );
  }

  // Require TLS when calling FastAPI across hosts in production.
  const aiUrl = new URL(config.AI_SERVICE_URL);
  const isLoopback =
    aiUrl.hostname === "127.0.0.1" ||
    aiUrl.hostname === "localhost" ||
    aiUrl.hostname === "::1";
  if (isProduction && !isLoopback && aiUrl.protocol !== "https:") {
    throw new Error(
      "Invalid environment configuration: AI_SERVICE_URL must use https:// when deployed across hosts in production"
    );
  }

  return {
    ...config,
    AI_SERVICE_URL: config.AI_SERVICE_URL.replace(/\/+$/, ""),
    isProduction,
    cookieSecure,
  };
}

// Validate immediately when imported by the server.
// Tests can set process.env values before importing app.js.
export const env = loadEnv();
