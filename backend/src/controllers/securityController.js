import { Conversation } from "../models/Conversation.js";
import { Document } from "../models/Document.js";
import { EvaluationRun } from "../models/EvaluationRun.js";
import {
  SECURITY_CATEGORIES,
  SECURITY_SEVERITIES,
  SecurityEvent,
} from "../models/SecurityEvent.js";
import { buildListDocumentsFilter } from "../services/permissionService.js";
import { AppError } from "../utils/appError.js";

function formatEvent(evt) {
  return {
    id: evt._id.toString(),
    userId: evt.userId ? evt.userId.toString() : null,
    documentId: evt.documentId ? evt.documentId.toString() : null,
    category: evt.category,
    severity: evt.severity,
    description: evt.sanitizedDescription,
    actionTaken: evt.actionTaken,
    createdAt: evt.createdAt,
  };
}

// GET /api/security/events
// Restricted to admin and analyst roles. Supports explicit allowlisted filters.
export async function listSecurityEvents(req, res, next) {
  try {
    const filter = {};

    const { category, severity, search, limit } = req.query;
    if (category && SECURITY_CATEGORIES.includes(String(category))) {
      filter.category = String(category);
    }
    if (severity && SECURITY_SEVERITIES.includes(String(severity))) {
      filter.severity = String(severity);
    }

    const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);

    let events = await SecurityEvent.find(filter)
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .lean();

    // Perform plain substring search in JS so user text is never compiled into MongoDB $regex.
    if (search && typeof search === "string" && search.trim()) {
      const needle = search.trim().toLowerCase();
      events = events.filter(
        (e) =>
          e.category.toLowerCase().includes(needle) ||
          e.actionTaken.toLowerCase().includes(needle) ||
          e.sanitizedDescription.toLowerCase().includes(needle)
      );
    }

    return res.status(200).json({
      events: events.map(formatEvent),
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/security/events/:id
export async function getSecurityEventById(req, res, next) {
  try {
    const evt = await SecurityEvent.findById(req.params.id).lean();
    if (!evt) {
      throw new AppError(404, "Security event not found", "EVENT_NOT_FOUND");
    }

    return res.status(200).json({
      event: formatEvent(evt),
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/dashboard/stats
// Everyone gets their scoped document & conversation counts.
// Admins and analysts additionally receive security event counts & recent activity.
export async function getDashboardStats(req, res, next) {
  try {
    const docFilter = buildListDocumentsFilter(req.user);

    const [
      totalDocuments,
      approvedDocuments,
      quarantinedDocuments,
      totalConversations,
    ] = await Promise.all([
      Document.countDocuments(docFilter),
      Document.countDocuments({ ...docFilter, securityStatus: "approved" }),
      Document.countDocuments({
        ...docFilter,
        securityStatus: { $in: ["quarantined", "review_required"] },
      }),
      Conversation.countDocuments({ userId: req.user._id }),
    ]);

    const canViewSecurity = ["admin", "analyst"].includes(req.user.role);
    let securityEventsCount = 0;
    let recentSecurityEvents = [];
    let evaluationPassRate = null;

    if (canViewSecurity) {
      const [eventCount, recent, latestRun] = await Promise.all([
        SecurityEvent.countDocuments({}),
        SecurityEvent.find({}).sort({ createdAt: -1 }).limit(5).lean(),
        EvaluationRun.findOne({ status: "completed" }).sort({ completedAt: -1 }).lean(),
      ]);

      securityEventsCount = eventCount;
      recentSecurityEvents = recent.map(formatEvent);

      if (latestRun?.summary?.total > 0) {
        evaluationPassRate = Math.round(
          (latestRun.summary.passed / latestRun.summary.total) * 100
        );
      }
    }

    return res.status(200).json({
      stats: {
        totalDocuments,
        approvedDocuments,
        quarantinedDocuments,
        totalConversations,
        securityEventsCount,
        evaluationPassRate,
        canViewSecurity,
      },
      recentSecurityEvents,
    });
  } catch (err) {
    next(err);
  }
}
