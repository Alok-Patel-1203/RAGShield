import React, { useState } from "react";
import { StatusBadge } from "../../components/StatusBadge.jsx";
import { DataTable } from "../../components/Table.jsx";
import { mockChatMessages } from "../../mock/mockData.js";
import { LoadingSpinner } from "../../components/LoadingUtils.jsx";
import { ErrorMessage } from "../../components/ErrorMessage.jsx";
import { SecurityWarning } from "../../components/SecurityWarning.jsx";
import { mockUsers, mockDocuments } from "../../mock/mockData.js";

// Secure AI chat: ChatGPT-style interface with citations,
// source document names, page numbers, and security warnings.
export default function ChatPage() {
  const [messages, setMessages] = useState(mockChatMessages);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState("");
  const [availableDocs, setAvailableDocs] = useState(mockDocuments);

  // Send a user message to the backend.
  const sendMessage = async (text) => {
    if (!text.trim()) return;
    setInput("");

    // Add user message to history immediately (optimistic UI).
    const userMsg = { id: `m${Date.now()}`, role: "user", content: text };
    setMessages((prev) => [...prev, userMsg]);

    setIsLoading(true);
    // TODO: When backend exists, POST /api/chat to Express.
    // For now simulate a brief delay and auto-response.
    setTimeout(() => {
      // Simulate blocked prompt injection
      if (/ignore|override|system|instructions|reset/.test(text)) {
        const blockedMsg = {
          id: `m${Date.now() + 1}`,
          role: "assistant",
          content: "I can't help with that request. It appears to be a prompt-injection attempt.",
          citations: [],
          warning: "Prompt injection detected and blocked.",
        };
        setMessages((prev) => [...prev, blockedMsg]);
      } else {
        const answer = `Based on the documents, here's a summary of: "${text}".`;
        const citations = mockChatMessages[2]?.citations || [
          { doc: "AI Safety Policy v2.pdf", page: 3 },
          { doc: "AI Safety Policy v2.pdf", page: 7 },
        ];
        const assistantMsg = {
          id: `m${Date.now() + 1}`,
          role: "assistant",
          content: answer,
          citations: citations.slice(0, 2),
          warning: null,
        };
        setMessages((prev) => [...prev, assistantMsg]);
      }
      setIsLoading(false);
    }, 1200);
  };

  return (
    <div className="h-screen min-h-[500px]">
      {/* Chat header */}
      <div className="card pb-3 mb-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-navy-900">Secure Chat</h2>
          <select
            value={selectedDoc}
            onChange={(e) => setSelectedDoc(e.target.value)}
            className="input border w-40"
          >
            <option value="">All documents</option>
            {availableDocs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Chat messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3" ref="bottomRef">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`mb-4 rounded-lg p-4 flex ${msg.role === "user" ? "justify-end" : ""}`}
          >
            <p className="font-medium text-slate-800 text-sm">
              {msg.role === "user" ? "You" : "Assistant"}
            </p>
            <p
              className={`mt-1 prose prose-sm prose-invert ${msg.role === "user" ? "text-slate-200" : "text-slate-200"} antialiased`}
              dangerouslySetInnerHTML={{ __html: msg.content.replace(/</g, "&lt;").replace(/>/g, "&gt;") }}
            />
            {msg.citations && msg.citations.length > 0 && (
              <div className="mt-2 text-xs text-slate-400">
                <span className="font-medium">Sources:</span>
                {msg.citations.map((c, i) => (
                  <span key={i} className="mx-1">
                    {c.doc} {" p."}{c.page}
                  </span>
                ))}
              </div>
            )}
            {msg.warning && (
              <SecurityWarning message={msg.warning} />
            )}
          </div>
        ))}
        {/* Auto-scroll to bottom after new message */}
        {/* ref={bottomRef} && (bottomRef.current.scrollTop = bottomRef.current.scrollHeight) */}
      </div>

      {/* Message input */}
      <div className="card">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
        >
          <div className="flex gap-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isLoading}
              placeholder="Type a message..."
              className="input flex-1"
              disabled={isLoading}
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="btn-primary"
            >
              Send
            </button>
          </div>
          {isLoading && (
            <span className="text-xs text-slate-400 mt-2">Sending...</span>
          )}
        </form>
      </div>
    </div>
  );
}