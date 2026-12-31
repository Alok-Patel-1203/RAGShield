import { Router } from "express";
import {
  getDashboardStats,
  getSecurityEventById,
  listSecurityEvents,
} from "../controllers/securityController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { roleMiddleware } from "../middleware/roleMiddleware.js";
import { validateMiddleware } from "../middleware/validateMiddleware.js";
import { objectIdParamSchema } from "../utils/schemas.js";

const router = Router();

router.use(authMiddleware);

// Scoped dashboard summary available to authenticated users.
router.get("/dashboard/stats", getDashboardStats);

// Detailed security event monitoring restricted to admin and analyst roles.
router.get(
  "/security/events",
  roleMiddleware("admin", "analyst"),
  listSecurityEvents
);

router.get(
  "/security/events/:id",
  roleMiddleware("admin", "analyst"),
  validateMiddleware({ params: objectIdParamSchema }),
  getSecurityEventById
);

export default router;
