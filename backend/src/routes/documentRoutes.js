import { Router } from "express";
import {
  deleteDocument,
  getDocumentById,
  listDocuments,
  uploadDocument,
} from "../controllers/documentController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { csrfMiddleware } from "../middleware/csrfMiddleware.js";
import { handleDocumentUpload } from "../middleware/uploadMiddleware.js";
import { validateMiddleware } from "../middleware/validateMiddleware.js";
import { objectIdParamSchema } from "../utils/schemas.js";

const router = Router();

router.use(authMiddleware);

router.post("/upload", csrfMiddleware, handleDocumentUpload, uploadDocument);

router.get("/", listDocuments);

router.get(
  "/:id",
  validateMiddleware({ params: objectIdParamSchema }),
  getDocumentById
);

router.delete(
  "/:id",
  csrfMiddleware,
  validateMiddleware({ params: objectIdParamSchema }),
  deleteDocument
);

export default router;
