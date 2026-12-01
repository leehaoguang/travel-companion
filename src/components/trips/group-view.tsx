"use client";

import { Check, Eye, Heart, Loader2, Pencil, Plus, Sparkles, ThumbsDown, X } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { dismissProposal, savePreferences } from "@/app/trips/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type GroupFairness, groupFairness } from "@/lib/group/fairness";
import {
  DEALBREAKER_PRESETS,
  INTEREST_LABELS,
  INTERESTS,
  NEUTRAL,
  PACES,
  type Preferences,
  type Traveller,
} from "@/lib/group/preferences";
import type { Itinerary } from "@/lib/itinerary/schema";
import { cn } from "@/lib/utils";
import { Avatar } from "./people-view";
import { type Member, type Proposal, toProposal } from "./types";

type Props = {
  tripId: string;
  me: string;
  isOwner: boolean;
  members: Member[];
  itinerary: Itinerary;
  prefs: Map<string, Preferences>;
  downvotes: Map<string, Set<string>>;
  proposals: Proposal[];
  onPrefsSaved: (userId: string, p: Preferences) => void;
  onProposal: (p: Proposal) => void;
  onPreview: (id: string) => void;
  onApply: (id: string) => void;
  applying: boolean;
  demo?: boolean;
};

/** Phase 4 "Group" tab: everyone's tastes → how fair the plan is → re-plan for the group → owner approves. */
export function GroupView(props: Props) {
  const { members, itinerary, prefs, downvotes, me } = props;
  const travellers: Traveller[] = useMemo(
    () => members.map((m) => ({ userId: m.userId, name: m.name.split(" ")[0], prefs: prefs.get(m.userId) ?? null })),
    [members, prefs],
  );
  const fairness = useMemo(() => groupFairness(itinerary, travellers, downvotes), [itinerary, travellers, downvotes]);
  const answered = travellers.filter((t) => t.prefs).length;

  return (
    <div className="space-y-5 text-sm" data-testid="group-view">
      <FairnessCard fairness={fairness} members={members} answered={answered} />
      <Quiz
        tripId={props.tripId}
        currency={itinerary.currency}
        initial={prefs.get(me) ?? null}
        demo={props.demo}
        onSaved={(p) => props.onPrefsSaved(me, p)}
      />
      <Replan {...props} answered={answered} />
    </div>
  );
}

function scoreColor(s: number) {
  return s >= 75 ? "bg-emerald-500" : s >= 55 ? "bg-amber-500" : "bg-rose-500";
}

function FairnessCard({
  fairness,
  members,
  answered,
}: {
  fairness: GroupFairness;
  members: Member[];
  answered: number;
}) {
  return (
    <section aria-label="How fair is this plan" data-testid="fairness">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="font-medium">How fair is this plan?</h3>
        <span className="text-xs text-muted-foreground">
          {answered}/{members.length} answered the quiz
        </span>
      </div>
      <p className="mb-3 text-xs text-muted-foreground">
        Fair for everyone: <strong className="text-foreground tabular-nums">{fairness.score}/100</strong>. That's the
        score of the least-served person, so no one gets left out.
      </p>
      <ul className="space-y-2.5">
        {fairness.people.map((p) => {
          const m = members.find((x) => x.userId === p.userId);
          const details = !p.answered
            ? ["hasn't done the quiz yet"]
            : [
                `${p.highlights} ${p.highlights === 1 ? "stop" : "stops"} they love`,
                p.overBudget ? "over their budget" : null,
                p.paceNote,
                p.missing.length ? `little ${p.missing.join(" / ").toLowerCase()}` : null,
                p.dislikedStops ? `${p.dislikedStops} stop(s) they voted against` : null,
              ].filter(Boolean);
          return (
            <li key={p.userId} className="flex items-start gap-2.5">
              {m && <Avatar member={m} size={26} />}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{p.name}</span>
                  <span className="text-xs tabular-nums">{p.score}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className={cn("h-full rounded-full", scoreColor(p.score))} style={{ width: `${p.score}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{details.join(" · ")}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const LEVELS = [
  { v: 0 as const, label: "Not for me", Icon: ThumbsDown },
  { v: 1 as const, label: "Fine", Icon: Check },
  { v: 2 as const, label: "Love it", Icon: Heart },
];

function Quiz({
  tripId,
  currency,
  initial,
  demo,
  onSaved,
}: {
  tripId: string;
  currency: string;
  initial: Preferences | null;
  demo?: boolean;
  onSaved: (p: Preferences) => void;
}) {
  const [editing, setEditing] = useState(initial === null);
  const [p, setP] = useState<Preferences>(initial ?? NEUTRAL);
  const [budget, setBudget] = useState(initial?.dailyBudget?.toString() ?? "");
  const [custom, setCustom] = useState("");
  const [saving, start] = useTransition();

  function toggleDealbreaker(d: string) {
    setP((x) => ({
      ...x,
      dealbreakers: x.dealbreakers.includes(d)
        ? x.dealbreakers.filter((y) => y !== d)
        : [...x.dealbreakers, d].slice(0, 8),
    }));
  }

  function save() {
    const n = budget.trim() === "" ? null : Number(budget);
    if (n !== null && (!Number.isFinite(n) || n < 0)) return void toast.error("Budget must be a number.");
    const next = { ...p, dailyBudget: n };
    start(async () => {
      if (!demo) {
        const res = await savePreferences(tripId, next);
        if (!res.ok) return void toast.error(res.error);
      }
      onSaved(next);
      setEditing(false);
      toast.success("Saved. The plan's fairness is updated.");
    });
  }

  if (!editing && initial) {
    const loves = INTERESTS.filter((k) => initial.interests[k] === 2).map((k) => INTEREST_LABELS[k]);
    return (
      <section aria-label="Your tastes" className="rounded-lg border p-3">
        <div className="flex items-center justify-between">
          <h3 className="font-medium">Your tastes</h3>
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            <Pencil /> Edit
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {initial.pace} pace
          {initial.dailyBudget != null ? ` · ${initial.dailyBudget} ${currency}/day` : ""}
          {loves.length ? ` · loves ${loves.join(", ").toLowerCase()}` : ""}
          {initial.dealbreakers.length ? ` · ${initial.dealbreakers.join(", ")}` : ""}
        </p>
      </section>
    );
  }

  return (
    <section aria-label="Your tastes" className="rounded-lg border p-3" data-testid="quiz">
      <h3 className="font-medium">Your tastes (30 seconds)</h3>
      <p className="mb-3 text-xs text-muted-foreground">Only people on this trip can see your answers.</p>

      <p className="mb-1 text-xs font-medium">Pace</p>
      <div className="mb-3 grid grid-cols-3 gap-1">
        {PACES.map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={p.pace === x}
            onClick={() => setP({ ...p, pace: x })}
            className={cn(
              "rounded-md border py-1.5 text-xs capitalize",
              p.pace === x ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted",
            )}
          >
            {x}
          </button>
        ))}
      </div>

      <p className="mb-1 text-xs font-medium">What do you enjoy?</p>
      <ul className="mb-3 space-y-1">
        {INTERESTS.map((k) => (
          <li key={k} className="flex items-center justify-between gap-2">
            <span className="text-xs">{INTEREST_LABELS[k]}</span>
            <span className="flex gap-0.5">
              {LEVELS.map(({ v, label, Icon }) => (
                <button
                  key={v}
                  type="button"
                  title={label}
                  aria-label={`${INTEREST_LABELS[k]}: ${label}`}
                  aria-pressed={p.interests[k] === v}
                  onClick={() => setP({ ...p, interests: { ...p.interests, [k]: v } })}
                  className={cn(
                    "rounded-md p-1.5",
                    p.interests[k] === v
                      ? v === 2
                        ? "bg-rose-500/15 text-rose-600"
                        : v === 0
                          ? "bg-muted text-foreground"
                          : "bg-primary/10 text-primary"
                      : "text-muted-foreground/60 hover:bg-muted",
                  )}
                >
                  <Icon className="size-3.5" />
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>

      <label htmlFor="quiz-budget" className="mb-3 block text-xs font-medium">
        Daily budget per person ({currency}, for activities and food; optional)
        <Input
          id="quiz-budget"
          inputMode="decimal"
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
          placeholder="No limit"
          className="mt-1 h-8"
          aria-label="Daily budget"
        />
      </label>

      <p className="mb-1 text-xs font-medium">Dealbreakers</p>
      <div className="mb-2 flex flex-wrap gap-1">
        {[...new Set([...DEALBREAKER_PRESETS, ...p.dealbreakers])].map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={p.dealbreakers.includes(d)}
            onClick={() => toggleDealbreaker(d)}
            className={cn(
              "rounded-full border px-2 py-0.5 text-xs",
              p.dealbreakers.includes(d)
                ? "border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                : "hover:bg-muted",
            )}
          >
            {d}
          </button>
        ))}
      </div>
      <form
        className="mb-3 flex gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          const d = custom.trim().slice(0, 60);
          if (d && !p.dealbreakers.includes(d)) toggleDealbreaker(d);
          setCustom("");
        }}
      >
        <Input
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          placeholder="Add your own, e.g. no spicy food"
          className="h-8"
          aria-label="Add a dealbreaker"
        />
        <Button type="submit" size="sm" variant="outline" aria-label="Add">
          <Plus />
        </Button>
      </form>

      <div className="flex gap-2">
        <Button size="sm" onClick={save} disabled={saving} data-testid="save-quiz">
          {saving ? <Loader2 className="animate-spin" /> : <Check />} Save my answers
        </Button>
        {initial && (
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Cancel
          </Button>
        )}
      </div>
    </section>
  );
}

function Replan({
  tripId,
  me,
  isOwner,
  members,
  proposals,
  onProposal,
  onPreview,
  onApply,
  applying,
  answered,
  demo,
}: Props & { answered: number }) {
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [dismissing, startDismiss] = useTransition();
  const pending = proposals.filter((p) => p.status === "pending");
  const nameOf = (id: string) => members.find((m) => m.userId === id)?.name.split(" ")[0] ?? "Someone";

  async function replan() {
    setBusy(true);
    try {
      const res = await fetch("/api/replan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tripId, instruction: instruction.trim() || null }),
      });
      const json = await res.json().catch(() => ({}));
      const p = res.ok ? toProposal(json.proposal ?? {}) : null;
      if (!p) return void toast.error(json.error ?? "Couldn't re-plan. Please try again.");
      onProposal(p);
      setInstruction("");
      onPreview(p.id);
      toast.success(isOwner ? "New plan ready. Preview it, then apply." : "Suggestion sent to the trip owner.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Re-plan for the group" className="space-y-3">
      <div>
        <h3 className="font-medium">Re-plan for the group</h3>
        <p className="text-xs text-muted-foreground">
          The AI uses everyone's quiz answers and 👍/👎 votes to make one plan that's fair to all {members.length}.
          {isOwner
            ? " You approve it before anything changes."
            : " The trip owner approves it before anything changes."}
        </p>
      </div>
      {answered === 0 && (
        <p className="rounded-md bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300">
          Tip: ask everyone to do the quiz first (People tab → invite link).
        </p>
      )}
      <Textarea
        value={instruction}
        onChange={(e) => setInstruction(e.target.value)}
        maxLength={300}
        rows={2}
        placeholder="Anything else? e.g. more street food, a slow last day"
        aria-label="Anything else for the re-plan"
      />
      <Button onClick={replan} disabled={busy} className="w-full" data-testid="replan">
        {busy ? (
          <>
            <Loader2 className="animate-spin" /> Re-planning for {members.length}… (about 30–60 s)
          </>
        ) : (
          <>
            <Sparkles /> Re-plan for the group
          </>
        )}
      </Button>

      {pending.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium">Suggested plans</p>
          <ul className="space-y-2" data-testid="proposals">
            {pending.map((p) => (
              <li key={p.id} className="rounded-lg border p-2.5">
                <p className="text-xs">
                  <strong>{p.createdBy === me ? "You" : nameOf(p.createdBy)}</strong> asked for a group re-plan
                  {p.fairnessBefore != null && p.fairnessAfter != null && (
                    <>
                      {" "}
                      · fairness{" "}
                      <span className="tabular-nums">
                        {p.fairnessBefore} → <strong>{p.fairnessAfter}</strong>
                      </span>
                    </>
                  )}
                </p>
                {p.instruction && <p className="mt-0.5 text-xs text-muted-foreground">"{p.instruction}"</p>}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => onPreview(p.id)}>
                    <Eye /> Preview
                  </Button>
                  {isOwner && (
                    <Button size="sm" onClick={() => onApply(p.id)} disabled={applying}>
                      <Check /> Apply
                    </Button>
                  )}
                  {(isOwner || p.createdBy === me) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={dismissing}
                      onClick={() =>
                        startDismiss(async () => {
                          if (!demo) {
                            const res = await dismissProposal(p.id);
                            if (!res.ok) return void toast.error(res.error);
                          }
                          onProposal({ ...p, status: "dismissed" });
                        })
                      }
                    >
                      <X /> Dismiss
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
