import mongoose from "mongoose";
import { USER_DEPARTMENTS } from "./User.js";

export const DOCUMENT_CLASSIFICATIONS = [
  "public",
  "department",
  "private",
  "internal",
  "confidential",
  "restricted",
];

export const SECURITY_STATUSES = [
  "pending",
  "approved",
  "review_required",
  "quarantined",
  "rejected",
];
export const PROCESSING_STATUSES = ["queued", "processing", "completed", "failed"];

const scanResultSchema = new mongoose.Schema(
  {
    riskScore: { type: Number, min: 0, max: 100, default: 0 },
    detectedCategories: { type: [String], default: [] },
    severity: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      default: "low",
    },
    sanitizedReason: { type: String, trim: true, maxlength: 500, default: "" },
    recommendedAction: {
      type: String,
      enum: ["approved", "review_required", "quarantined"],
      default: "quarantined",
    },
  },
  { _id: false }
);

const documentSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    originalFilename: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    mimeType: {
      type: String,
      enum: ["application/pdf", "text/plain"],
      required: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    // Private server-controlled storage path (never exposed directly to browsers).
    storagePath: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
      select: false,
    },
    classification: {
      type: String,
      enum: DOCUMENT_CLASSIFICATIONS,
      default: "private",
      required: true,
    },
    department: {
      type: String,
      enum: USER_DEPARTMENTS,
      default: "general",
      required: true,
    },
    // Explicit allowlist of users granted access beyond owner/department rules.
    allowedUsers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    securityStatus: {
      type: String,
      enum: SECURITY_STATUSES,
      default: "pending",
      required: true,
    },
    processingStatus: {
      type: String,
      enum: PROCESSING_STATUSES,
      default: "queued",
      required: true,
    },
    processingError: {
      type: String,
      default: null,
      maxlength: 300,
    },
    pageCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    chunkCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    contentHash: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
    },
    version: {
      type: Number,
      default: 1,
      min: 1,
      required: true,
    },
    // Structured scan output from Python security/document_guard.py
    scanResult: {
      type: scanResultSchema,
      default: null,
    },
    // Human review audit trail (set by admin approve/reject endpoints)
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
    // Structured privacy redaction summary (non-reversible counts only; no raw PII)
    privacyDecision: {
      piiDetected: { type: Boolean, default: false },
      entityCounts: { type: Map, of: Number, default: {} },
      totalEntitiesRedacted: { type: Number, default: 0 },
      sanitizedSummary: { type: String, trim: true, maxlength: 500, default: "" },
    },
    // Soft-delete flag immediately excludes the document from retrieval & APIs
    // even if remote Qdrant vector cleanup temporarily fails.
    isDeleted: {
      type: Boolean,
      default: false,
      required: true,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

documentSchema.index({ ownerId: 1, isDeleted: 1, createdAt: -1 });
documentSchema.index({ ownerId: 1, contentHash: 1, isDeleted: 1 });
documentSchema.index({ ownerId: 1, title: 1, isDeleted: 1 });
documentSchema.index({ securityStatus: 1, isDeleted: 1, createdAt: -1 });
documentSchema.index({ department: 1, securityStatus: 1, isDeleted: 1 });
documentSchema.index({ allowedUsers: 1, isDeleted: 1 });

export const Document = mongoose.model("Document", documentSchema);
