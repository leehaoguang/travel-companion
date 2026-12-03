import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { SiteHeader } from "@/components/site-header";
import { TripView } from "@/components/trips/trip-view";
import { toExpense, toMember, toPhoto, toProposal, toVote } from "@/components/trips/types";
import { toPreferences } from "@/lib/group/preferences";
import { Itinerary } from "@/lib/itinerary/schema";
import type { Journal } from "@/lib/journal/write";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Trip" };

export default function TripPage({ params }: PageProps<"/trips/[id]">) {
  return (
    <div className="flex h-dvh flex-col">
      <SiteHeader />
      <Suspense fallback={<div className="flex-1 animate-pulse bg-muted/40" />}>
        <SavedTrip params={params} />
      </Suspense>
    </div>
  );
}

async function SavedTrip({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/trips/${id}`)}`);

  const supabase = await createClient();
  // Everything the trip page needs, in parallel. Row Level Security returns nothing if you're not a member.
  const [trip, members, expenses, votes, prefs, proposals, journal, photos, share] = await Promise.all([
    supabase.rpc("get_trip", { trip_id: id }),
    supabase.from("trip_members").select("user_id, role, profiles(display_name, avatar_url)").eq("trip_id", id),
    supabase.from("expenses").select("*").eq("trip_id", id).order("spent_on", { ascending: false }),
    supabase.from("place_votes").select("place_id, user_id, value").eq("trip_id", id),
    supabase.from("trip_preferences").select("user_id, pace, daily_budget, interests, dealbreakers").eq("trip_id", id),
    supabase
      .from("trip_proposals")
      .select("*")
      .eq("trip_id", id)
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(10),
    // Phase 6: journal, photos, public page
    supabase.from("trip_journals").select("content").eq("trip_id", id).maybeSingle(),
    supabase
      .from("trip_photos")
      .select("id, path, user_id, taken_at, day, place_name")
      .eq("trip_id", id)
      .order("taken_at", { ascending: true, nullsFirst: false })
      .limit(100),
    supabase.from("trip_shares").select("slug").eq("trip_id", id).maybeSingle(),
  ]);
  const parsed = Itinerary.safeParse(trip.data);
  if (!trip.data || !parsed.success) notFound();
  const ownerId = (trip.data as { ownerId?: string }).ownerId;

  return (
    <TripView
      id={id}
      itinerary={parsed.data}
      me={user.id}
      isOwner={ownerId === user.id}
      initialMembers={(members.data ?? []).map(toMember)}
      initialExpenses={(expenses.data ?? []).map((r) => toExpense(r as Record<string, unknown>))}
      initialVotes={(votes.data ?? []).map((r) => toVote(r as Record<string, unknown>))}
      initialPrefs={(prefs.data ?? []).map((r) => ({ userId: r.user_id, prefs: toPreferences(r) }))}
      initialProposals={(proposals.data ?? []).flatMap((r) => toProposal(r as Record<string, unknown>) ?? [])}
      initialJournal={(journal.data?.content as unknown as Journal | undefined) ?? null}
      initialPhotos={(photos.data ?? []).map(toPhoto)}
      initialShareSlug={share.data?.slug ?? null}
    />
  );
}
