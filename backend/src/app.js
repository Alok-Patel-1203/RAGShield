import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env } from "./config/env.js";
import { apiRateLimiter } from "./middleware/rateLimitMiddleware.js";
import { rejectUnsafeKeys } from "./middleware/validateMiddleware.js";
import {
  errorMiddleware,
  notFoundMiddleware,
} from "./middleware/errorMiddleware.js";
import healthRoutes from "./routes/healthRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import documentRoutes from "./routes/documentRoutes.js";
import chatRoutes from "./routes/chatRoutes.js";
import securityRoutes from "./routes/securityRoutes.js";
import evaluationRoutes from "./routes/evaluationRoutes.js";

export function createApp() {
  const app = express();

  // Disable X-Powered-By header.
  app.disable("x-powered-by");

  // Security headers via Helmet.
  app.use(helmet());

  // Explicit CORS allowlist with credentials support for HttpOnly cookies.
  app.use(
    cors({
      origin(origin, callback) {
        // Allow same-origin / non-browser tools (curl, Supertest) with no Origin header.
        if (!origin) return callback(null, true);
        if (env.CORS_ORIGINS.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    })
  );

  // Limit JSON payload size to prevent large-body abuse.
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());

  // Global rate limit + MongoDB operator / prototype-pollution rejection.
  app.use(apiRateLimiter);
  app.use(rejectUnsafeKeys);

  // Public & authenticated routes.
  app.use("/api/health", healthRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api/documents", documentRoutes);
  app.use("/api", chatRoutes);
  app.use("/api", securityRoutes);
  app.use("/api/evaluations", evaluationRoutes);

  // Unknown route + centralized safe error handler.
  app.use(notFoundMiddleware);
  app.use(errorMiddleware);

  return app;
}

export const app = createApp();
