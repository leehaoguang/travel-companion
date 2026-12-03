"use client";

import { Heart, Loader2, NotebookPen, Sparkles, ThumbsDown, X } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addNote, forgetMemory, setMemoryEnabled } from "@/app/style/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MemoryKind, MemorySource, styleSummary } from "@/lib/memory/learn";

type Row = { id: string; kind: MemoryKind; text: string; source: MemorySource };

const SOURCE_LABEL: Record<MemorySource, string> = {
  you: "you told us",
  quiz: "taste quiz",
  vote: "your vote",
  trip: "your trips",
};

const GROUPS: { kind: MemoryKind; title: string; icon: typeof Heart }[] = [
  { kind: "like", title: "You enjoy", icon: Heart },
  { kind: "avoid", title: "You'd rather avoid", icon: ThumbsDown },
  { kind: "note", title: "Good to know", icon: NotebookPen },
];

export function StyleView({
  enabled,
  summary,
  memories,
}: {
  enabled: boolean;
  summary: ReturnType<typeof styleSummary>;
  memories: Row[];
}) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) {
    start(async () => {
      const res = await fn();
      if (res.ok) done?.();
      else toast.error(res.error ?? "Something went wrong.");
    });
  }

  if (!enabled) {
    return (
      <div className="mt-6 rounded-xl border p-6 text-sm" data-testid="memory-off">
        <p>Memory is off. New plans won&apos;t use anything from your past trips, and nothing is being learned.</p>
        <Button className="mt-4" size="sm" disabled={pending} onClick={() => run(() => setMemoryEnabled(true))}>
          <Sparkles /> Turn memory on
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-6 flex flex-col gap-6" data-testid="style-view">
      <section className="rounded-xl border bg-primary/5 p-4 text-sm">
        <h2 className="flex items-center gap-2 font-medium">
          <Sparkles className="size-4 text-primary" aria-hidden /> At a glance
        </h2>
        {memories.length === 0 ? (
          <p className="mt-2 text-muted-foreground">
            Nothing yet. Save a trip, vote on stops or answer the taste quiz on a trip&apos;s Group tab, or add a note
            below. The more you plan, the more personal new plans get.
          </p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {summary.pace && <Chip>Pace: {summary.pace}</Chip>}
            {summary.loves.slice(0, 4).map((t) => (
              <Chip key={t}>{t}</Chip>
            ))}
            {summary.avoids.slice(0, 3).map((t) => (
              <Chip key={t}>{t}</Chip>
            ))}
            {summary.liked + summary.against > 0 && (
              <Chip>
                {summary.liked} 👍 · {summary.against} 👎 stops remembered
              </Chip>
            )}
          </ul>
        )}
        <Link href="/plan" className={`${buttonVariants({ size: "sm" })} mt-4`}>
          Plan a trip with your style
        </Link>
      </section>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => addNote(note),
            () => {
              setNote("");
              toast.success("Remembered");
            },
          );
        }}
      >
        <Input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={200}
          placeholder="Tell me something to remember, e.g. 'I don't eat pork' or 'I love night markets'"
          aria-label="Something to remember"
        />
        <Button type="submit" size="sm" disabled={pending || note.trim().length < 2}>
          {pending ? <Loader2 className="animate-spin" /> : null} Remember
        </Button>
      </form>

      {GROUPS.map(({ kind, title, icon: Icon }) => {
        const rows = memories.filter((m) => m.kind === kind);
        if (!rows.length) return null;
        return (
          <section key={kind}>
            <h2 className="flex items-center gap-2 text-sm font-medium">
              <Icon className="size-4" aria-hidden /> {title}
            </h2>
            <ul className="mt-2 divide-y rounded-xl border text-sm">
              {rows.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2" data-testid="memory">
                  <span className="min-w-0">
                    {m.text}
                    <span className="ml-2 text-xs text-muted-foreground">{SOURCE_LABEL[m.source]}</span>
                  </span>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={`Forget "${m.text}"`}
                    disabled={pending}
                    onClick={() => run(() => forgetMemory(m.id))}
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <section className="rounded-xl border p-4 text-sm">
        <h2 className="font-medium">Privacy</h2>
        <p className="mt-1 text-muted-foreground">
          Only you can see this page. Your travel style is never shown to the people you travel with, and it&apos;s
          never put on public trip pages. Turning memory off deletes everything here.
        </p>
        <Button
          className="mt-3"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => {
            if (window.confirm("Turn memory off and delete everything it has learned?"))
              run(() => setMemoryEnabled(false));
          }}
        >
          Turn memory off and delete it
        </Button>
      </section>
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <li className="rounded-full border bg-background px-2.5 py-1 text-xs">{children}</li>;
}
