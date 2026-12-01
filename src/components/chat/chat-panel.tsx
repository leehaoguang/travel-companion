"use client";

import { useChat } from "@ai-sdk/react";
import { ArrowUp, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Streamdown } from "streamdown";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

const SUGGESTIONS = [
  "5 days in Tokyo, $1,500, I love food and quiet places",
  "A relaxed weekend in Penang with my parents",
  "Backpacking Vietnam north to south in 2 weeks",
];

export function ChatPanel() {
  const [input, setInput] = useState("");
  const { messages, sendMessage, status, stop } = useChat({
    onError: (e) => toast.error(e.message || "Something went wrong. Please try again."),
  });
  const bottom = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run on every new message to keep the latest in view
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    sendMessage({ text: t });
    setInput("");
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-md pt-8">
            <h1 className="text-xl font-semibold">Where to next?</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Tell me where you want to go, for how long, and what you enjoy.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="rounded-lg border px-3 py-2 text-left text-sm hover:bg-muted"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ul className="flex flex-col gap-4">
            {messages.map((m) => (
              <li
                key={m.id}
                data-role={m.role}
                className={
                  m.role === "user"
                    ? "ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-sm text-primary-foreground"
                    : "max-w-[95%]"
                }
              >
                {m.role === "user" ? (
                  m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")
                ) : (
                  <Streamdown
                    className="text-sm leading-relaxed"
                    isAnimating={status === "streaming" && m.id === messages.at(-1)?.id}
                  >
                    {m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}
                  </Streamdown>
                )}
              </li>
            ))}
            {status === "submitted" && <li className="text-sm text-muted-foreground">Thinking…</li>}
          </ul>
        )}
        <div ref={bottom} />
      </div>

      <form
        className="border-t p-3"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <div className="relative">
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
            placeholder="Describe your trip…"
            aria-label="Message"
            rows={2}
            maxLength={2000}
            className="resize-none pr-12"
          />
          {busy ? (
            <Button
              type="button"
              size="icon"
              variant="secondary"
              aria-label="Stop"
              onClick={stop}
              className="absolute right-2 bottom-2"
            >
              <Square />
            </Button>
          ) : (
            <Button
              type="submit"
              size="icon"
              aria-label="Send"
              disabled={!input.trim()}
              className="absolute right-2 bottom-2"
            >
              <ArrowUp />
            </Button>
          )}
        </div>
        <p className="mt-2 text-center text-[11px] text-muted-foreground">
          AI can make mistakes. Don&apos;t share sensitive personal information.
        </p>
      </form>
    </div>
  );
}
