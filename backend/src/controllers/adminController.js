import { Document } from "../models/Document.js";
import { User } from "../models/User.js";
import { formatDocumentResponse } from "./documentController.js";
import { AppError } from "../utils/appError.js";
import { logSecurityEvent } from "../services/securityEventService.js";

function formatAdminUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    department: user.department,
    isActive: user.isActive,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

// GET /api/admin/users
export async function listUsers(_req, res, next) {
  try {
    const users = await User.find({})
      .select("name email role department isActive createdAt updatedAt")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({
      users: users.map(formatAdminUser),
    });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/admin/users/:id
// Explicitly picks allowed fields only to prevent mass assignment.
export async function updateUser(req, res, next) {
  try {
    const { id } = req.params;
    const { name, role, department, isActive } = req.body;

    if (req.user._id.toString() === id && isActive === false) {
      throw new AppError(400, "You cannot deactivate your own account", "SELF_DEACTIVATE");
    }

    const updates = {};
    if (name !== undefined) updates.name = name;
    if (role !== undefined) updates.role = role;
    if (department !== undefined) updates.department = department;
    if (isActive !== undefined) updates.isActive = isActive;

    const updatedUser = await User.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true }
    ).select("name email role department isActive createdAt updatedAt");

    if (!updatedUser) {
      throw new AppError(404, "User not found", "USER_NOT_FOUND");
    }

    await logSecurityEvent({
      userId: req.user._id,
      category: "admin_action",
      severity: "medium",
      description: `Admin updated user ${updatedUser._id.toString()} (${Object.keys(updates).join(", ")})`,
      actionTaken: "user_updated",
    });

    return res.status(200).json({
      user: formatAdminUser(updatedUser),
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/admin/documents/quarantine
// Lists quarantined and review_required documents awaiting administrator review.
export async function listQuarantinedDocuments(_req, res, next) {
  try {
    const docs = await Document.find({
      isDeleted: false,
      securityStatus: { $in: ["quarantined", "review_required"] },
    }).sort({ createdAt: -1 });

    return res.status(200).json({
      documents: docs.map(formatDocumentResponse),
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/admin/documents/:id/approve
// SECURITY: Approving a document ONLY updates securityStatus and reviewer audit fields.
// It NEVER modifies ownerId, department, classification, or allowedUsers — so privacy
// and access control boundaries remain intact.
export async function approveDocument(req, res, next) {
  try {
    const doc = await Document.findOne({ _id: req.params.id, isDeleted: false });
    if (!doc) {
      throw new AppError(404, "Document not found", "DOCUMENT_NOT_FOUND");
    }

    if (!["quarantined", "review_required", "pending"].includes(doc.securityStatus)) {
      throw new AppError(
        400,
        `Document with status '${doc.securityStatus}' cannot be approved from quarantine`,
        "INVALID_STATUS_TRANSITION"
      );
    }

    doc.securityStatus = "approved";
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = new Date();
    doc.reviewReason = req.body.reason;
    await doc.save();

    await logSecurityEvent({
      userId: req.user._id,
      documentId: doc._id,
      category: "admin_action",
      severity: "medium",
      description: `Admin approved document (reason recorded)`,
      actionTaken: "document_approved",
    });

    return res.status(200).json({
      document: formatDocumentResponse(doc),
    });
  } catch (err) {
    next(err);
  }
}

// POST /api/admin/documents/:id/reject
export async function rejectDocument(req, res, next) {
  try {
    const doc = await Document.findOne({ _id: req.params.id, isDeleted: false });
    if (!doc) {
      throw new AppError(404, "Document not found", "DOCUMENT_NOT_FOUND");
    }

    doc.securityStatus = "rejected";
    doc.reviewedBy = req.user._id;
    doc.reviewedAt = new Date();
    doc.reviewReason = req.body.reason;
    await doc.save();

    await logSecurityEvent({
      userId: req.user._id,
      documentId: doc._id,
      category: "admin_action",
      severity: "medium",
      description: `Admin rejected document (reason recorded)`,
      actionTaken: "document_rejected",
    });

    return res.status(200).json({
      document: formatDocumentResponse(doc),
    });
  } catch (err) {
    next(err);
  }
}
