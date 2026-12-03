"use client";

import { useChat } from "@ai-sdk/react";
import type { InferUITools, UIDataTypes, UIMessage } from "ai";
import { ArrowUp, Loader2, MapPinned, RotateCcw, Sparkles, Square, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Streamdown } from "streamdown";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { tools } from "@/lib/ai/tools";
import type { Itinerary } from "@/lib/itinerary/schema";
import { formatMoney } from "@/lib/money/format";

/** Chat messages typed with our tools, so `tool-planItinerary` parts have typed input/output. */
export type ChatMessage = UIMessage<unknown, UIDataTypes, InferUITools<typeof tools>>;

const SUGGESTIONS = [
  "5 days in Tokyo, $1,500, I love food and quiet places",
  "A relaxed weekend in Penang with my parents",
  "3 days in Kyoto for gardens and street food",
];

type Props = {
  /** Called whenever the AI produces a new itinerary. */
  onItinerary?: (itinerary: Itinerary) => void;
  /** Called when the user clicks "Show on map" on an itinerary card. */
  onShowItinerary?: (itinerary: Itinerary) => void;
  /** Lets the planner send messages too (e.g. "Fix this day"). */
  sendRef?: React.RefObject<((text: string) => void) | null>;
  /** Phase 6: shown when the signed-in person has a travel-style memory (null = nothing learned / signed out). */
  memory?: { count: number; enabled: boolean } | null;
};

export function ChatPanel({ onItinerary, onShowItinerary, sendRef, memory }: Props) {
  const [input, setInput] = useState("");
  const [useMemory, setUseMemory] = useState(true);
  const { messages, sendMessage, status, stop, regenerate } = useChat<ChatMessage>({
    onError: (e) => toast.error(e.message || "Something went wrong. Please try again."),
  });
  const bottom = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";

  // A reply can be cut off (e.g. the server hit its time limit) without any error event. Detect it:
  // the chat is idle, but the last turn has no answer or a plan that never finished.
  const last = messages.at(-1);
  const interrupted =
    !busy &&
    !!last &&
    (last.role === "user" ||
      (last.role === "assistant" &&
        last.parts.some(
          (p) => p.type === "tool-planItinerary" && (p.state === "input-streaming" || p.state === "input-available"),
        ) &&
        !last.parts.some((p) => p.type === "text" && p.text.trim())));
  const lastSeen = useRef<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run on every new message to keep the latest in view
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  // Push the newest finished itinerary up to the planner (map + day list).
  useEffect(() => {
    for (let mi = messages.length - 1; mi >= 0; mi--) {
      const parts = messages[mi].parts;
      for (let pi = parts.length - 1; pi >= 0; pi--) {
        const p = parts[pi];
        if (p.type === "tool-planItinerary" && p.state === "output-available") {
          if (lastSeen.current !== p.toolCallId) {
            lastSeen.current = p.toolCallId;
            onItinerary?.(p.output);
          }
          return;
        }
      }
    }
  }, [messages, onItinerary]);

  function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    sendMessage({ text: t }, { body: { useMemory } });
    setInput("");
  }
  if (sendRef) sendRef.current = send;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {memory?.enabled && memory.count > 0 && (
        <div
          data-testid="memory-chip"
          className="flex items-center justify-between gap-2 border-b bg-primary/5 px-4 py-1.5 text-xs"
        >
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="accent-primary"
              checked={useMemory}
              onChange={(e) => setUseMemory(e.target.checked)}
            />
            <Sparkles className="size-3.5 text-primary" aria-hidden />
            {useMemory ? "Personalised with your travel style" : "Not using your travel style for this chat"}
          </label>
          <Link href="/style" className="text-muted-foreground underline-offset-2 hover:underline">
            See what I know
          </Link>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" aria-live="polite">
        {messages.length === 0 ? (
          <div className="mx-auto max-w-md pt-8">
            <h1 className="text-xl font-semibold">Where to next?</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Tell me where you want to go, for how long, and what you enjoy. I&apos;ll draw a day-by-day plan on the
              map.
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
            {messages.map((m) =>
              m.role === "user" ? (
                <li
                  key={m.id}
                  data-role="user"
                  className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-3.5 py-2 text-sm text-primary-foreground"
                >
                  {m.parts.map((p) => (p.type === "text" ? p.text : "")).join("")}
                </li>
              ) : (
                <li key={m.id} data-role="assistant" className="flex max-w-[95%] flex-col gap-3">
                  {m.parts.map((p, i) => {
                    const key = `${m.id}-${i}`;
                    if (p.type === "text") {
                      return (
                        <Streamdown
                          key={key}
                          className="text-sm leading-relaxed"
                          isAnimating={status === "streaming" && m.id === messages.at(-1)?.id}
                        >
                          {p.text}
                        </Streamdown>
                      );
                    }
                    if (p.type === "tool-planItinerary") {
                      if (p.state === "output-available") {
                        return <ItineraryCard key={key} itinerary={p.output} onShow={onShowItinerary} />;
                      }
                      if (p.state === "output-error") {
                        // The AI usually fixes its own mistake in a later step; only show an error if it didn't.
                        const recovered = m.parts
                          .slice(i + 1)
                          .some((q) => q.type === "tool-planItinerary" && q.state !== "output-error");
                        if (recovered) return null;
                        const stillWorking = status === "streaming" && m.id === messages.at(-1)?.id;
                        if (stillWorking) {
                          return (
                            <p
                              key={key}
                              className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-muted-foreground"
                            >
                              <Loader2 className="size-4 animate-spin" /> Tidying up the plan…
                            </p>
                          );
                        }
                        return (
                          <p key={key} className="flex items-center gap-2 text-sm text-destructive">
                            <TriangleAlert className="size-4" /> I couldn&apos;t build that itinerary. Try rephrasing?
                          </p>
                        );
                      }
                      if (interrupted && m.id === last?.id) return null; // shown as the "cut off" notice below
                      return (
                        <p
                          key={key}
                          className="flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-muted-foreground"
                        >
                          <Loader2 className="size-4 animate-spin" />
                          {p.state === "input-streaming"
                            ? "Planning your days… (longer trips take up to a minute)"
                            : "Finding every place on the map…"}
                        </p>
                      );
                    }
                    return null;
                  })}
                </li>
              ),
            )}
            {status === "submitted" && <li className="text-sm text-muted-foreground">Thinking…</li>}
            {interrupted && (
              <li
                data-testid="interrupted"
                className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
              >
                <span>That reply got cut off before it finished.</span>
                <Button size="sm" variant="outline" onClick={() => regenerate({ body: { useMemory } })}>
                  <RotateCcw /> Try again
                </Button>
              </li>
            )}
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
            placeholder={messages.length ? "Ask for changes, e.g. 'make day 2 more relaxed'…" : "Describe your trip…"}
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
          AI can make mistakes. Check prices and opening hours. Don&apos;t share sensitive personal information.
        </p>
      </form>
    </div>
  );
}

function ItineraryCard({ itinerary, onShow }: { itinerary: Itinerary; onShow?: (it: Itinerary) => void }) {
  const { stats } = itinerary;
  return (
    <div data-testid="itinerary-card" className="rounded-xl border bg-card p-3 text-sm">
      <div className="flex items-start gap-3">
        <MapPinned className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{itinerary.title}</p>
          <p className="text-xs text-muted-foreground">
            {itinerary.days.length} {itinerary.days.length === 1 ? "day" : "days"} · {stats.places} places ·{" "}
            {stats.located + stats.approximate} on the map · ≈{formatMoney(stats.estTotal, itinerary.currency)} pp
            {stats.retimed ? ` · ${stats.retimed} ${stats.retimed === 1 ? "time" : "times"} adjusted for travel` : ""}
          </p>
        </div>
      </div>
      {onShow && (
        <Button size="sm" variant="outline" className="mt-3 w-full" onClick={() => onShow(itinerary)}>
          Show on map
        </Button>
      )}
    </div>
  );
}
