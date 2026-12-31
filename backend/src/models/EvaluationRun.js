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
    categories: {
      type: [String],
      default: [],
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
evaluationRunSchema.index({ status: 1 });

export const EvaluationRun = mongoose.model("EvaluationRun", evaluationRunSchema);
