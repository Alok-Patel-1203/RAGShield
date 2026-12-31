import { Router } from "express";
import mongoose from "mongoose";

const router = Router();

// GET /api/health
// Reports service availability without exposing secrets or connection strings.
router.get("/", (_req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  return res.status(dbReady ? 200 : 503).json({
    status: dbReady ? "ok" : "degraded",
    service: "ragshield-backend",
    database: dbReady ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

export default router;
