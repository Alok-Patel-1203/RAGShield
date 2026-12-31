import { Conversation } from "../models/Conversation.js";
import { Document } from "../models/Document.js";
import { Message } from "../models/Message.js";
import { queryRagInAiService } from "../services/aiService.js";
import { logSecurityEvent } from "../services/securityEventService.js";
import { AppError } from "../utils/appError.js";

// Resolves all searchable, non-deleted documents the user is authorized to query.
async function getAuthorizedSearchableDocs(user) {
  const baseFilter = {
    isDeleted: false,
    processingStatus: "completed",
    securityStatus: "approved",
  };

  const queryFilter =
    user.role === "admin"
      ? baseFilter
      : {
          ...baseFilter,
          $or: [{ ownerId: user._id }, { allowedUsers: user._id }],
        };

  return Document.find(queryFilter).select("_id title version").lean();
}

// POST /api/chat
export async function sendChatMessage(req, res, next) {
  try {
    const { question, conversationId, topK = 5 } = req.body;

    // 1. Find or create a conversation OWNED by this authenticated user.
    let conversation;
    if (conversationId) {
      conversation = await Conversation.findById(conversationId);
      if (!conversation) {
        throw new AppError(404, "Conversation not found", "CONVERSATION_NOT_FOUND");
      }
      if (conversation.userId.toString() !== req.user._id.toString()) {
        await logSecurityEvent({
          userId: req.user._id,
          category: "authorization",
          severity: "high",
          description: "Unauthorized attempt to post into another user's conversation",
          actionTaken: "blocked",
        });
        throw new AppError(403, "Forbidden: conversation belongs to another user", "FORBIDDEN");
      }
    } else {
      conversation = await Conversation.create({
        userId: req.user._id,
        title: question.slice(0, 80),
      });
    }

    // 2. Determine authorized document IDs & versions from MongoDB.
    const authorizedDocs = await getAuthorizedSearchableDocs(req.user);
    const authorizedDocMap = new Map(
      authorizedDocs.map((d) => [d._id.toString(), d])
    );
    const authorizedDocumentIds = Array.from(authorizedDocMap.keys());
    const authorizedDocumentVersions = {};
    for (const doc of authorizedDocs) {
      authorizedDocumentVersions[doc._id.toString()] = doc.version;
    }

    // Save the user's message.
    await Message.create({
      conversationId: conversation._id,
      role: "user",
      sanitizedContent: question,
      citations: [],
    });

    // 3. Call Python AI service with trusted authorization scope.
    const queryFn = req.app.locals.aiService?.queryRag || queryRagInAiService;
    const aiResponse = await queryFn({
      userId: req.user._id.toString(),
      query: question,
      authorizedDocumentIds,
      authorizedDocumentVersions,
      conversationId: conversation._id.toString(),
      topK,
    });

    // 4. Re-check EVERY returned citation reference against MongoDB records.
    const safeCitations = [];
    for (const cit of aiResponse.citations || []) {
      const trustedDoc = authorizedDocMap.get(String(cit.document_id));
      if (!trustedDoc) {
        await logSecurityEvent({
          userId: req.user._id,
          category: "authorization",
          severity: "critical",
          description: "AI service returned unauthorized citation reference; stripped before response",
          actionTaken: "citation_stripped",
        });
        continue;
      }
      safeCitations.push({
        documentId: trustedDoc._id,
        documentTitle: trustedDoc.title,
        pageNumber: cit.page_number || 1,
        snippet: String(cit.snippet || "").slice(0, 500),
      });
    }

    const answerText = String(aiResponse.answer || "");
    const securityWarnings = Array.isArray(aiResponse.security_warnings)
      ? aiResponse.security_warnings.map(String)
      : [];

    // 5. Persist sanitized assistant message.
    const assistantMsg = await Message.create({
      conversationId: conversation._id,
      role: "assistant",
      sanitizedContent: answerText,
      citations: safeCitations,
    });

    conversation.updatedAt = new Date();
    await conversation.save();

    return res.status(200).json({
      conversationId: conversation._id.toString(),
      status: aiResponse.status || "ok",
      answer: assistantMsg.sanitizedContent,
      citations: safeCitations.map((c) => ({
        documentId: c.documentId.toString(),
        documentTitle: c.documentTitle,
        pageNumber: c.pageNumber,
        snippet: c.snippet,
      })),
      securityWarnings,
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/conversations
export async function listConversations(req, res, next) {
  try {
    const conversations = await Conversation.find({ userId: req.user._id })
      .sort({ updatedAt: -1 })
      .lean();

    return res.status(200).json({
      conversations: conversations.map((c) => ({
        id: c._id.toString(),
        title: c.title,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/conversations/:id
export async function getConversationById(req, res, next) {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      throw new AppError(404, "Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    if (conversation.userId.toString() !== req.user._id.toString()) {
      throw new AppError(403, "Forbidden: conversation belongs to another user", "FORBIDDEN");
    }

    const messages = await Message.find({ conversationId: conversation._id })
      .sort({ createdAt: 1 })
      .lean();

    return res.status(200).json({
      conversation: {
        id: conversation._id.toString(),
        title: conversation.title,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
      },
      messages: messages.map((m) => ({
        id: m._id.toString(),
        role: m.role,
        content: m.sanitizedContent,
        citations: (m.citations || []).map((c) => ({
          documentId: c.documentId.toString(),
          documentTitle: c.documentTitle,
          pageNumber: c.pageNumber,
          snippet: c.snippet,
        })),
        createdAt: m.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/conversations/:id
export async function deleteConversation(req, res, next) {
  try {
    const conversation = await Conversation.findById(req.params.id);
    if (!conversation) {
      throw new AppError(404, "Conversation not found", "CONVERSATION_NOT_FOUND");
    }

    if (conversation.userId.toString() !== req.user._id.toString()) {
      throw new AppError(403, "Forbidden: conversation belongs to another user", "FORBIDDEN");
    }

    await Message.deleteMany({ conversationId: conversation._id });
    await conversation.deleteOne();

    return res.status(200).json({
      message: "Conversation deleted successfully",
      conversationId: req.params.id,
    });
  } catch (err) {
    next(err);
  }
}
