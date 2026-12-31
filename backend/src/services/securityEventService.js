import { SecurityEvent } from "../models/SecurityEvent.js";
import { logger, sanitizeForLog } from "../utils/logger.js";

// Records a security audit event in MongoDB.
// Errors here are logged safely so audit failures don't leak internal details.
export async function logSecurityEvent({
  userId = null,
  documentId = null,
  category,
  severity,
  description,
  actionTaken,
}) {
  try {
    await SecurityEvent.create({
      userId,
      documentId,
      category,
      severity,
      sanitizedDescription: String(sanitizeForLog(description)).slice(0, 500),
      actionTaken: String(sanitizeForLog(actionTaken)).slice(0, 100),
    });
  } catch (err) {
    logger.error("Failed to persist security event", {
      category,
      reason: err.message,
    });
  }
}
