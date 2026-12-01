import { Itinerary } from "../itinerary/schema";
import type { createClient } from "../supabase/server";
import { type Traveller, toPreferences } from "./preferences";
import type { PlaceVotes } from "./replan";

type Client = Awaited<ReturnType<typeof createClient>>;

export type GroupContext = {
  itinerary: Itinerary;
  ownerId: string;
  travellers: Traveller[];
  votes: PlaceVotes[];
  /** userId → lower-cased names of stops they voted against */
  downvotes: Map<string, Set<string>>;
};

/** Everything a group re-plan needs, read as the signed-in user (Row Level Security: members only). */
export async function loadGroupContext(supabase: Client, tripId: string): Promise<GroupContext | null> {
  const [trip, members, prefs, votes] = await Promise.all([
    supabase.rpc("get_trip", { trip_id: tripId }),
    supabase.from("trip_members").select("user_id, profiles(display_name)").eq("trip_id", tripId),
    supabase
      .from("trip_preferences")
      .select("user_id, pace, daily_budget, interests, dealbreakers")
      .eq("trip_id", tripId),
    supabase.from("place_votes").select("place_id, user_id, value").eq("trip_id", tripId),
  ]);
  const parsed = Itinerary.safeParse(trip.data);
  if (!trip.data || !parsed.success || !members.data?.length) return null;

  const prefsBy = new Map((prefs.data ?? []).map((r) => [r.user_id, toPreferences(r)]));
  const travellers: Traveller[] = members.data.map((m) => ({
    userId: m.user_id,
    name: m.profiles?.display_name?.split(" ")[0] || "Traveller",
    prefs: prefsBy.get(m.user_id) ?? null,
  }));
  const nameOf = new Map(travellers.map((t) => [t.userId, t.name]));
  const placeName = new Map(parsed.data.days.flatMap((d) => d.places).map((p) => [p.id, p.name.toLowerCase()]));

  const byPlace = new Map<string, PlaceVotes>();
  const downvotes = new Map<string, Set<string>>();
  for (const v of votes.data ?? []) {
    const pv = byPlace.get(v.place_id) ?? { placeId: v.place_id, up: [], down: [] };
    (v.value === 1 ? pv.up : pv.down).push(nameOf.get(v.user_id) ?? "Someone");
    byPlace.set(v.place_id, pv);
    const name = placeName.get(v.place_id);
    if (v.value === -1 && name) downvotes.set(v.user_id, (downvotes.get(v.user_id) ?? new Set()).add(name));
  }

  return {
    itinerary: parsed.data,
    ownerId: (trip.data as { ownerId?: string }).ownerId ?? "",
    travellers,
    votes: [...byPlace.values()],
    downvotes,
  };
}
