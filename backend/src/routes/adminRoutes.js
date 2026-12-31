import { Router } from "express";
import {
  approveDocument,
  listQuarantinedDocuments,
  listUsers,
  rejectDocument,
  updateUser,
} from "../controllers/adminController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { csrfMiddleware } from "../middleware/csrfMiddleware.js";
import { roleMiddleware } from "../middleware/roleMiddleware.js";
import { validateMiddleware } from "../middleware/validateMiddleware.js";
import {
  adminDocumentReviewSchema,
  adminUpdateUserSchema,
  objectIdParamSchema,
} from "../utils/schemas.js";

const router = Router();

// Every admin route requires authentication + server-side admin role check.
router.use(authMiddleware, roleMiddleware("admin"));

router.get("/users", listUsers);

router.patch(
  "/users/:id",
  csrfMiddleware,
  validateMiddleware({
    params: objectIdParamSchema,
    body: adminUpdateUserSchema,
  }),
  updateUser
);

// Administrator quarantine review endpoints
router.get("/documents/quarantine", listQuarantinedDocuments);

router.post(
  "/documents/:id/approve",
  csrfMiddleware,
  validateMiddleware({
    params: objectIdParamSchema,
    body: adminDocumentReviewSchema,
  }),
  approveDocument
);

router.post(
  "/documents/:id/reject",
  csrfMiddleware,
  validateMiddleware({
    params: objectIdParamSchema,
    body: adminDocumentReviewSchema,
  }),
  rejectDocument
);

export default router;
