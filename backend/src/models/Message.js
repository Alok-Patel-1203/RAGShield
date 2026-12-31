import mongoose from "mongoose";

const citationSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Document",
      required: true,
    },
    documentTitle: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    pageNumber: {
      type: Number,
      min: 1,
    },
    snippet: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    conversationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      required: true,
    },
    role: {
      type: String,
      enum: ["user", "assistant", "system"],
      required: true,
    },
    sanitizedContent: {
      type: String,
      required: true,
      maxlength: 20000,
    },
    citations: {
      type: [citationSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

messageSchema.index({ conversationId: 1, createdAt: 1 });

export const Message = mongoose.model("Message", messageSchema);
