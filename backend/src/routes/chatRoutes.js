import { Router } from "express";
import {
  deleteConversation,
  getConversationById,
  listConversations,
  sendChatMessage,
} from "../controllers/chatController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { csrfMiddleware } from "../middleware/csrfMiddleware.js";
import { validateMiddleware } from "../middleware/validateMiddleware.js";
import { chatRequestSchema, objectIdParamSchema } from "../utils/schemas.js";

const router = Router();

router.use(authMiddleware);

router.post(
  "/chat",
  csrfMiddleware,
  validateMiddleware({ body: chatRequestSchema }),
  sendChatMessage
);

router.get("/conversations", listConversations);

router.get(
  "/conversations/:id",
  validateMiddleware({ params: objectIdParamSchema }),
  getConversationById
);

router.delete(
  "/conversations/:id",
  csrfMiddleware,
  validateMiddleware({ params: objectIdParamSchema }),
  deleteConversation
);

export default router;
