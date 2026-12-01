"use client";

import { ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteTrip } from "@/app/trips/actions";
import { ItineraryPanel } from "@/components/itinerary/itinerary-panel";
import { useHealthCheck } from "@/components/itinerary/use-health-check";
import { TripMap } from "@/components/map/trip-map";
import { Button } from "@/components/ui/button";
import type { Itinerary, Place } from "@/lib/itinerary/schema";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { ExpensesView } from "./expenses-view";
import { Avatar, PeopleView } from "./people-view";
import { type Expense, type Member, toExpense, toVote, type Vote } from "./types";

type Props = {
  id: string;
  itinerary: Itinerary;
  me: string;
  isOwner: boolean;
  initialMembers: Member[];
  initialExpenses: Expense[];
  initialVotes: Vote[];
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
  const { report: health, checking } = useHealthCheck(itinerary);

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
  }, [id, me, reloadMembers, demo]);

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

  const onlineMembers = members.filter((m) => online.has(m.userId));

  return (
    <div className="relative min-h-0 flex-1">
      <TripMap
        itinerary={itinerary}
        activeDay={activeDay}
        focus={focus}
        onSelectStop={setFocus}
        padLeft={open && wide ? 360 : 0}
        padTop={!wide ? 70 : 0}
      />
      <ItineraryPanel
        itinerary={itinerary}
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
          if (!p.id) return null;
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

export function toMember(r: {
  user_id: string;
  role: string;
  profiles: { display_name: string | null; avatar_url: string | null } | null;
}): Member {
  return {
    userId: r.user_id,
    role: r.role === "owner" ? "owner" : "editor",
    name: r.profiles?.display_name || "Traveller",
    avatarUrl: r.profiles?.avatar_url ?? null,
  };
}
