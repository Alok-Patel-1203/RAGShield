import { AppError } from "../utils/appError.js";
import { logSecurityEvent } from "../services/securityEventService.js";

// Server-side RBAC check. Must always run AFTER authMiddleware.
export function roleMiddleware(...allowedRoles) {
  return async (req, _res, next) => {
    try {
      if (!req.user) {
        throw new AppError(401, "Authentication required", "AUTH_REQUIRED");
      }

      if (!allowedRoles.includes(req.user.role)) {
        await logSecurityEvent({
          userId: req.user._id,
          category: "authorization",
          severity: "high",
          description: `User with role '${req.user.role}' attempted restricted action`,
          actionTaken: "blocked",
        });

        throw new AppError(403, "Forbidden: insufficient permissions", "FORBIDDEN");
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
