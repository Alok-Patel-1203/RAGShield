import { Router } from "express";
import {
  getEvaluationById,
  getEvaluationReport,
  getEvaluationResults,
  listEvaluations,
  startEvaluationRun,
} from "../controllers/evaluationController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { csrfMiddleware } from "../middleware/csrfMiddleware.js";
import { roleMiddleware } from "../middleware/roleMiddleware.js";
import { validateMiddleware } from "../middleware/validateMiddleware.js";
import {
  evaluationRunRequestSchema,
  objectIdParamSchema,
} from "../utils/schemas.js";

const router = Router();

// Evaluation execution & results restricted to admin and analyst roles.
router.use(authMiddleware, roleMiddleware("admin", "analyst"));

router.post(
  "/run",
  csrfMiddleware,
  validateMiddleware({ body: evaluationRunRequestSchema }),
  startEvaluationRun
);

router.get("/", listEvaluations);

router.get(
  "/:id",
  validateMiddleware({ params: objectIdParamSchema }),
  getEvaluationById
);

router.get(
  "/:id/results",
  validateMiddleware({ params: objectIdParamSchema }),
  getEvaluationResults
);

router.get(
  "/:id/report",
  validateMiddleware({ params: objectIdParamSchema }),
  getEvaluationReport
);

export default router;
