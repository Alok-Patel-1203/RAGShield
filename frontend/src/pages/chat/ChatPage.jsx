import React, { useEffect, useRef, useState } from "react";
import { Plus, Trash2, Send, MessageSquare } from "lucide-react";
import { SecurityWarning } from "../../components/SecurityWarning.jsx";
import { ErrorMessage, LoadingSpinner } from "../../components/LoadingUtils.jsx";
import { chatApi, getErrorMessage } from "../../api/client.js";

// Secure AI Chat connected to Express (/api/chat and /api/conversations).
// SECURITY: All assistant text is rendered as plain JSX text (React escapes HTML),
// so model-generated HTML/JS can never execute in the browser.
export default function ChatPage() {
  const [conversations, setConversations] = useState([]);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const bottomRef = useRef(null);

  const loadConversations = async () => {
    setLoadingConversations(true);
    try {
      const data = await chatApi.listConversations();
      setConversations(data.conversations || []);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoadingConversations(false);
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const openConversation = async (id) => {
    setError("");
    setActiveConversationId(id);
    try {
      const data = await chatApi.getConversation(id);
      setMessages(data.messages || []);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const startNewChat = () => {
    setActiveConversationId(null);
    setMessages([]);
    setError("");
  };

  const handleDeleteConversation = async (id) => {
    setError("");
    try {
      await chatApi.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        startNewChat();
      }
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const question = input.trim();
    if (!question || sending) return;

    setInput("");
    setError("");
    const optimisticUserMsg = {
      id: `temp-${Date.now()}`,
      role: "user",
      content: question,
      citations: [],
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    setSending(true);

    try {
      const data = await chatApi.sendMessage({
        question,
        conversationId: activeConversationId,
      });

      const assistantMsg = {
        id: `asst-${Date.now()}`,
        role: "assistant",
        content: data.answer,
        citations: data.citations || [],
        warnings: data.securityWarnings || [],
      };
      setMessages((prev) => [...prev, assistantMsg]);

      if (!activeConversationId && data.conversationId) {
        setActiveConversationId(data.conversationId);
        await loadConversations();
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 h-[calc(100vh-8rem)] min-h-[520px]">
      {/* Conversation sidebar */}
      <div className="card flex flex-col overflow-hidden">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-semibold text-navy-900 text-sm">Conversations</h2>
          <button
            onClick={startNewChat}
            className="btn-primary text-xs px-2.5 py-1.5 flex items-center gap-1"
          >
            <Plus size={14} /> New
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5">
          {loadingConversations ? (
            <LoadingSpinner size="sm" text="Loading..." />
          ) : conversations.length === 0 ? (
            <p className="text-xs text-slate-400">No conversations yet.</p>
          ) : (
            conversations.map((conv) => (
              <div
                key={conv.id}
                className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-sm cursor-pointer ${
                  activeConversationId === conv.id
                    ? "bg-teal-50 text-teal-800 border border-teal-200"
                    : "hover:bg-slate-50 text-slate-700"
                }`}
                onClick={() => openConversation(conv.id)}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare size={14} className="flex-shrink-0 text-slate-400" />
                  <span className="truncate">{conv.title}</span>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteConversation(conv.id);
                  }}
                  className="text-slate-400 hover:text-red-600 p-1"
                  aria-label="Delete conversation"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Chat panel */}
      <div className="card lg:col-span-3 flex flex-col overflow-hidden">
        <div className="pb-3 mb-3 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h1 className="text-lg font-bold text-navy-900">Secure AI Chat</h1>
            <p className="text-xs text-slate-500">
              Answers are grounded only in your authorized, approved documents.
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-3">
            <ErrorMessage message={error} />
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          {messages.length === 0 ? (
            <div className="h-full flex items-center justify-center text-center text-sm text-slate-400">
              Ask a question about your uploaded documents to start a secure conversation.
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div key={msg.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[82%] rounded-xl px-4 py-3 text-sm whitespace-pre-wrap break-words ${
                      isUser
                        ? "bg-navy-900 text-white"
                        : "bg-slate-50 border border-slate-200 text-slate-800"
                    }`}
                  >
                    <p className={`text-xs font-semibold mb-1 ${isUser ? "text-teal-300" : "text-slate-500"}`}>
                      {isUser ? "You" : "RAGShield Assistant"}
                    </p>
                    {/* Safe plain-text rendering — never executes HTML/JS */}
                    <p>{msg.content}</p>

                    {msg.citations && msg.citations.length > 0 && (
                      <div className="mt-3 pt-2 border-t border-slate-200 flex flex-wrap gap-1.5">
                        {msg.citations.map((c, idx) => (
                          <span
                            key={`${c.documentId}-${idx}`}
                            className="inline-flex items-center text-xs bg-white border border-slate-200 text-slate-600 rounded px-2 py-0.5"
                            title={c.snippet || ""}
                          >
                            [{idx + 1}] {c.documentTitle} · p.{c.pageNumber}
                          </span>
                        ))}
                      </div>
                    )}

                    {msg.warnings &&
                      msg.warnings.map((w, idx) => <SecurityWarning key={idx} message={w} />)}
                  </div>
                </div>
              );
            })
          )}
          {sending && <LoadingSpinner size="sm" text="Searching authorized documents..." />}
          <div ref={bottomRef} />
        </div>

        <form onSubmit={handleSend} className="pt-3 mt-3 border-t border-slate-200 flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
            placeholder="Ask a question about your documents..."
            className="input flex-1"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="btn-primary flex items-center gap-1.5"
          >
            <Send size={15} />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
