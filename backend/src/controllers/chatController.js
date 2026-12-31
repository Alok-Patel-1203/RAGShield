import { Conversation } from "../models/Conversation.js";
import { Message } from "../models/Message.js";
import { queryRagInAiService } from "../services/aiService.js";
import {
  getAuthorizedSearchableScope,
  revalidateAuthorizedCitations,
} from "../services/permissionService.js";
import { logSecurityEvent } from "../services/securityEventService.js";
import { AppError } from "../utils/appError.js";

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

    // 2. Compute a short-lived authorization scope from trusted MongoDB records.
    const scope = await getAuthorizedSearchableScope(req.user);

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
      authorizedDocumentIds: scope.authorizedDocumentIds,
      authorizedDocumentVersions: scope.authorizedDocumentVersions,
      conversationId: conversation._id.toString(),
      topK,
    });

    // Persist sanitized guardrail security events returned by Python.
    for (const evt of aiResponse.security_events || []) {
      await logSecurityEvent({
        userId: req.user._id,
        documentId: evt.document_id || null,
        category: evt.category || "input_validation",
        severity: evt.severity || "medium",
        description: evt.sanitized_description || "Guardrail event triggered",
        actionTaken: evt.action_taken || "recorded",
      });
    }

    // 4. Revalidate EVERY returned citation against LIVE MongoDB permissions & versions.
    const rawCitations = aiResponse.citations || [];
    const { safeCitations, strippedCount, scopeExpired } =
      await revalidateAuthorizedCitations(req.user, rawCitations, scope);

    const securityWarnings = Array.isArray(aiResponse.security_warnings)
      ? aiResponse.security_warnings.map(String)
      : [];

    let answerText = String(aiResponse.answer || "");
    let responseStatus = aiResponse.status || "ok";

    if (scopeExpired || strippedCount > 0) {
      await logSecurityEvent({
        userId: req.user._id,
        category: "authorization",
        severity: "critical",
        description: scopeExpired
          ? "Authorization scope expired before returning RAG results; discarded"
          : `Stripped ${strippedCount} unauthorized or stale citation(s) after live permission revalidation`,
        actionTaken: "result_discarded_or_stripped",
      });

      // If all citations were invalidated due to a permission/version change,
      // discard the generated answer too so revoked content is not leaked.
      if (rawCitations.length > 0 && safeCitations.length === 0) {
        answerText =
          "Access permissions for the referenced documents changed during retrieval. Please retry your question.";
        responseStatus = "abstained";
        securityWarnings.push(
          "Response withheld because document permissions changed during retrieval."
        );
      }
    }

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
      status: responseStatus,
      answer: assistantMsg.sanitizedContent,
      citations: safeCitations.map((c) => ({
        documentId: c.documentId.toString(),
        documentTitle: c.documentTitle,
        pageNumber: c.pageNumber,
        snippet: c.snippet,
      })),
      securityWarnings,
      privacyDecision: aiResponse.privacy_decision || null,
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

    // Re-filter historical citations so revoked/deleted documents are not exposed.
    const sanitizedMessages = [];
    for (const m of messages) {
      const { safeCitations } = await revalidateAuthorizedCitations(
        req.user,
        m.citations || [],
        null
      );
      sanitizedMessages.push({
        id: m._id.toString(),
        role: m.role,
        content: m.sanitizedContent,
        citations: safeCitations.map((c) => ({
          documentId: c.documentId.toString(),
          documentTitle: c.documentTitle,
          pageNumber: c.pageNumber,
          snippet: c.snippet,
        })),
        createdAt: m.createdAt,
      });
    }

    return res.status(200).json({
      conversation: {
        id: conversation._id.toString(),
        title: conversation.title,
        createdAt: conversation.createdAt,
        updatedAt: conversation.updatedAt,
      },
      messages: sanitizedMessages,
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
