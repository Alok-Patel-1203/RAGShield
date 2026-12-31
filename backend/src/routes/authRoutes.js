import { Router } from "express";
import { login, logout, me, register } from "../controllers/authController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";
import { csrfMiddleware } from "../middleware/csrfMiddleware.js";
import { authRateLimiter } from "../middleware/rateLimitMiddleware.js";
import { validateMiddleware } from "../middleware/validateMiddleware.js";
import { loginSchema, registerSchema } from "../utils/schemas.js";

const router = Router();

router.post(
  "/register",
  authRateLimiter,
  validateMiddleware({ body: registerSchema }),
  register
);

router.post(
  "/login",
  authRateLimiter,
  validateMiddleware({ body: loginSchema }),
  login
);

router.post("/logout", authMiddleware, csrfMiddleware, logout);

router.get("/me", authMiddleware, me);

export default router;
