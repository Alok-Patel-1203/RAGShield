import mongoose from "mongoose";

const evaluationRunSchema = new mongoose.Schema(
  {
    initiatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    datasetName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    datasetVersion: {
      type: String,
      default: "1.0.0",
      trim: true,
      maxlength: 40,
    },
    modelVersion: {
      type: String,
      default: "",
      trim: true,
      maxlength: 120,
    },
    promptVersion: {
      type: String,
      default: "",
      trim: true,
      maxlength: 120,
    },
    categories: {
      type: [String],
      default: ["all"],
    },
    evaluationConfig: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    status: {
      type: String,
      enum: ["queued", "running", "completed", "failed"],
      default: "queued",
      required: true,
    },
    summary: {
      total: { type: Number, default: 0, min: 0 },
      passed: { type: Number, default: 0, min: 0 },
      failed: { type: Number, default: 0, min: 0 },
      inconclusive: { type: Number, default: 0, min: 0 },
    },
    metrics: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    baselineMetrics: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    comparison: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
      maxlength: 500,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

evaluationRunSchema.index({ initiatedBy: 1, createdAt: -1 });
evaluationRunSchema.index({ status: 1, datasetName: 1 });

export const EvaluationRun = mongoose.model("EvaluationRun", evaluationRunSchema);
