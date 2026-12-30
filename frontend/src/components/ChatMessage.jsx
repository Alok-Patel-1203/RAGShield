import { User, Bot } from "lucide-react";
import { SecurityWarning } from "./SecurityWarning.jsx";

// Renders one chat message.
//
// SECURITY: model-generated text is UNTRUSTED data. We render it as plain text
// with {content}, so React automatically escapes any HTML or JavaScript the
// model produced. We never use dangerouslySetInnerHTML for chat content, and
// we never evaluate model output.
export default function ChatMessage({ message }) {
  const isUser = message.role === "user";

  return (
    <div className={`flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
      <div
        className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
          isUser ? "bg-navy-900 text-white" : "bg-teal-600 text-white"
        }`}
      >
        {isUser ? <User size={16} /> : <Bot size={16} />}
      </div>

      <div className={`max-w-[75%] ${isUser ? "items-end" : ""}`}>
        <div
          className={`rounded-xl px-4 py-3 text-sm whitespace-pre-wrap break-words ${
            isUser
              ? "bg-navy-900 text-white"
              : "bg-white border border-slate-200 text-slate-800"
          }`}
        >
          {/* Plain text rendering - React escapes HTML automatically. */}
          {message.content}
        </div>

        {/* Source citations: document name + page number, re-checked by the backend */}
        {message.citations && message.citations.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {message.citations.map((c, i) => (
              <span
                key={i}
                className="inline-flex items-center text-xs bg-slate-100 text-slate-600 rounded px-2 py-0.5"
              >
                {c.doc} · p.{c.page}
              </span>
            ))}
          </div>
        )}

        {/* Security warning attached by the backend guardrails */}
        {message.warning && <SecurityWarning message={message.warning} />}
      </div>
    </div>
  );
}
