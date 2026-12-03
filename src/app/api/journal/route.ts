import { after } from "next/server";
import { z } from "zod";
import { Itinerary } from "@/lib/itinerary/schema";
import { journalFacts, type PhotoMatch, type PhotoMeta } from "@/lib/journal/facts";
import { writeJournal } from "@/lib/journal/write";
import { checkChatLimit } from "@/lib/ratelimit";
import type { Json } from "@/lib/supabase/database.types";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { flushTraces } from "@/lib/tracing";

export const maxDuration = 60;

const Done = z.record(z.string().regex(/^\d{1,2}$/), z.array(z.string().max(120)).max(12)).optional();
const Body = z.union([
  // A saved trip: everything is loaded from the database (members only), and the journal is saved to the trip.
  z.object({ tripId: z.uuid(), done: Done }),
  // The demo trip (no account): written from the plan sent, not saved.
  z.object({ itinerary: Itinerary, travellers: z.number().int().min(1).max(20), done: Done }),
]);

/** Phase 6: write the travel journal from the trip's facts (stops visited, favourites, photos, spending). */
export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });

  const user = await getCurrentUser();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limit = await checkChatLimit({ userId: user?.id, ip });
  if (!limit.ok) return Response.json({ error: limit.reason }, { status: 429 });
  const done = parsed.data.done
    ? Object.fromEntries(Object.entries(parsed.data.done).map(([k, v]) => [Number(k), v]))
    : undefined;

  after(flushTraces);
  if (!("tripId" in parsed.data)) {
    const facts = journalFacts(parsed.data.itinerary, { travellers: parsed.data.travellers, done });
    return write(facts);
  }

  if (!user) return Response.json({ error: "Please sign in." }, { status: 401 });
  const tripId = parsed.data.tripId;
  const db = await createClient();
  const [trip, members, votes, expenses, photos] = await Promise.all([
    db.rpc("get_trip", { trip_id: tripId }),
    db.from("trip_members").select("user_id").eq("trip_id", tripId),
    db.from("place_votes").select("value, places(name)").eq("trip_id", tripId),
    db.from("expenses").select("amount_trip").eq("trip_id", tripId),
    db.from("trip_photos").select("id, taken_at, lat, lng, day, place_name, caption").eq("trip_id", tripId),
  ]);
  const it = Itinerary.safeParse(trip.data);
  if (!it.success) return Response.json({ error: "Trip not found." }, { status: 404 });

  const travellers = Math.max(1, members.data?.length ?? 1);
  const netVotes = new Map<string, number>();
  for (const v of votes.data ?? []) {
    const name = (v.places as unknown as { name: string } | null)?.name.toLowerCase();
    if (name) netVotes.set(name, (netVotes.get(name) ?? 0) + v.value);
  }
  const spent = (expenses.data ?? []).reduce((s, e) => s + Number(e.amount_trip), 0);
  const facts = journalFacts(it.data, {
    travellers,
    done,
    netVotes,
    spentPerPerson: spent ? Math.round(spent / travellers) : null,
    photos: (photos.data ?? []).map((p): PhotoMeta & PhotoMatch => ({
      id: p.id,
      takenAt: p.taken_at,
      lat: p.lat,
      lng: p.lng,
      caption: p.caption,
      day: p.day,
      placeName: p.place_name,
      how: "location",
    })),
  });
  return write(facts, async (journal) => {
    await db.from("trip_journals").upsert({
      trip_id: tripId,
      content: journal as unknown as NonNullable<Json>,
      written_by: user.id,
      updated_at: new Date().toISOString(),
    });
  });
}

async function write(
  facts: ReturnType<typeof journalFacts>,
  save?: (j: Awaited<ReturnType<typeof writeJournal>>) => Promise<void>,
) {
  if (!facts.stats.stops) return Response.json({ error: "There are no stops to write about yet." }, { status: 400 });
  try {
    const journal = await writeJournal(facts);
    await save?.(journal);
    return Response.json({ journal });
  } catch {
    return Response.json(
      { error: "Our free AI models are busy right now. Please try again in a minute." },
      { status: 503 },
    );
  }
}
