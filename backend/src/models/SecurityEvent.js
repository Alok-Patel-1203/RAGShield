import mongoose from "mongoose";

export const SECURITY_CATEGORIES = [
  "auth",
  "authorization",
  "prompt_injection",
  "pii_leakage",
  "file_upload",
  "rate_limit",
  "csrf",
  "input_validation",
  "admin_action",
];

export const SECURITY_SEVERITIES = ["low", "medium", "high", "critical"];

const securityEventSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Document",
      default: null,
    },
    category: {
      type: String,
      enum: SECURITY_CATEGORIES,
      required: true,
    },
    severity: {
      type: String,
      enum: SECURITY_SEVERITIES,
      required: true,
    },
    sanitizedDescription: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    actionTaken: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
  },
  {
    timestamps: true,
  }
);

securityEventSchema.index({ createdAt: -1 });
securityEventSchema.index({ category: 1, severity: 1, createdAt: -1 });
securityEventSchema.index({ userId: 1, createdAt: -1 });

export const SecurityEvent = mongoose.model("SecurityEvent", securityEventSchema);
