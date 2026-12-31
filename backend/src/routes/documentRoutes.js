import { Router } from "express";
import {
  deleteDocument,
  downloadDocument,
  getDocumentById,
  getDocumentSecurityReport,
  listDocuments,
  updateDocumentPermissions,
  uploadDocument,
} from "../controllers/documentController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { csrfMiddleware } from "../middleware/csrfMiddleware.js";
import { handleDocumentUpload } from "../middleware/uploadMiddleware.js";
import { validateMiddleware } from "../middleware/validateMiddleware.js";
import {
  documentPermissionsUpdateSchema,
  objectIdParamSchema,
} from "../utils/schemas.js";

const router = Router();

router.use(authMiddleware);

router.post("/upload", csrfMiddleware, handleDocumentUpload, uploadDocument);

router.get("/", listDocuments);

router.get(
  "/:id",
  validateMiddleware({ params: objectIdParamSchema }),
  getDocumentById
);

router.get(
  "/:id/download",
  validateMiddleware({ params: objectIdParamSchema }),
  downloadDocument
);

router.get(
  "/:id/security-report",
  validateMiddleware({ params: objectIdParamSchema }),
  getDocumentSecurityReport
);

router.patch(
  "/:id/permissions",
  csrfMiddleware,
  validateMiddleware({
    params: objectIdParamSchema,
    body: documentPermissionsUpdateSchema,
  }),
  updateDocumentPermissions
);

router.delete(
  "/:id",
  csrfMiddleware,
  validateMiddleware({ params: objectIdParamSchema }),
  deleteDocument
);

export default router;
