import type { SupabaseClient } from "@supabase/supabase-js";
import { embedTexts, toPgVector } from "../ai/embed";
import { toPreferences } from "../group/preferences";
import type { Database } from "../supabase/database.types";
import { deriveMemories, type Memory, memoryPrompt, type QuizSignal, type TripSignal, type VoteSignal } from "./learn";

/**
 * Phase 6 · keeps each person's travel memories up to date, and recalls the relevant ones for a request.
 * Runs with the signed-in person's own database session, so Row Level Security limits it to their data.
 */
type Db = SupabaseClient<Database>;
export type StoredMemory = Memory & { id: string; createdAt: string; dismissed: boolean };

export async function loadMemories(db: Db, userId: string): Promise<StoredMemory[]> {
  const { data } = await db
    .from("travel_memories")
    .select("id, kind, text, source, trip_id, created_at, dismissed")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(200);
  return (data ?? []).map((r) => ({
    id: r.id,
    kind: r.kind as Memory["kind"],
    text: r.text,
    source: r.source as Memory["source"],
    tripId: r.trip_id,
    createdAt: r.created_at,
    dismissed: r.dismissed,
  }));
}

export async function memoryEnabled(db: Db, userId: string) {
  const { data } = await db.from("profiles").select("memory_enabled").eq("id", userId).maybeSingle();
  return data?.memory_enabled ?? true;
}

/** Re-learn from votes, quiz answers and saved trips. Adds new memories, removes learned ones that no longer hold. */
export async function syncMemories(db: Db, userId: string): Promise<{ added: number; removed: number }> {
  const [votes, quiz, trips, existing] = await Promise.all([
    db
      .from("place_votes")
      .select("value, trip_id, updated_at, places(name, category), trips(destination)")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(200),
    db
      .from("trip_preferences")
      .select("trip_id, pace, daily_budget, interests, dealbreakers, updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(5),
    db
      .from("trips")
      .select("id, destination, trip_days(places(category))")
      .eq("owner_id", userId)
      .order("created_at", { ascending: false })
      .limit(20),
    loadMemories(db, userId),
  ]);

  const voteSignals: VoteSignal[] = (votes.data ?? []).flatMap((v) => {
    const p = v.places as unknown as { name: string; category: string | null } | null;
    const t = v.trips as unknown as { destination: string | null } | null;
    return p
      ? [
          {
            placeName: p.name,
            category: p.category ?? "sight",
            destination: t?.destination ?? null,
            value: (v.value > 0 ? 1 : -1) as 1 | -1,
            tripId: v.trip_id,
            at: v.updated_at,
          },
        ]
      : [];
  });
  const quizSignals: QuizSignal[] = (quiz.data ?? []).map((q) => ({
    prefs: toPreferences(q),
    tripId: q.trip_id,
    at: q.updated_at,
  }));
  const tripSignals: TripSignal[] = (trips.data ?? []).map((t) => {
    const days = (t.trip_days as unknown as { places: { category: string | null }[] }[]) ?? [];
    return {
      tripId: t.id,
      destination: t.destination,
      days: days.length,
      categories: days.flatMap((d) => d.places.map((p) => p.category ?? "sight")),
    };
  });

  const derived = deriveMemories({ votes: voteSignals, quiz: quizSignals, trips: tripSignals });
  const key = (m: Memory) => `${m.kind}|${m.text}`;
  const have = new Set(existing.map(key));
  const want = new Set(derived.map(key));
  const toAdd = derived.filter((m) => !have.has(key(m)));
  const toRemove = existing.filter((m) => m.source !== "you" && !want.has(key(m)));

  if (toRemove.length)
    await db
      .from("travel_memories")
      .delete()
      .in(
        "id",
        toRemove.map((m) => m.id),
      );
  if (toAdd.length) await insertMemories(db, toAdd);
  return { added: toAdd.length, removed: toRemove.length };
}

export async function insertMemories(db: Db, memories: Memory[]) {
  const vectors = await embedTexts(memories.map((m) => m.text));
  await db.from("travel_memories").upsert(
    memories.map((m, i) => ({
      kind: m.kind,
      text: m.text,
      source: m.source,
      trip_id: m.tripId ?? null,
      embedding: vectors?.[i] ? toPgVector(vectors[i]) : null,
    })),
    { onConflict: "user_id,kind,text", ignoreDuplicates: true },
  );
}

/** The lines to add to the planner's instructions for this request, or null (memory off / nothing learned yet). */
export async function recallForRequest(db: Db, userId: string, request: string) {
  if (!(await memoryEnabled(db, userId))) return null;
  const all = (await loadMemories(db, userId)).filter((m) => !m.dismissed);
  if (!all.length) return null;
  let relevant: Memory[] = [];
  const [q] = (await embedTexts([request.slice(0, 1000)], "RETRIEVAL_QUERY")) ?? [];
  if (q) {
    const { data } = await db.rpc("match_memories", { query_embedding: toPgVector(q), match_count: 6 });
    relevant = (data ?? [])
      .filter((r) => r.similarity > 0.35)
      .map((r) => ({ kind: r.kind as Memory["kind"], text: r.text, source: r.source as Memory["source"] }));
  }
  return { prompt: memoryPrompt(all, relevant), count: all.length, used: relevant.length };
}
