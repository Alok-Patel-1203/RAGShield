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
    category: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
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
    sanitizedObservation: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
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
