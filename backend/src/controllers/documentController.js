import crypto from "crypto";
import fs from "fs";
import path from "path";
import { Document, SECURITY_STATUSES } from "../models/Document.js";
import { User } from "../models/User.js";
import {
  UPLOAD_ROOT,
  removeStoredFileSafely,
  validateStoredFileContent,
} from "../middleware/uploadMiddleware.js";
import {
  deleteDocumentInAiService,
  processDocumentInAiService,
} from "../services/aiService.js";
import {
  buildListDocumentsFilter,
  canUserAccessDocument,
} from "../services/permissionService.js";
import { logSecurityEvent } from "../services/securityEventService.js";
import { AppError } from "../utils/appError.js";
import { documentUploadMetadataSchema } from "../utils/schemas.js";

function normalizePrivacyDecision(rawPrivacy) {
  if (!rawPrivacy || typeof rawPrivacy !== "object") return null;
  const counts = {};
  if (rawPrivacy.entity_counts && typeof rawPrivacy.entity_counts === "object") {
    for (const [k, v] of Object.entries(rawPrivacy.entity_counts)) {
      counts[String(k)] = Number(v) || 0;
    }
  }
  return {
    piiDetected: Boolean(rawPrivacy.pii_detected),
    entityCounts: counts,
    totalEntitiesRedacted: Number(rawPrivacy.total_entities_redacted || 0),
    sanitizedSummary: String(rawPrivacy.sanitized_summary || "").slice(0, 500),
  };
}

export function formatDocumentResponse(doc) {
  const privacyRaw = doc.privacyDecision;
  let entityCounts = {};
  if (privacyRaw?.entityCounts) {
    entityCounts =
      privacyRaw.entityCounts instanceof Map
        ? Object.fromEntries(privacyRaw.entityCounts.entries())
        : privacyRaw.entityCounts;
  }

  return {
    id: doc._id.toString(),
    title: doc.title,
    originalFilename: doc.originalFilename,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    ownerId: doc.ownerId.toString(),
    classification: doc.classification,
    department: doc.department,
    allowedUsers: (doc.allowedUsers || []).map((id) => id.toString()),
    securityStatus: doc.securityStatus,
    processingStatus: doc.processingStatus,
    processingError: doc.processingError,
    pageCount: doc.pageCount,
    chunkCount: doc.chunkCount,
    version: doc.version,
    scanResult: doc.scanResult
      ? {
          riskScore: doc.scanResult.riskScore,
          detectedCategories: doc.scanResult.detectedCategories || [],
          severity: doc.scanResult.severity,
          sanitizedReason: doc.scanResult.sanitizedReason,
          recommendedAction: doc.scanResult.recommendedAction,
        }
      : null,
    privacyDecision: privacyRaw
      ? {
          piiDetected: Boolean(privacyRaw.piiDetected),
          entityCounts,
          totalEntitiesRedacted: Number(privacyRaw.totalEntitiesRedacted || 0),
          sanitizedSummary: privacyRaw.sanitizedSummary || "",
        }
      : null,
    reviewedBy: doc.reviewedBy ? doc.reviewedBy.toString() : null,
    reviewedAt: doc.reviewedAt || null,
    reviewReason: doc.reviewReason || null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

function normalizeScanResult(rawScan) {
  if (!rawScan || typeof rawScan !== "object") return null;
  return {
    riskScore: Math.max(0, Math.min(100, Number(rawScan.risk_score ?? 0))),
    detectedCategories: Array.isArray(rawScan.detected_categories)
      ? rawScan.detected_categories.map(String)
      : [],
    severity: ["low", "medium", "high", "critical"].includes(rawScan.severity)
      ? rawScan.severity
      : "medium",
    sanitizedReason: String(rawScan.sanitized_reason || "").slice(0, 500),
    recommendedAction: ["approved", "review_required", "quarantined"].includes(
      rawScan.recommended_action
    )
      ? rawScan.recommended_action
      : "quarantined",
  };
}

// POST /api/documents/upload
export async function uploadDocument(req, res, next) {
  const uploadedFilePath = req.file?.path;
  try {
    if (!req.file) {
      throw new AppError(400, "Please attach a PDF or TXT file", "FILE_REQUIRED");
    }

    const parsedMeta = documentUploadMetadataSchema.safeParse({
      title: req.body?.title || path.parse(req.file.originalname).name,
      classification: req.body?.classification || "private",
    });
    if (!parsedMeta.success) {
      const msg = parsedMeta.error.issues.map((i) => i.message).join("; ");
      throw new AppError(400, msg, "VALIDATION_ERROR");
    }

    const { buffer, fileType } = validateStoredFileContent(
      req.file.path,
      req.file.mimetype
    );
    const contentHash = crypto.createHash("sha256").update(buffer).digest("hex");
    const safeOriginalName = path.basename(req.file.originalname).slice(0, 255);

    const duplicate = await Document.findOne({
      ownerId: req.user._id,
      contentHash,
      isDeleted: false,
    }).select("_id title version");

    if (duplicate) {
      removeStoredFileSafely(req.file.path);
      throw new AppError(
        409,
        `Duplicate document detected (already uploaded as "${duplicate.title}" v${duplicate.version})`,
        "DUPLICATE_DOCUMENT"
      );
    }

    const latestSameTitle = await Document.findOne({
      ownerId: req.user._id,
      title: parsedMeta.data.title,
      isDeleted: false,
    })
      .sort({ version: -1 })
      .select("version");
    const nextVersion = latestSameTitle ? latestSameTitle.version + 1 : 1;

    const doc = await Document.create({
      title: parsedMeta.data.title,
      originalFilename: safeOriginalName,
      mimeType: req.file.mimetype,
      sizeBytes: buffer.length,
      ownerId: req.user._id,
      storagePath: req.file.path,
      classification: parsedMeta.data.classification,
      department: req.user.department,
      allowedUsers: [],
      securityStatus: "pending",
      processingStatus: "processing",
      contentHash,
      version: nextVersion,
      isDeleted: false,
    });

    const processFn =
      req.app.locals.aiService?.processDocument || processDocumentInAiService;

    try {
      const aiResult = await processFn({
        documentId: doc._id.toString(),
        title: doc.title,
        ownerId: req.user._id.toString(),
        department: doc.department,
        classification: doc.classification,
        contentHash: doc.contentHash,
        documentVersion: doc.version,
        fileType,
        fileBase64: buffer.toString("base64"),
      });

      const scanResult = normalizeScanResult(aiResult.scan_result);
      const privacyDecision = normalizePrivacyDecision(aiResult.privacy_decision);
      const rawStatus = aiResult.security_status;
      const resolvedSecurityStatus = SECURITY_STATUSES.includes(rawStatus)
        ? rawStatus
        : "quarantined";

      doc.processingStatus = aiResult.status === "completed" ? "completed" : "failed";
      doc.securityStatus = resolvedSecurityStatus;
      doc.pageCount = aiResult.pages_extracted || 0;
      doc.chunkCount = aiResult.chunks_created || 0;
      doc.scanResult = scanResult;
      if (privacyDecision) {
        doc.privacyDecision = privacyDecision;
      }
      doc.processingError =
        doc.processingStatus === "failed" ? aiResult.message || "Processing failed" : null;
      await doc.save();

      const eventSeverity =
        resolvedSecurityStatus === "quarantined"
          ? "high"
          : resolvedSecurityStatus === "review_required"
            ? "medium"
            : "low";

      await logSecurityEvent({
        userId: req.user._id,
        documentId: doc._id,
        category: "file_upload",
        severity: eventSeverity,
        description: `Uploaded ${fileType.toUpperCase()} document v${doc.version} (security: ${resolvedSecurityStatus})`,
        actionTaken: resolvedSecurityStatus,
      });

      const warning =
        resolvedSecurityStatus === "quarantined" || resolvedSecurityStatus === "review_required"
          ? `Document flagged as '${resolvedSecurityStatus}' and is NOT searchable pending administrator review.`
          : undefined;

      return res.status(201).json({
        document: formatDocumentResponse(doc),
        ...(warning ? { warning } : {}),
      });
    } catch (aiErr) {
      doc.processingStatus = "failed";
      doc.securityStatus = "pending";
      doc.processingError = aiErr.message || "AI service processing failed";
      await doc.save();

      await logSecurityEvent({
        userId: req.user._id,
        documentId: doc._id,
        category: "file_upload",
        severity: "medium",
        description: "Document failed AI security scan/ingestion pipeline",
        actionTaken: "marked_failed",
      });

      return res.status(201).json({
        document: formatDocumentResponse(doc),
        warning: "Document metadata saved, but scanning/processing failed. It is not searchable.",
      });
    }
  } catch (err) {
    if (uploadedFilePath) {
      removeStoredFileSafely(uploadedFilePath);
    }
    next(err);
  }
}

// GET /api/documents
export async function listDocuments(req, res, next) {
  try {
    const docs = await Document.find(buildListDocumentsFilter(req.user)).sort({
      createdAt: -1,
    });
    return res.status(200).json({
      documents: docs.map(formatDocumentResponse),
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/documents/:id
export async function getDocumentById(req, res, next) {
  try {
    const doc = await Document.findOne({ _id: req.params.id, isDeleted: false });
    if (!doc) {
      throw new AppError(404, "Document not found", "DOCUMENT_NOT_FOUND");
    }

    if (!canUserAccessDocument(doc, req.user)) {
      await logSecurityEvent({
        userId: req.user._id,
        documentId: doc._id,
        category: "authorization",
        severity: "high",
        description: "Unauthorized attempt to read document metadata",
        actionTaken: "blocked",
      });
      throw new AppError(403, "Forbidden: you do not have access to this document", "FORBIDDEN");
    }

    return res.status(200).json({
      document: formatDocumentResponse(doc),
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/documents/:id/download
export async function downloadDocument(req, res, next) {
  try {
    const doc = await Document.findOne({ _id: req.params.id, isDeleted: false }).select(
      "+storagePath"
    );
    if (!doc) {
      throw new AppError(404, "Document not found", "DOCUMENT_NOT_FOUND");
    }

    if (!canUserAccessDocument(doc, req.user)) {
      await logSecurityEvent({
        userId: req.user._id,
        documentId: doc._id,
        category: "authorization",
        severity: "high",
        description: "Unauthorized attempt to download document",
        actionTaken: "blocked",
      });
      throw new AppError(403, "Forbidden: you do not have access to this document", "FORBIDDEN");
    }

    const resolved = path.resolve(doc.storagePath || "");
    const rootPrefix = `${path.resolve(UPLOAD_ROOT)}${path.sep}`;
    if (!resolved.startsWith(rootPrefix) || !fs.existsSync(resolved)) {
      throw new AppError(404, "Stored document file not found", "FILE_NOT_FOUND");
    }

    res.setHeader("Content-Type", doc.mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    const safeName = path.basename(doc.originalFilename).replace(/[^\w.\- ]+/g, "_");
    res.setHeader("Content-Disposition", `attachment; filename="${safeName}"`);
    return res.sendFile(resolved);
  } catch (err) {
    next(err);
  }
}

// GET /api/documents/:id/security-report
export async function getDocumentSecurityReport(req, res, next) {
  try {
    const doc = await Document.findOne({ _id: req.params.id, isDeleted: false });
    if (!doc) {
      throw new AppError(404, "Document not found", "DOCUMENT_NOT_FOUND");
    }

    if (!canUserAccessDocument(doc, req.user)) {
      await logSecurityEvent({
        userId: req.user._id,
        documentId: doc._id,
        category: "authorization",
        severity: "high",
        description: "Unauthorized attempt to read document security report",
        actionTaken: "blocked",
      });
      throw new AppError(403, "Forbidden: you do not have access to this security report", "FORBIDDEN");
    }

    const formatted = formatDocumentResponse(doc);
    return res.status(200).json({
      report: {
        documentId: formatted.id,
        title: formatted.title,
        version: formatted.version,
        classification: formatted.classification,
        securityStatus: formatted.securityStatus,
        processingStatus: formatted.processingStatus,
        scanResult: formatted.scanResult,
        privacyDecision: formatted.privacyDecision,
        reviewedBy: formatted.reviewedBy,
        reviewedAt: formatted.reviewedAt,
        reviewReason: formatted.reviewReason,
      },
    });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/documents/:id/permissions
// Only the document OWNER can change classification or allowedUsers.
export async function updateDocumentPermissions(req, res, next) {
  try {
    const doc = await Document.findOne({ _id: req.params.id, isDeleted: false });
    if (!doc) {
      throw new AppError(404, "Document not found", "DOCUMENT_NOT_FOUND");
    }

    if (doc.ownerId.toString() !== req.user._id.toString()) {
      await logSecurityEvent({
        userId: req.user._id,
        documentId: doc._id,
        category: "authorization",
        severity: "high",
        description: "Non-owner attempted to change document permissions",
        actionTaken: "blocked",
      });
      throw new AppError(403, "Forbidden: only the document owner can modify permissions", "FORBIDDEN");
    }

    if (req.body.classification !== undefined) {
      doc.classification = req.body.classification;
    }

    if (req.body.allowedUsers !== undefined) {
      const uniqueIds = Array.from(new Set(req.body.allowedUsers));
      // Verify every allowed user exists and is active.
      if (uniqueIds.length > 0) {
        const validUsers = await User.find({
          _id: { $in: uniqueIds },
          isActive: true,
        }).select("_id");
        doc.allowedUsers = validUsers.map((u) => u._id);
      } else {
        doc.allowedUsers = [];
      }
    }

    await doc.save();

    await logSecurityEvent({
      userId: req.user._id,
      documentId: doc._id,
      category: "authorization",
      severity: "low",
      description: `Document permissions updated (classification: ${doc.classification}, allowedUsers: ${doc.allowedUsers.length})`,
      actionTaken: "permissions_updated",
    });

    return res.status(200).json({
      document: formatDocumentResponse(doc),
    });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/documents/:id
export async function deleteDocument(req, res, next) {
  try {
    const doc = await Document.findOne({ _id: req.params.id, isDeleted: false }).select(
      "+storagePath"
    );
    if (!doc) {
      throw new AppError(404, "Document not found", "DOCUMENT_NOT_FOUND");
    }

    const isOwner = doc.ownerId.toString() === req.user._id.toString();
    if (!isOwner && req.user.role !== "admin") {
      await logSecurityEvent({
        userId: req.user._id,
        documentId: doc._id,
        category: "authorization",
        severity: "high",
        description: "Unauthorized attempt to delete another user's document",
        actionTaken: "blocked",
      });
      throw new AppError(
        403,
        "Forbidden: only the owner or an admin can delete this document",
        "FORBIDDEN"
      );
    }

    doc.isDeleted = true;
    doc.deletedAt = new Date();
    await doc.save();

    removeStoredFileSafely(doc.storagePath);

    const deleteFn =
      req.app.locals.aiService?.deleteDocument || deleteDocumentInAiService;
    let vectorCleanupStatus = "deleted";
    try {
      const cleanup = await deleteFn({
        documentId: doc._id.toString(),
        requestedByUserId: req.user._id.toString(),
        reason: "Document deleted by authorized user",
      });
      vectorCleanupStatus = cleanup.status || "deleted";
    } catch {
      vectorCleanupStatus = "pending_cleanup";
    }

    await logSecurityEvent({
      userId: req.user._id,
      documentId: doc._id,
      category: "admin_action",
      severity: "low",
      description: `Document soft-deleted (vector cleanup: ${vectorCleanupStatus})`,
      actionTaken: "document_deleted",
    });

    return res.status(200).json({
      message: "Document deleted and excluded from search immediately.",
      documentId: doc._id.toString(),
      vectorCleanupStatus,
    });
  } catch (err) {
    next(err);
  }
}
