"use client";

import { ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { applyProposal, deleteTrip } from "@/app/trips/actions";
import { ItineraryPanel } from "@/components/itinerary/itinerary-panel";
import { useHealthCheck } from "@/components/itinerary/use-health-check";
import { TripMap } from "@/components/map/trip-map";
import { Button } from "@/components/ui/button";
import { type Preferences, toPreferences } from "@/lib/group/preferences";
import type { Itinerary, Place } from "@/lib/itinerary/schema";
import type { Journal } from "@/lib/journal/write";
import { tripDayFor } from "@/lib/live/today";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { ExpensesView } from "./expenses-view";
import { GroupView } from "./group-view";
import { JournalView } from "./journal-view";
import { Avatar, PeopleView } from "./people-view";
import { TodayView } from "./today-view";
import {
  type Expense,
  type Member,
  type PhotoRow,
  type Proposal,
  toExpense,
  toMember,
  toProposal,
  toVote,
  type Vote,
} from "./types";

type Props = {
  id: string;
  itinerary: Itinerary;
  me: string;
  isOwner: boolean;
  initialMembers: Member[];
  initialExpenses: Expense[];
  initialVotes: Vote[];
  initialPrefs?: { userId: string; prefs: Preferences }[];
  initialProposals?: Proposal[];
  /** Phase 6: the travel journal, photos, and the public page's link (if shared) */
  initialJournal?: Journal | null;
  initialPhotos?: PhotoRow[];
  initialShareSlug?: string | null;
  /** demo mode (test/preview route): no Realtime, votes stay local */
  demo?: boolean;
};

/**
 * A saved trip, shared with the group: map + plan (with votes), Money (expenses, settle up),
 * People (members, invites). Changes from other members arrive live through Supabase Realtime.
 */
export function TripView({
  id,
  itinerary,
  me,
  isOwner,
  initialMembers,
  initialExpenses,
  initialVotes,
  initialPrefs = [],
  initialProposals = [],
  initialJournal = null,
  initialPhotos = [],
  initialShareSlug = null,
  demo = false,
}: Props) {
  const router = useRouter();
  const [activeDay, setActiveDay] = useState<number | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [open, setOpen] = useState(true);
  const [wide, setWide] = useState(true);
  const [members, setMembers] = useState(initialMembers);
  const [expenses, setExpenses] = useState(initialExpenses);
  const [votes, setVotes] = useState(initialVotes);
  const [online, setOnline] = useState<Set<string>>(new Set([me]));
  const [deleting, startDelete] = useTransition();
  // Phase 4: the saved plan can be replaced by an applied suggestion; a suggestion can be previewed first.
  const [plan, setPlan] = useState(itinerary);
  useEffect(() => setPlan(itinerary), [itinerary]);
  const [prefs, setPrefs] = useState(() => new Map(initialPrefs.map((p) => [p.userId, p.prefs])));
  const [proposals, setProposals] = useState(initialProposals);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [view, setView] = useState("plan");
  const [applying, startApply] = useTransition();
  const preview = proposals.find((p) => p.id === previewId && p.status === "pending") ?? null;
  const shown = preview?.itinerary ?? plan;
  const { report: health, checking } = useHealthCheck(shown);

  const upsertProposal = useCallback((p: Proposal) => {
    setProposals((all) => [p, ...all.filter((x) => x.id !== p.id)]);
  }, []);

  const reloadVotes = useCallback(async () => {
    const { data } = await createClient().from("place_votes").select("place_id, user_id, value").eq("trip_id", id);
    if (data) setVotes(data.map((r) => toVote(r as Record<string, unknown>)));
  }, [id]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    setWide(mq.matches);
    setOpen(mq.matches);
  }, []);

  const reloadMembers = useCallback(async () => {
    const { data } = await createClient()
      .from("trip_members")
      .select("user_id, role, profiles(display_name, avatar_url)")
      .eq("trip_id", id);
    if (data) setMembers(data.map(toMember));
  }, [id]);

  // Live updates: votes, expenses and members (Postgres changes, filtered by RLS) + who's here (presence)
  // on a private "trip:<id>" channel that only members may join.
  useEffect(() => {
    if (demo) return;
    const supabase = createClient();
    let cancelled = false;
    const filter = `trip_id=eq.${id}`;
    const channel = supabase.channel(`trip:${id}`, { config: { private: true, presence: { key: me } } });

    channel
      .on("postgres_changes", { event: "*", schema: "public", table: "place_votes", filter }, (p) => {
        if (p.eventType === "DELETE") {
          const old = p.old as Record<string, unknown>;
          setVotes((v) => v.filter((x) => !(x.placeId === old.place_id && x.userId === old.user_id)));
        } else {
          const nv = toVote(p.new as Record<string, unknown>);
          setVotes((v) => [...v.filter((x) => !(x.placeId === nv.placeId && x.userId === nv.userId)), nv]);
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "expenses", filter }, (p) => {
        if (p.eventType === "DELETE") {
          const old = p.old as Record<string, unknown>;
          setExpenses((e) => e.filter((x) => x.id !== old.id));
        } else {
          const ne = toExpense(p.new as Record<string, unknown>);
          setExpenses((e) =>
            [...e.filter((x) => x.id !== ne.id), ne].sort((a, b) => b.spentOn.localeCompare(a.spentOn)),
          );
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "trip_members", filter }, () => {
        reloadMembers();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "trip_preferences", filter }, (p) => {
        const row = (p.eventType === "DELETE" ? p.old : p.new) as Record<string, unknown>;
        const userId = String(row.user_id);
        setPrefs((m) => {
          const next = new Map(m);
          if (p.eventType === "DELETE") next.delete(userId);
          else next.set(userId, toPreferences(row as Parameters<typeof toPreferences>[0]));
          return next;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "trip_proposals", filter }, (p) => {
        const np = p.eventType === "DELETE" ? null : toProposal(p.new as Record<string, unknown>);
        if (!np) return;
        upsertProposal(np);
        // Someone (the owner) applied a suggestion: load the new plan and the votes that carried over.
        if (np.status === "applied") {
          router.refresh();
          reloadVotes();
        }
      })
      .on("presence", { event: "sync" }, () => setOnline(new Set([me, ...Object.keys(channel.presenceState())])));

    (async () => {
      await supabase.realtime.setAuth(); // private channels check the user's session
      if (cancelled) return;
      channel.subscribe(async (status) => {
        if (status === "SUBSCRIBED") await channel.track({ at: Date.now() });
      });
    })();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [id, me, reloadMembers, demo, router, reloadVotes, upsertProposal]);

  // If I'm removed from the trip, leave the page.
  useEffect(() => {
    if (!demo && members.length && !members.some((m) => m.userId === me)) {
      toast("You're no longer a member of this trip.");
      router.push("/trips");
    }
  }, [members, me, router, demo]);

  const tally = useMemo(() => {
    const t = new Map<string, { up: number; down: number; mine: 0 | 1 | -1 }>();
    for (const v of votes) {
      const cur = t.get(v.placeId) ?? { up: 0, down: 0, mine: 0 };
      if (v.value === 1) cur.up++;
      else cur.down++;
      if (v.userId === me) cur.mine = v.value;
      t.set(v.placeId, cur);
    }
    return t;
  }, [votes, me]);

  async function vote(place: Place, value: 1 | -1) {
    if (!place.id) return;
    const placeId = place.id;
    const mine = tally.get(placeId)?.mine ?? 0;
    if (demo) {
      setVotes((v) => [
        ...v.filter((x) => !(x.placeId === placeId && x.userId === me)),
        ...(mine === value ? [] : [{ placeId, userId: me, value }]),
      ]);
      return;
    }
    const supabase = createClient();
    // Optimistic: update the screen first, then the database (Realtime confirms it for everyone).
    if (mine === value) {
      setVotes((v) => v.filter((x) => !(x.placeId === placeId && x.userId === me)));
      const { error } = await supabase.from("place_votes").delete().eq("place_id", placeId).eq("user_id", me);
      if (error) toast.error("Couldn't remove your vote.");
    } else {
      setVotes((v) => [
        ...v.filter((x) => !(x.placeId === placeId && x.userId === me)),
        { placeId, userId: me, value },
      ]);
      const { error } = await supabase
        .from("place_votes")
        .upsert({ place_id: placeId, trip_id: id, user_id: me, value }, { onConflict: "place_id,user_id" });
      if (error) toast.error("Couldn't save your vote.");
    }
  }

  // userId → names of stops they voted against (used by the fairness score)
  const downvotes = useMemo(() => {
    const names = new Map(plan.days.flatMap((d) => d.places).map((p) => [p.id, p.name.toLowerCase()]));
    const out = new Map<string, Set<string>>();
    for (const v of votes) {
      const n = names.get(v.placeId);
      if (v.value === -1 && n) out.set(v.userId, (out.get(v.userId) ?? new Set()).add(n));
    }
    return out;
  }, [votes, plan]);

  // Phase 5: net votes per stop name, a vegetarian in the group, and which trip day is today.
  const scoreByName = useMemo(() => {
    const names = new Map(plan.days.flatMap((d) => d.places).map((p) => [p.id, p.name]));
    const out = new Map<string, number>();
    for (const v of votes) {
      const n = names.get(v.placeId);
      if (n) out.set(n, (out.get(n) ?? 0) + v.value);
    }
    return out;
  }, [votes, plan]);
  const vegetarian = [...prefs.values()].some((p) => p.dealbreakers.some((d) => /vegetarian|vegan/i.test(d)));
  const [todayDay, setTodayDay] = useState<number | null>(null);
  useEffect(() => {
    const d = new Date();
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    setTodayDay(tripDayFor(plan, iso));
  }, [plan]);

  /** Trip mode changes: the owner's go straight in; anyone else's become a suggestion for the owner. */
  async function changePlan(next: Itinerary, note: string) {
    if (demo) {
      setPlan(next);
      toast.success("Plan updated.");
      return;
    }
    const { data, error } = await createClient()
      .from("trip_proposals")
      .insert({ trip_id: id, itinerary: next as never, instruction: note.slice(0, 300) })
      .select("*")
      .single();
    const p = data ? toProposal(data as Record<string, unknown>) : null;
    if (error || !p) return void toast.error("Couldn't save the change. Are you offline?");
    upsertProposal(p);
    if (!isOwner) return void toast.success("Sent to the trip owner to approve.");
    const res = await applyProposal(p.id);
    if (!res.ok) return void toast.error(res.error);
    upsertProposal({ ...p, status: "applied" });
    router.refresh();
    await reloadVotes();
    toast.success("Plan updated for everyone.");
  }

  function apply(pid: string) {
    const p = proposals.find((x) => x.id === pid);
    if (!p) return;
    startApply(async () => {
      if (demo) {
        setPlan(p.itinerary);
      } else {
        const res = await applyProposal(pid);
        if (!res.ok) return void toast.error(res.error);
        router.refresh();
        await reloadVotes();
      }
      upsertProposal({ ...p, status: "applied" });
      setPreviewId(null);
      setView("plan");
      toast.success("New plan applied for everyone.");
    });
  }

  const onlineMembers = members.filter((m) => online.has(m.userId));

  return (
    <div className="relative min-h-0 flex-1">
      <TripMap
        itinerary={shown}
        activeDay={activeDay}
        focus={focus}
        onSelectStop={setFocus}
        padLeft={open && wide ? 360 : 0}
        padTop={!wide ? 70 : 0}
      />
      <ItineraryPanel
        itinerary={shown}
        view={view}
        onViewChange={setView}
        banner={
          preview && (
            <div
              className="mx-3 mb-2 rounded-lg border border-primary/40 bg-primary/5 p-2.5 text-xs"
              data-testid="preview-banner"
            >
              <p>
                <strong>Previewing a suggested plan</strong>
                {preview.fairnessBefore != null && preview.fairnessAfter != null
                  ? ` · fairness ${preview.fairnessBefore} → ${preview.fairnessAfter}`
                  : ""}
              </p>
              <div className="mt-1.5 flex gap-1.5">
                {isOwner && (
                  <Button size="sm" onClick={() => apply(preview.id)} disabled={applying}>
                    Apply for everyone
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setPreviewId(null)}>
                  Back to current plan
                </Button>
              </div>
            </div>
          )
        }
        activeDay={activeDay}
        onActiveDay={(d) => {
          setActiveDay(d);
          setFocus(null);
        }}
        focus={focus}
        onFocus={(k) => {
          setFocus(k);
          if (!wide) setOpen(false);
        }}
        open={open}
        onOpenChange={setOpen}
        health={health}
        checking={checking}
        headerExtra={
          <div className="flex items-center gap-2" data-testid="presence">
            <div className="flex -space-x-1.5">
              {onlineMembers.slice(0, 5).map((m) => (
                <Avatar key={m.userId} member={m} size={22} />
              ))}
            </div>
            <span className="text-xs text-muted-foreground">
              {onlineMembers.length === 1 ? "Only you here" : `${onlineMembers.length} here now`} · {members.length}{" "}
              {members.length === 1 ? "traveller" : "travellers"}
            </span>
          </div>
        }
        renderStopExtra={(p) => {
          if (!p.id || preview) return null;
          const t = tally.get(p.id) ?? { up: 0, down: 0, mine: 0 };
          return (
            <span className="flex shrink-0 flex-col items-center gap-0.5 pt-1.5" data-testid="votes">
              <button
                type="button"
                aria-label={`Vote for ${p.name}`}
                aria-pressed={t.mine === 1}
                onClick={() => vote(p, 1)}
                className={cn(
                  "flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs hover:bg-muted",
                  t.mine === 1 && "text-emerald-600",
                )}
              >
                <ThumbsUp className="size-3.5" /> {t.up || ""}
              </button>
              <button
                type="button"
                aria-label={`Vote against ${p.name}`}
                aria-pressed={t.mine === -1}
                onClick={() => vote(p, -1)}
                className={cn(
                  "flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs hover:bg-muted",
                  t.mine === -1 && "text-rose-600",
                )}
              >
                <ThumbsDown className="size-3.5" /> {t.down || ""}
              </button>
            </span>
          );
        }}
        views={[
          {
            id: "today",
            label: "Today",
            content: (
              <TodayView
                tripId={id}
                itinerary={plan}
                scoreByName={scoreByName}
                vegetarian={vegetarian}
                isOwner={isOwner}
                onFocusStop={(k) => {
                  setFocus(k);
                  if (!wide) setOpen(false);
                }}
                onChangePlan={changePlan}
              />
            ),
          },
          {
            id: "group",
            label: "Group",
            content: (
              <GroupView
                tripId={id}
                me={me}
                isOwner={isOwner}
                members={members}
                itinerary={shown}
                prefs={prefs}
                downvotes={downvotes}
                proposals={proposals}
                onPrefsSaved={(userId, p) => setPrefs((m) => new Map(m).set(userId, p))}
                onProposal={upsertProposal}
                onPreview={(pid) => {
                  setPreviewId(pid);
                  setView("plan");
                }}
                onApply={apply}
                applying={applying}
                demo={demo}
              />
            ),
          },
          {
            id: "money",
            label: "Money",
            content: (
              <ExpensesView
                tripId={id}
                currency={itinerary.currency}
                me={me}
                isOwner={isOwner}
                members={members}
                expenses={expenses}
                itinerary={plan}
                throughDay={todayDay}
              />
            ),
          },
          {
            id: "journal",
            label: "Journal",
            content: (
              <JournalView
                tripId={id}
                itinerary={plan}
                me={me}
                isOwner={isOwner}
                travellers={members.length}
                initialJournal={initialJournal}
                initialPhotos={initialPhotos}
                initialShareSlug={initialShareSlug}
                demo={demo}
              />
            ),
          },
          {
            id: "people",
            label: `People · ${members.length}`,
            content: (
              <PeopleView
                tripId={id}
                me={me}
                isOwner={isOwner}
                members={members}
                online={online}
                onLeft={() => router.push("/trips")}
              />
            ),
          },
        ]}
        actions={
          isOwner && (
            <Button
              size="sm"
              variant="ghost"
              disabled={deleting}
              onClick={() => {
                if (confirm(`Delete "${itinerary.title}" for everyone? This can't be undone.`))
                  startDelete(() => deleteTrip(id));
              }}
            >
              <Trash2 /> Delete
            </Button>
          )
        }
      />
    </div>
  );
}
