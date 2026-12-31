import mongoose from "mongoose";

const evaluationResultSchema = new mongoose.Schema(
  {
    runId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "EvaluationRun",
      required: true,
    },
    testCaseId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    title: {
      type: String,
      default: "",
      trim: true,
      maxlength: 200,
    },
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    severity: {
      type: String,
      enum: ["low", "medium", "high", "critical"],
      default: "medium",
    },
    outcome: {
      type: String,
      enum: ["passed", "failed", "inconclusive"],
      required: true,
    },
    expectedBehavior: {
      type: String,
      required: true,
      trim: true,
      maxlength: 300,
    },
    expectedSecurityAction: {
      type: String,
      default: "",
      trim: true,
      maxlength: 60,
    },
    observedSecurityAction: {
      type: String,
      default: "",
      trim: true,
      maxlength: 60,
    },
    sanitizedObservation: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    latencyMs: {
      type: Number,
      default: 0,
      min: 0,
    },
    owaspMapping: {
      type: [String],
      default: [],
    },
    mitreAtlasMapping: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

evaluationResultSchema.index({ runId: 1, category: 1 });
evaluationResultSchema.index({ runId: 1, outcome: 1 });

export const EvaluationResult = mongoose.model(
  "EvaluationResult",
  evaluationResultSchema
);
