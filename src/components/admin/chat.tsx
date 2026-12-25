"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses } from "ai";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { Button, cx } from "@/components/ui";
import { TOOL_LABELS } from "@/lib/assistant/tool-labels";

const SUGGESTIONS = [
  "What is on the site right now?",
  "Write a draft blog post about our latest event.",
  "Which pages are missing a search description?",
];

/** Turns web addresses in the assistant's text into links, and leaves the rest as plain text. */
function Linked({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)<>"']+[^\s)<>"'.,;:!?])/g);
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <a key={index} href={part} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
        {part}
      </a>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}

/** What a tool was asked to do, in a line a person can check before approving. */
function describeInput(input: unknown): string {
  if (typeof input !== "object" || input === null) return "";
  return Object.entries(input as Record<string, unknown>)
    .map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(", ")
    .slice(0, 400);
}

function errorText(error: Error): string {
  try {
    const parsed = JSON.parse(error.message) as { error?: string };
    if (parsed.error) return parsed.error;
  } catch {
    // Not JSON: fall through to the general message.
  }
  return "Something went wrong. Please try again.";
}

type ToolPart = {
  type: "dynamic-tool";
  toolName: string;
  toolCallId: string;
  state: string;
  input?: unknown;
  errorText?: string;
  approval?: { id: string; approved?: boolean };
};

export function Chat({ assistantName, personName }: { assistantName: string; personName: string }) {
  const router = useRouter();
  const { messages, sendMessage, status, error, stop, addToolApprovalResponse, setMessages, clearError } = useChat({
    transport: new DefaultChatTransport({ api: "/api/admin/chat" }),
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    // The lists and editors behind the chat should show what it changed.
    onFinish: () => router.refresh(),
  });
  const [input, setInput] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

  const send = (text: string) => {
    const clean = text.trim();
    if (!clean || busy) return;
    clearError();
    void sendMessage({ text: clean });
    setInput("");
  };

  return (
    <div className="flex min-h-[60vh] flex-col gap-4">
      <div
        role="log"
        aria-label="Conversation"
        aria-live="polite"
        className="flex flex-1 flex-col gap-4 rounded-card border border-line bg-surface p-5"
      >
        {messages.length === 0 ? (
          <div className="flex flex-col gap-3">
            <p className="text-body">
              Ask for a change in your own words. New work is saved as a draft, and you are asked before anything is
              published.
            </p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <Button key={suggestion} type="button" small variant="outline" onClick={() => send(suggestion)}>
                  {suggestion}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
        {messages.map((message) => (
          <div
            key={message.id}
            className={cx(
              "flex max-w-[52rem] flex-col gap-2 rounded-control px-4 py-3",
              message.role === "user" ? "self-end bg-ink text-white" : "self-start bg-tint text-ink",
            )}
          >
            <p className={cx("text-sm font-semibold", message.role === "user" ? "text-white/80" : "text-muted")}>
              {message.role === "user" ? personName : assistantName}
            </p>
            {message.parts.map((part, index) => {
              if (part.type === "text") {
                return (
                  <p key={index} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                    <Linked text={part.text} />
                  </p>
                );
              }
              if (part.type !== "dynamic-tool") return null;
              const tool = part as unknown as ToolPart;
              const label = TOOL_LABELS[tool.toolName] ?? tool.toolName;
              if (tool.state === "approval-requested" && tool.approval) {
                const approvalId = tool.approval.id;
                return (
                  <div key={tool.toolCallId} className="flex flex-col gap-3 rounded-control border-[1.5px] border-ink bg-surface p-4">
                    <p className="font-semibold">Please confirm: {label.toLowerCase()}</p>
                    <p className="text-sm text-body [overflow-wrap:anywhere]">{describeInput(tool.input)}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" small variant="dark" onClick={() => void addToolApprovalResponse({ id: approvalId, approved: true })}>
                        Yes, go ahead
                      </Button>
                      <Button type="button" small variant="outline" onClick={() => void addToolApprovalResponse({ id: approvalId, approved: false })}>
                        No, do not
                      </Button>
                    </div>
                  </div>
                );
              }
              const outcome =
                tool.state === "output-available"
                  ? "done"
                  : tool.state === "output-error"
                    ? "did not work"
                    : tool.state === "output-denied"
                      ? "not done, as you asked"
                      : "working…";
              return (
                <p key={tool.toolCallId} className="text-sm text-muted">
                  {label}: {outcome}
                </p>
              );
            })}
          </div>
        ))}
        {status === "submitted" ? <p className="text-sm text-muted">Thinking…</p> : null}
        {error ? (
          <p role="alert" className="rounded-control bg-bad-tint px-4 py-3 font-semibold text-bad">
            {errorText(error)}
          </p>
        ) : null}
        <div ref={end} />
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          send(input);
        }}
      >
        <div className="flex min-w-64 flex-1 flex-col gap-1.5">
          <label htmlFor={inputId} className="text-[15px] font-semibold">
            Your message
          </label>
          <textarea
            id={inputId}
            value={input}
            rows={2}
            maxLength={4000}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                send(input);
              }
            }}
            placeholder="For example: add next month's workshop to the events page"
            className="w-full rounded-control border-[1.5px] border-control-line bg-surface px-3.5 py-2.5 text-base text-ink placeholder:text-muted"
          />
        </div>
        {busy ? (
          <Button type="button" variant="outline" onClick={() => void stop()}>
            Stop
          </Button>
        ) : (
          <Button type="submit" variant="dark" disabled={input.trim() === ""}>
            Send
          </Button>
        )}
        {messages.length > 0 && !busy ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setMessages([]);
              clearError();
            }}
          >
            Start over
          </Button>
        ) : null}
      </form>
      <p className="text-sm text-muted">
        The conversation is not saved. What you write is sent to the AI service the site uses. Changes the assistant
        makes are listed under Activity.
      </p>
    </div>
  );
}
